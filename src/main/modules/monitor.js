'use strict';
// Coleta contínua: CPU e RAM pelo Node, disco/GPU/zonas térmicas por contadores do Windows,
// e nvidia-smi quando existe. Sensor ausente vira null, nunca um valor estimado.
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { PsWorker, asArray } = require('../ps');

const DISK = String.raw`$disk=@(Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk | ForEach-Object { @{name=$_.Name;busy=[math]::Max(0,[math]::Min(100,100-[double]$_.PercentIdleTime));read=[double]$_.DiskReadBytesPersec;write=[double]$_.DiskWriteBytesPersec} })
$zones=@(Try-Get { Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | ForEach-Object { @{name=$_.Name;c=[double]$_.Temperature-273.15} } })`;
const COMMANDS = {
  base: `${DISK}; @{disk=$disk;zones=$zones;gpu=$null}`,
  // Uso da GPU como no Gerenciador de Tarefas: o mecanismo mais ocupado entre todos.
  full: DISK + String.raw`
$gpu=Try-Get { $s=@{}; Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | ForEach-Object { if($_.Name -match 'luid_(\w+)_phys_(\d+)_eng_(\d+)'){ $s[$matches[0]]+=[double]$_.UtilizationPercentage } }; if($s.Count){ [math]::Min(100,($s.Values | Measure-Object -Maximum).Maximum) } }
@{disk=$disk;zones=$zones;gpu=$gpu}`,
  procs: String.raw`,@(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.IDProcess -ne 0 } | ForEach-Object { @{pid=$_.IDProcess;name=($_.Name -replace '#\d+$','');cpu=[double]$_.PercentProcessorTime;mem=[double]$_.WorkingSetPrivate;io=[double]$_.IODataBytesPersec} })`,
};

function parseSmi(line) {
  const p = line.split(',').map((s) => s.trim());
  if (p.length < 5) return null;
  const num = (s) => { const v = Number.parseFloat(s); return Number.isFinite(v) ? v : null; };
  return { name: p[0], usage: num(p[1]), temp: num(p[2]), memUsed: num(p[3]), memTotal: num(p[4]) };
}

const avg = (list) => { const v = list.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

class Monitor extends EventEmitter {
  constructor({ db, settings }) {
    super();
    this.db = db;
    this.settings = settings;
    this.worker = new PsWorker(COMMANDS);
    this.buffer = [];
    this.minute = [];
    this.prevCpu = null;
    this.smi = null;
    this.smiAt = 0;
    this.hasSmi = false;
    this.running = false;
    this.lastError = null;
  }

  start() {
    this.running = true;
    this.startSmi();
    this.cpu();
    const loop = async () => {
      if (!this.running) return;
      const t0 = Date.now();
      await this.tick();
      this.timer = setTimeout(loop, Math.max(250, this.settings.get('refreshSec') * 1000 - (Date.now() - t0)));
    };
    this.timer = setTimeout(loop, 400);
  }

  startSmi() {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe');
    if (!fs.existsSync(exe)) return;
    this.hasSmi = true;
    this.smiChild = spawn(exe, ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '';
    this.smiChild.stdout.setEncoding('utf8');
    this.smiChild.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const r = parseSmi(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (r) { this.smi = r; this.smiAt = Date.now(); }
      }
    });
    const off = () => { this.hasSmi = false; this.smi = null; };
    this.smiChild.on('error', off);
    this.smiChild.on('close', off);
  }

  cpu() {
    let idle = 0;
    let total = 0;
    for (const c of os.cpus()) { for (const v of Object.values(c.times)) total += v; idle += c.times.idle; }
    const prev = this.prevCpu;
    this.prevCpu = { idle, total };
    if (!prev || total === prev.total) return null;
    return Math.max(0, Math.min(100, 100 * (1 - (idle - prev.idle) / (total - prev.total))));
  }

  async tick() {
    let raw = null;
    try { raw = await this.worker.request(this.hasSmi ? 'base' : 'full'); this.lastError = null; } catch (e) {
      if (this.running && this.lastError !== e.message) { this.lastError = e.message; this.db.log('erro', 'monitoramento', e.message); }
    }
    if (!this.running) return;
    const smi = Date.now() - this.smiAt < 8000 ? this.smi : null;
    const disks = asArray(raw?.disk);
    const total = disks.find((d) => d.name === '_Total');
    const each = disks.filter((d) => d !== total);
    const temps = [];
    if (smi?.temp != null) temps.push({ sensor: smi.name, value: smi.temp });
    for (const z of asArray(raw?.zones)) if (z && z.c > 5 && z.c < 125) temps.push({ sensor: `Zona térmica ACPI ${z.name}`, value: z.c });
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    const s = {
      ts: Date.now(),
      cpu: this.cpu(),
      ram: 100 * (1 - memFree / memTotal),
      memUsed: memTotal - memFree,
      memTotal,
      gpu: smi?.usage ?? raw?.gpu ?? null,
      gpuName: smi?.name ?? null,
      vramUsed: smi?.memUsed != null ? smi.memUsed * 1048576 : null,
      vramTotal: smi?.memTotal != null ? smi.memTotal * 1048576 : null,
      disk: each.length ? Math.max(...each.map((d) => d.busy)) : null,
      diskRead: total?.read ?? null,
      diskWrite: total?.write ?? null,
      disks: each,
      temps,
      uptime: os.uptime(),
    };
    this.buffer.push(s);
    if (this.buffer.length > 400) this.buffer.shift();
    this.persist(s);
    this.emit('sample', s);
  }

  persist(s) {
    const m = Math.floor(s.ts / 60000) * 60000;
    if (this.minute.length && this.minuteTs !== m) this.flush();
    this.minuteTs = m;
    this.minute.push(s);
  }

  flush() {
    if (!this.minute.length) return;
    const pick = (k) => avg(this.minute.map((x) => x[k]));
    this.db.addMetric(this.minuteTs, { cpu: pick('cpu'), gpu: pick('gpu'), ram: pick('ram'), disk: pick('disk') });
    const bySensor = {};
    for (const x of this.minute) for (const t of x.temps) (bySensor[t.sensor] ??= []).push(t.value);
    for (const [k, v] of Object.entries(bySensor)) this.db.addTemperature(this.minuteTs, k, avg(v));
    this.minute = [];
    this.db.prune(Date.now() - this.settings.get('historyDays') * 86400000);
  }

  async processes() {
    const n = os.cpus().length;
    return asArray(await this.worker.request('procs'))
      .filter((p) => p.name !== '_Total')
      .map((p) => ({ ...p, cpu: Math.min(100, p.cpu / n) }));
  }

  history(hours) {
    const bucket = Math.max(60000, Math.ceil((hours * 3600000) / 240 / 60000) * 60000);
    return { bucket, ...this.db.history(Date.now() - hours * 3600000, bucket) };
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    this.flush();
    this.smiChild?.kill();
    this.worker.stop();
  }
}

module.exports = { Monitor, parseSmi };
