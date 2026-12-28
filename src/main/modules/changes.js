'use strict';
// Alterações reversíveis: cada uma guarda o valor anterior antes de escrever e pode ser revertida sozinha.
const fs = require('node:fs');
const path = require('node:path');
const { runPs, asArray } = require('../ps');
const { TWEAKS } = require('./gaming');

const HIVE = String.raw`$root=if($A.hive -eq 'HKCU'){[Microsoft.Win32.Registry]::CurrentUser}else{[Microsoft.Win32.Registry]::LocalMachine}`;
const REG_GET = HIVE + String.raw`
$k=$root.OpenSubKey($A.sub)
if($k -and @($k.GetValueNames()) -contains $A.name){ $t="$($k.GetValueKind($A.name))"; $v=$k.GetValue($A.name,$null,'DoNotExpandEnvironmentNames')
 Out-Data @{exists=$true;type=$t;value=$(if($t -eq 'Binary'){ ($v | ForEach-Object { $_.ToString('X2') }) -join ' ' }else{ $v })} } else { Out-Data @{exists=$false} }`;
const REG_WRITE = HIVE + String.raw`
$k=$root.CreateSubKey($A.sub)
try { if(-not $A.data.exists){ $k.DeleteValue($A.name,$false) } else {
 $v=switch($A.data.type){ 'Binary' { ,[byte[]]@("$($A.data.value)" -split ' ' | Where-Object { $_ } | ForEach-Object { [Convert]::ToByte($_,16) }) } 'DWord' { [int]$A.data.value } 'QWord' { [long]$A.data.value } 'MultiString' { ,[string[]]@($A.data.value) } default { [string]$A.data.value } }
 $k.SetValue($A.name,$v,[Microsoft.Win32.RegistryValueKind]"$($A.data.type)") } } finally { $k.Close() }`;

// Aplica na sessão atual o que já foi gravado no Registro, sem exigir novo logon.
const MOUSE_NOW = String.raw`
Add-Type -Namespace TC -Name Mouse -MemberDefinition '[DllImport("user32.dll",SetLastError=true)] public static extern bool SystemParametersInfo(uint a,uint b,int[] c,uint d); [DllImport("user32.dll",SetLastError=true)] public static extern bool SystemParametersInfo(uint a,uint b,IntPtr c,uint d);'
$m=Get-Item 'HKCU:\Control Panel\Mouse'
$ok1=[TC.Mouse]::SystemParametersInfo(4,0,[int[]]@([int]$m.GetValue('MouseThreshold1',6),[int]$m.GetValue('MouseThreshold2',10),[int]$m.GetValue('MouseSpeed',1)),2)
$ok2=[TC.Mouse]::SystemParametersInfo(0x71,0,[IntPtr][int]$m.GetValue('MouseSensitivity',10),2)
Out-Data @{ok=($ok1 -and $ok2)}`;

const POWER = String.raw`& "$env:SystemRoot\System32\powercfg.exe" /setactive $A.id; if($LASTEXITCODE){ throw 'O Windows recusou a troca do plano de energia.' }; Out-Data @{ok=$true}`;
const TASK = String.raw`if($A.enabled){ $t=Enable-ScheduledTask -TaskPath $A.path -TaskName $A.name }else{ $t=Disable-ScheduledTask -TaskPath $A.path -TaskName $A.name }; @{state="$($t.State)"}`;
const SERVICE_INFO = String.raw`
$s=Get-CimInstance Win32_Service | Where-Object Name -eq $A.name; if(-not $s){ throw 'Serviço não encontrado.' }
$d=@((Get-Service -Name $A.name).DependentServices | ForEach-Object { @{name=$_.Name;title=$_.DisplayName;running=("$($_.Status)" -ne 'Stopped')} })
Out-Data @{name=$s.Name;title=$s.DisplayName;state=$s.State;mode=$(if($s.StartMode -eq 'Auto' -and $s.DelayedAutoStart){'delayed-auto'}elseif($s.StartMode -eq 'Auto'){'auto'}elseif($s.StartMode -eq 'Manual'){'demand'}else{'disabled'});dependents=$d}`;
const SERVICE = String.raw`
if($A.mode){ $null=& "$env:SystemRoot\System32\sc.exe" config $A.name start= $A.mode; if($LASTEXITCODE){ throw "O Windows recusou a mudança do tipo de inicialização (código $LASTEXITCODE)." } }
if($A.state -eq 'Running'){ Start-Service -Name $A.name } elseif($A.state -eq 'Stopped'){ Stop-Service -Name $A.name }
@{ok=$true}`;

