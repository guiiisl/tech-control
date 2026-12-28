'use strict';
// Execução de PowerShell. Os scripts são constantes do código; parâmetros viajam por
// variável de ambiente em JSON ($A), nunca concatenados ao comando.
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
// Só módulos do próprio Windows: um módulo plantado na pasta do usuário nunca é carregado, nem com administrador.
const PRELUDE = String.raw`
$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$env:PSModulePath="$env:SystemRoot\System32\WindowsPowerShell\v1.0\Modules"
$A=if($env:TC_ARGS){ConvertFrom-Json $env:TC_ARGS}else{$null}
function Try-Get([scriptblock]$b){ try { & $b } catch { $null } }
function To-Iso($d){ if($d){ ([datetime]$d).ToUniversalTime().ToString('o') } else { $null } }
function Out-Data($o){ [Console]::Out.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 6)) }
`;

const encode = (script) => Buffer.from(script, 'utf16le').toString('base64');
const baseArgs = (script) => ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encode(script)];

function cleanError(stderr) {
  // Com -EncodedCommand o stderr pode vir em CLIXML; extrai só as mensagens.
  if (stderr.includes('#< CLIXML')) {
    const parts = [...stderr.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map((m) => m[1].replace(/_x000D__x000A_/g, ' '));
    return parts.join('').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
  }
  return stderr.trim();
}

function abortError() {
  const e = new Error('Operação cancelada.');
  e.name = 'AbortError';
  return e;
}

function runPs(script, { args, timeout = 60000, signal, onLine } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const child = spawn(POWERSHELL, baseArgs(PRELUDE + script), {
      windowsHide: true,
      env: { ...process.env, TC_ARGS: args ? JSON.stringify(args) : '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let buf = '';
    let err = '';
    let last = null;
    let parseError = null;
    let reason = null;
    const stop = (why) => { reason = why; child.kill(); };
    const onAbort = () => stop('abort');
    const timer = setTimeout(() => stop('timeout'), timeout);
    signal?.addEventListener('abort', onAbort, { once: true });
    const take = (line) => {
      if (!line.trim()) return;
      try { last = JSON.parse(line); } catch { parseError = new Error('Resposta inesperada do Windows.'); return; }
      onLine?.(last);
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 1); }
    });
    child.stderr.on('data', (d) => { err += d; });
    const finish = (fn) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(); };
    child.on('error', (e) => finish(() => reject(e)));
    child.on('close', (code) => finish(() => {
      take(buf);
      if (reason === 'abort') return reject(abortError());
      if (reason === 'timeout') return reject(new Error('O Windows demorou demais para responder a esta consulta.'));
      if (code !== 0) return reject(new Error(cleanError(err) || `O PowerShell terminou com o código ${code}.`));
      if (parseError) return reject(parseError);
      resolve(last);
    }));
  });
}

// Processo persistente para amostras frequentes: evita abrir um PowerShell a cada leitura.
// Encerra sozinho quando a entrada padrão é fechada.
class PsWorker {
  constructor(commands) {
    const cases = Object.entries(commands).map(([k, body]) => `'${k}' { ${body} }`).join('\n');
    this.script = PRELUDE + String.raw`
while($null -ne ($line=[Console]::In.ReadLine())){
  try { $r = switch($line){ ` + cases + String.raw` }; Out-Data @{ok=$true;data=$r} }
  catch { Out-Data @{ok=$false;error=$_.Exception.Message} }
  [Console]::Out.Flush()
}`;
    this.queue = [];
    this.child = null;
  }

  start() {
    const child = spawn(POWERSHELL, baseArgs(this.script), { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    this.child = child;
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        const job = this.queue.shift();
        if (!job) continue;
        clearTimeout(job.timer);
        try {
          const m = JSON.parse(line);
          if (m.ok) job.resolve(m.data); else job.reject(new Error(m.error));
        } catch (e) { job.reject(e); }
      }
    });
    child.stdin.on('error', () => {});
    const drop = () => {
      if (this.child !== child) return;
      this.child = null;
      for (const job of this.queue.splice(0)) { clearTimeout(job.timer); job.reject(new Error('Coletor reiniciado.')); }
    };
    child.on('error', drop);
    child.on('close', drop);
  }

  request(command) {
    if (!this.child) this.start();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.child?.kill(), 20000);
      this.queue.push({ resolve, reject, timer });
      this.child.stdin.write(`${command}\n`);
    });
  }

  stop() { this.child?.stdin.end(); this.child?.kill(); }
}

// Executa um script constante com elevação. O próprio Windows mostra o UAC; a resposta volta por arquivo.
// Parâmetros vão em um arquivo cujo hash faz parte do comando: se alguém o alterar, nada é executado.
async function runElevated(script, dir, { timeout = 45 * 60000, args = null, onText } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  if (fs.lstatSync(dir).isSymbolicLink()) throw Object.assign(new Error('A pasta de trabalho foi substituída por um atalho. Nada foi executado.'), { untouched: true });
  const base = path.join(dir, `elev-${crypto.randomUUID()}`);
  const [out, log, argFile] = [`${base}.json`, `${base}.log`, `${base}.args`];
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  let load = '';
  if (args) {
    const raw = Buffer.from(JSON.stringify(args), 'utf8');
    fs.writeFileSync(argFile, raw);
    load = `$raw=[IO.File]::ReadAllBytes(${q(argFile)}); $hash=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($raw)).Replace('-','')
if($hash -ne '${crypto.createHash('sha256').update(raw).digest('hex').toUpperCase()}'){ throw 'Os parâmetros foram alterados. Nada foi executado.' }
$A=ConvertFrom-Json ([Text.Encoding]::UTF8.GetString($raw))\n`;
  }
  const inner = PRELUDE + `$OutFile=${q(out)}; $LogFile=${q(log)}\n` + String.raw`
function Write-Text($t){ [IO.File]::AppendAllText($LogFile,"$t"+[Environment]::NewLine,[Text.UTF8Encoding]::new($false)) }
try { ` + load + String.raw`$r = & {` + script + String.raw`}; $o=@{ok=$true;data=$r} } catch { $o=@{ok=$false;error=$_.Exception.Message} }
[IO.File]::WriteAllText($OutFile,(ConvertTo-Json -InputObject $o -Compress -Depth 6),[Text.UTF8Encoding]::new($false))`;
  const outer = String.raw`
try { $p=Start-Process -FilePath $A.exe -ArgumentList $A.args -Verb RunAs -WindowStyle Hidden -Wait -PassThru; Out-Data @{started=$true;code=$p.ExitCode} }
catch { Out-Data @{started=$false;error=$_.Exception.Message} }`;
  const read = () => { try { return fs.readFileSync(log, 'utf8'); } catch { return ''; } };
  const poll = onText ? setInterval(() => onText(read().slice(-8000)), 700) : null;
  try {
    const r = await runPs(outer, { args: { exe: POWERSHELL, args: baseArgs(inner).join(' ') }, timeout });
    if (!r?.started) throw Object.assign(new Error('A autorização de administrador foi negada. Nada foi executado.'), { untouched: true });
    let raw;
    try { raw = fs.readFileSync(out, 'utf8'); } catch { throw new Error('A operação terminou sem devolver resultado.'); }
    const data = JSON.parse(raw);
    if (!data.ok) throw new Error(data.error);
    return onText ? { ...data.data, output: read() } : data.data;
  } finally {
    clearInterval(poll);
    for (const f of [out, log, argFile]) fs.rmSync(f, { force: true });
  }
}

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

module.exports = { runPs, PsWorker, runElevated, asArray, abortError };
