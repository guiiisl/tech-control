'use strict';
const os = require('node:os');
const { runPs, runElevated, asArray } = require('../ps');
const f = require('./findings');

const STATE = String.raw`
Out-Data @{
 devices=@(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode<>0' | ForEach-Object { @{name=$_.Name;error=[int]$_.ConfigManagerErrorCode;id=$_.DeviceID} })
 disks=@(Try-Get { Get-PhysicalDisk | ForEach-Object { @{name=$_.FriendlyName;health="$($_.HealthStatus)";media="$($_.MediaType)"} } })
 volumes=@(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { @{letter=$_.DeviceID.TrimEnd(':');label=$_.VolumeName;fs=$_.FileSystem;size=[double]$_.Size;free=[double]$_.FreeSpace} })
 net=@(Try-Get { Get-NetConnectionProfile | ForEach-Object { @{name=$_.Name;alias=$_.InterfaceAlias;v4="$($_.IPv4Connectivity)";v6="$($_.IPv6Connectivity)"} } })
 reboot=[bool]((Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'))
}`;

// Indícios de hardware são raros e importantes: valem por 30 dias. Os demais erros, só pelo período pedido.
const EVENTS = String.raw`
$now=Get-Date; $since=$now.AddDays(-[int]$A.days)
$ev=@(try { Get-WinEvent -FilterHashtable @{LogName='System';Level=1,2,3;StartTime=$now.AddDays(-30)} -MaxEvents 6000 } catch { if($_.FullyQualifiedErrorId -notmatch 'NoMatchingEventsFound'){ throw } })
Out-Data @($ev | Where-Object { ($_.ProviderName -match 'WHEA|^disk$|^Ntfs$|^Display$|BugCheck|WER-SystemErrorReporting') -or ($_.ProviderName -eq 'Microsoft-Windows-Kernel-Power' -and $_.Id -eq 41) -or ($_.Level -le 2 -and $_.TimeCreated -ge $since) } |
 ForEach-Object { $m="$($_.Message)"; $d=if($_.ProviderName -eq 'disk' -and $m -match 'Harddisk(\d+)|(?:Disco|Disk) (\d+)'){ [int]("$($matches[1])$($matches[2])") }else{$null}; [pscustomobject]@{p=$_.ProviderName;i=$_.Id;d=$d;t=$_.TimeCreated;m=$m} } |
 Group-Object p,i,d | ForEach-Object { $x=$_.Group[0]; @{provider=$x.p;id=$x.i;disk=$x.d;count=$_.Count;last=(To-Iso $x.t);message=$x.m.Substring(0,[math]::Min(500,$x.m.Length))} })`;
const readState = async () => {
  const s = await runPs(STATE);
  for (const k of ['devices', 'disks', 'volumes', 'net']) s[k] = asArray(s[k]);
  return s;
};
const readEvents = async (days) => f.eventFindings(asArray(await runPs(EVENTS, { args: { days } })));
const online = (net) => net.some((n) => n.v4 === 'Internet' || n.v6 === 'Internet');

function connectivityFinding(net) {
  if (online(net)) return null;
  return net.length
    ? { severity: 'warning', title: 'Rede conectada, mas sem internet', explanation: 'O Windows vê uma rede local, porém não confirma acesso à internet.', solution: 'Abra Rede e execute o teste de conectividade para localizar a falha.', page: 'network' }
    : { severity: 'warning', title: 'Nenhuma rede conectada', explanation: 'Não há conexão de rede ativa.', solution: 'Confira o cabo ou o Wi-Fi.', page: 'network' };
}

const rebootFinding = { severity: 'info', title: 'O Windows aguarda uma reinicialização', explanation: 'Há atualização ou manutenção que só termina depois de reiniciar.', solution: 'Salve seu trabalho e reinicie quando puder.' };

async function overview() {
  const [s, events] = await Promise.all([readState(), readEvents(2).catch(() => [])]);
  const alerts = [...f.volumeFindings(s.volumes), ...f.deviceFindings(s.devices), ...f.diskFindings(s.disks),
    ...events.filter((e) => e.severity === 'critical').map((e) => ({ ...e, page: e.disk != null ? 'storage' : 'diagnostics' }))];
  const c = connectivityFinding(s.net);
  if (c) alerts.push(c);
  if (s.reboot) alerts.push(rebootFinding);
  return { volumes: s.volumes, net: s.net, online: online(s.net), alerts: f.bySeverity(alerts), at: Date.now() };
}