// Sem estes, o Windows perde início de sessão, segurança, rede básica ou gerenciamento.
const ESSENTIAL = new Set(['rpcss', 'dcomlaunch', 'rpceptmapper', 'lsm', 'samss', 'power', 'plugplay', 'brokerinfrastructure', 'systemeventsbroker', 'timebrokersvc', 'coremessagingregistrar', 'gpsvc', 'profsvc', 'usermanager', 'schedule', 'eventlog', 'eventsystem', 'cryptsvc', 'bfe', 'mpssvc', 'windefend', 'wdnissvc', 'sense', 'securityhealthservice', 'wscsvc', 'winmgmt', 'nsi', 'dhcp', 'dnscache', 'nlasvc', 'netprofm', 'netman', 'lanmanworkstation', 'trustedinstaller', 'staterepository', 'appxsvc', 'deviceinstall', 'keyiso', 'vaultsvc', 'winlogon', 'themes', 'textinputmanagementservice', 'msiserver']);
// Instâncias por usuário (nome_a1b2c) são recriadas pelo Windows a cada logon.
const isEssential = (name) => ESSENTIAL.has(name.toLowerCase()) || /_[0-9a-f]{4,}$/i.test(name);

const STATE_ON = `02${' 00'.repeat(11)}`;
function stateOff(now = Date.now()) {
  const b = Buffer.alloc(12);
  b[0] = 3;
  b.writeBigUInt64LE((BigInt(now) + 11644473600000n) * 10000n, 4);
  return b.toString('hex').toUpperCase().match(/../g).join(' ');
}
const same = (a, b) => a.exists === b.exists && (!a.exists || (a.type === b.type && String(a.value) === String(b.value)));
const REG_EXE = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');

// elevated(script, args, opções) é injetado: em produção pede o UAC.
function createChanges({ db, backupDir, elevated, listStartup, listPower, listTasks, mouseSub = 'Control Panel\\Mouse', approvedSub = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved', applyMouse = () => runPs(MOUSE_NOW) }) {
  const regGet = (t) => runPs(REG_GET, { args: t });
  async function regWrite(t, data) {
    const args = { ...t, data };
    if (t.hive === 'HKLM') await elevated(REG_WRITE, args); else await runPs(REG_WRITE, { args });
    if (!same(await regGet(t), data)) throw new Error('O Windows não manteve o valor gravado. Confira se outro programa controla esta configuração.');
  }
  async function exportKey(fullKey, label) {
    fs.mkdirSync(backupDir, { recursive: true });
    const file = path.join(backupDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${label.replace(/[^\w-]+/g, '_').slice(0, 60)}.reg`);
    await runPs('$null=& $A.exe export $A.key $A.file /y; if($LASTEXITCODE){ throw "Não foi possível criar o backup da chave. Nada foi alterado." }; Out-Data 1', { args: { exe: REG_EXE, key: fullKey, file } });
    if (!fs.statSync(file).size) throw new Error('O backup da chave ficou vazio. Nada foi alterado.');
    return file;
  }
  // Grava o backup antes. Ele só é descartado quando é certo que nada foi executado (autorização negada).
  async function guarded(kind, target, payload, fn, file) {
    const id = db.addBackup(kind, target, payload, file);
    try { await fn(); return id; } catch (e) {
      if (e.untouched) db.deleteBackup(id); else e.message += ' O valor anterior continua guardado em Alterações e backups.';
      throw e;
    }
  }

  async function mouse({ id, action }) {
    const t = TWEAKS.find((x) => x.id === id && x.kind === 'real');
    if (!t) throw new Error('Ajuste não disponível.');
    const target = { hive: 'HKCU', sub: mouseSub, name: id };
    const prev = await regGet(target);
    const next = { exists: true, type: 'String', value: action === 'default' ? t.def : t.target };
    if (same(prev, next)) return { unchanged: true };
    const file = await exportKey(`HKCU\\${mouseSub}`, `mouse-${id}`);
    await guarded('mouse', t.name, { target, prev, next }, () => regWrite(target, next), file);
    await applyMouse();
    return { ok: true };
  }

  async function startup({ id, enabled }) {
    const item = (await listStartup()).find((s) => s.id === id);
    if (!item) throw new Error('O programa não está mais na lista de inicialização.');
    if (item.enabled === enabled) return { unchanged: true };
    const target = { hive: item.hive, sub: `${approvedSub}\\${item.sub}`, name: item.value };
    const prev = await regGet(target);
    const next = { exists: true, type: 'Binary', value: enabled ? STATE_ON : stateOff() };
    await guarded('startup', item.name, { target, prev, next }, () => regWrite(target, next));
    return { ok: true };
  }

  async function power({ id }) {
    const plans = (await listPower()).plans;
    const next = plans.find((p) => p.id === id);
    const prev = plans.find((p) => p.active);
    if (!next || !prev) throw new Error('Plano de energia não encontrado.');
    if (next.active) return { unchanged: true };
    await guarded('power', next.name, { prev: { id: prev.id, name: prev.name }, next: { id: next.id, name: next.name } }, () => runPs(POWER, { args: { id: next.id } }));
    return { ok: true };
  }

  async function task({ path: taskPath, name, enabled }) {
    const t = (await listTasks()).find((x) => x.path === taskPath && x.name === name);
    if (!t) throw new Error('Tarefa não encontrada.');
    const was = t.state !== 'Disabled';
    if (was === enabled) return { unchanged: true };
    await guarded('task', name, { path: taskPath, name, prev: was, next: enabled }, () => elevated(TASK, { path: taskPath, name, enabled }));
    return { ok: true };
  }

  const serviceInfo = async (name) => { const s = await runPs(SERVICE_INFO, { args: { name } }); return { ...s, dependents: asArray(s.dependents), essential: isEssential(s.name) }; };
  async function service({ name, state, mode }) {
    if (isEssential(name)) throw new Error('Este serviço é essencial para o Windows e fica bloqueado.');
    const s = await serviceInfo(name);
    if (state === 'Stopped' || mode === 'disabled') {
      const need = s.dependents.filter((d) => isEssential(d.name));
      if (need.length) throw new Error(`Serviços essenciais dependem deste: ${need.map((d) => d.title).join(', ')}.`);
      const running = s.dependents.filter((d) => d.running);
      if (running.length) throw new Error(`Outros serviços em execução dependem deste: ${running.map((d) => d.title).join(', ')}. Nada foi alterado.`);
    }
    const change = { mode: mode && mode !== s.mode ? mode : null, state: state && state !== s.state ? state : null };
    if (!change.mode && !change.state) return { unchanged: true };
    if (change.state === 'Running' && (change.mode ?? s.mode) === 'disabled') throw new Error('Um serviço desativado não pode ser iniciado. Mude primeiro o tipo de inicialização.');
    const prev = { mode: change.mode ? s.mode : null, state: change.state ? s.state : null };
    await guarded('service', s.title, { name, prev, next: change }, () => elevated(SERVICE, { name, ...change }));
    return { ok: true };
  }

  async function revert(id) {
    const b = db.backup(id);
    if (!b) throw new Error('Backup não encontrado.');
    if (b.restored_at) throw new Error('Esta alteração já foi revertida.');
    const p = b.payload;
    if (b.kind === 'mouse' || b.kind === 'startup' || b.kind === 'regvalue') { await regWrite(p.target, p.prev); if (b.kind === 'mouse') await applyMouse(); }
    else if (b.kind === 'power') await runPs(POWER, { args: { id: p.prev.id } });
    else if (b.kind === 'task') await elevated(TASK, { path: p.path, name: p.name, enabled: p.prev });
    else if (b.kind === 'service') await elevated(SERVICE, { name: p.name, ...p.prev });
    else if (b.kind === 'regkey') {
      if (!fs.existsSync(b.file_path)) throw new Error('O arquivo de backup não existe mais.');
      const script = '$null=& $A.exe import $A.file; if($LASTEXITCODE){ throw "O Windows não conseguiu importar o backup." }';
      if (p.hive === 'HKLM') await elevated(script, { exe: REG_EXE, file: b.file_path });
      else await runPs(`${script}; Out-Data 1`, { args: { exe: REG_EXE, file: b.file_path } });
    } else throw new Error('Este registro serve só para consulta e não pode ser revertido automaticamente.');
    db.markRestored(id);
    return { ok: true };
  }

  return { mouse, startup, power, task, service, serviceInfo, revert, exportKey, regGet, regWrite, guarded };
}

const KINDS = { mouse: 'Mouse', startup: 'Inicialização', power: 'Energia', task: 'Tarefa agendada', service: 'Serviço', regkey: 'Chave de Registro', regvalue: 'Valor de Registro', network: 'Configuração de rede' };
const MODES = { auto: 'automático', 'delayed-auto': 'automático atrasado', demand: 'manual', disabled: 'desativado', Running: 'em execução', Stopped: 'parado' };
function describe(b) {
  const p = b.payload ?? {};
  const reg = (v) => (v?.exists ? String(v.value) : 'sem valor');
  const svc = (v) => [v.mode, v.state].filter(Boolean).map((x) => MODES[x] ?? x).join(', ');
  const text = {
    mouse: () => `de ${reg(p.prev)} para ${reg(p.next)}`, startup: () => (p.next.value.startsWith('02') ? 'ativado' : 'desativado'),
    power: () => `de ${p.prev.name} para ${p.next.name}`, task: () => (p.next ? 'ativada' : 'desativada'), service: () => `de ${svc(p.prev)} para ${svc(p.next)}`,
    regkey: () => 'removida', regvalue: () => 'removido', network: () => 'salva antes da redefinição, só para consulta',
  }[b.kind]?.() ?? '';
  return { id: b.id, ts: b.ts, kind: KINDS[b.kind] ?? b.kind, code: b.kind, target: b.target, name: p.target?.name ?? null, text, restoredAt: b.restored_at, revertible: b.kind !== 'network' };
}

module.exports = { createChanges, describe, isEssential, stateOff, STATE_ON };