async function runDiagnostics(db) {
  const [s, events] = await Promise.all([readState(), readEvents(7)]);
  const hw = events.filter((e) => e.hardware);
  const other = events.filter((e) => !e.hardware);
  const c = connectivityFinding(s.net);
  const uptimeDays = os.uptime() / 86400;
  const maint = [];
  if (s.reboot) maint.push(rebootFinding);
  if (uptimeDays > 14) maint.push({ severity: 'info', title: `Windows ligado há ${Math.floor(uptimeDays)} dias`, explanation: 'Longos períodos sem reiniciar adiam atualizações.', solution: 'Reinicie quando for conveniente.' });
  const section = (id, title, okText, list) => ({ id, title, okText, findings: f.bySeverity(list) });
  const sections = [
    section('devices', 'Dispositivos e drivers', 'Nenhum dispositivo relata problema.', f.deviceFindings(s.devices)),
    section('disks', 'Discos e espaço', `${s.disks.length} disco(s) sem alerta de saúde e com espaço suficiente.`, [...f.diskFindings(s.disks), ...f.volumeFindings(s.volumes)]),
    section('hardware', 'Indícios de falha de hardware nos últimos 30 dias', 'Nenhum erro de hardware registrado nos últimos 30 dias.', hw),
    section('network', 'Conectividade', 'O Windows confirma acesso à internet.', c ? [c] : []),
    section('events', 'Outros erros do sistema nos últimos 7 dias', 'Nenhum outro erro registrado.', other),
    section('maintenance', 'Manutenção', 'Nenhuma pendência.', maint),
  ];
  const all = sections.flatMap((x) => x.findings);
  const n = (sev) => all.filter((x) => x.severity === sev).length;
  const summary = `${n('critical')} crítico(s), ${n('warning')} aviso(s), ${n('info')} informativo(s)`;
  const report = { sections, summary, counts: { critical: n('critical'), warning: n('warning'), info: n('info') }, at: Date.now() };
  report.id = db.addReport(summary, report);
  return report;
}

// Verificações de integridade somente leitura. Nenhuma delas repara arquivos.
const INTEGRITY = {
  dism: { name: 'Verificação rápida do repositório do Windows (DISM CheckHealth)', script: String.raw`@{state="$((Repair-WindowsImage -Online -CheckHealth -NoRestart).ImageHealthState)"}` },
  sfc: { name: 'Verificação dos arquivos protegidos (SFC verifyonly)', script: String.raw`$t0=(Get-Date).ToString("yyyy-MM-dd HH:mm:ss"); $null=& "$env:SystemRoot\System32\sfc.exe" /verifyonly; @{code=$LASTEXITCODE;tail=@(Get-Content "$env:SystemRoot\Logs\CBS\CBS.log" -Tail 4000 | Where-Object { $_ -match '\[SR\]' -and $_.Length -gt 19 -and $_.Substring(0,19) -ge $t0 } | Where-Object { $_ -notmatch 'Verify complete|Verifying \d+|Beginning Verify' } | Select-Object -Last 12)}` },
};

function interpretIntegrity(kind, r) {
  if (kind === 'dism') {
    if (r.state === 'Healthy') return { severity: 'ok', title: 'O repositório de componentes está íntegro', explanation: 'O Windows não tem dano registrado nos componentes usados para reparo.', solution: '' };
    if (r.state === 'Repairable') return { severity: 'warning', title: 'O repositório tem danos reparáveis', explanation: 'Há componentes corrompidos que o DISM consegue restaurar.', solution: 'O reparo fica no módulo Avançado.' };
    return { severity: 'critical', title: 'O repositório não pode ser reparado', explanation: `Estado informado pelo Windows: ${r.state}.`, solution: 'Faça backup e considere a reinstalação de reparo do Windows.' };
  }
  const tail = asArray(r.tail).join('\n');
  if (/cannot (repair|verify)|hash mismatch|corrupt/i.test(tail)) return { severity: 'warning', title: 'Foram encontradas violações de integridade', explanation: 'Pelo menos um arquivo protegido do Windows não confere com o original. Nada foi alterado.', solution: 'O reparo com SFC fica no módulo Avançado.', message: tail };
  if (r.code === 0) return { severity: 'ok', title: 'Nenhuma violação de integridade encontrada', explanation: 'Os arquivos protegidos do Windows conferem com os originais.', solution: '' };
  return { severity: 'warning', title: 'A verificação não terminou normalmente', explanation: `O SFC terminou com o código ${r.code}.`, solution: 'Reinicie o Windows e tente de novo.', message: tail };
}

const integrity = async (kind, dir) => interpretIntegrity(kind, await runElevated(INTEGRITY[kind].script, dir));

const SEV = { critical: 'CRÍTICO', warning: 'AVISO', info: 'INFORMAÇÃO', ok: 'OK' };
function reportToText(r) {
  const lines = ['TECH CONTROL - Relatório de diagnóstico', new Date(r.at).toLocaleString('pt-BR'), r.summary, ''];
  for (const s of r.sections) {
    lines.push(`== ${s.title}`);
    if (!s.findings.length) lines.push(s.okText);
    for (const x of s.findings) {
      lines.push(`[${SEV[x.severity]}] ${x.title}${x.count > 1 ? ` (${x.count} vezes)` : ''}`, `  ${x.explanation}`, `  O que fazer: ${x.solution}`);
      if (x.message) lines.push(`  Mensagem original: ${x.message.replace(/\s+/g, ' ')}`);
    }
    lines.push('');
  }
  return lines.join('\r\n');
}

// Erros registrados por número de disco, para a página Armazenamento.
async function diskEvents() {
  const byDisk = {};
  for (const e of f.bySeverity(await readEvents(7))) if (e.disk != null) (byDisk[e.disk] ??= []).push(e);
  return byDisk;
}

module.exports = { overview, diskEvents, runDiagnostics, integrity, INTEGRITY, interpretIntegrity, reportToText };
