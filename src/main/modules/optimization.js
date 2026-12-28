'use strict';
const os = require('node:os');
const path = require('node:path');
const { runPs, asArray } = require('../ps');
const { scanFolders } = require('./storage');

const WIN = process.env.SystemRoot || 'C:\\Windows';
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const TEMP_GROUPS = [
  { id: 'user', name: 'Temporários do seu usuário', root: os.tmpdir(), note: 'Restos de instaladores e programas. Arquivos em uso não podem ser removidos.' },
  { id: 'windows', name: 'Temporários do Windows', root: path.join(WIN, 'Temp'), admin: true, note: 'Exige administrador para ver e limpar por completo.' },
  { id: 'dumps', name: 'Despejos de falhas de programas', root: path.join(LOCAL, 'CrashDumps'), note: 'Úteis apenas para investigar travamentos de programas.' },
  { id: 'wer', name: 'Relatórios de erro do Windows', root: path.join(LOCAL, 'Microsoft', 'Windows', 'WER'), level: 2, note: 'Relatórios já registrados pelo Windows.' },
  { id: 'update', name: 'Downloads do Windows Update', root: path.join(WIN, 'SoftwareDistribution', 'Download'), admin: true, note: 'O Windows baixa de novo o que precisar.' },
];

async function analyzeTemp(ctx) {
  const r = await scanFolders(TEMP_GROUPS.map((g) => ({ root: g.root, topFiles: 5, topFolders: 0 })), ctx);
  return TEMP_GROUPS.map((g, i) => ({ ...g, files: r[i].files, bytes: r[i].bytes, denied: r[i].denied, missing: !!r[i].missing }));
}

// StartupApproved: primeiro byte par = ativado, ímpar = desativado (mesma regra do Gerenciador de Tarefas).
const STARTUP = String.raw`
$ap='Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved'
function State($hive,$sub,$n){ $k=Try-Get { Get-Item -LiteralPath "$($hive):\$ap\$sub" }; $v=if($k){$k.GetValue($n)}; if($v){ ($v[0] % 2) -eq 0 } else { $true } }
$out=@()
foreach($s in @(@('HKCU','Software\Microsoft\Windows\CurrentVersion\Run','Run','Seu usuário'),@('HKLM','Software\Microsoft\Windows\CurrentVersion\Run','Run','Todos os usuários'),@('HKLM','Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run','Run32','Todos os usuários (32 bits)'))){
 $k=Try-Get { Get-Item -LiteralPath "$($s[0]):\$($s[1])" }
 if($k){ foreach($n in $k.GetValueNames()){ if($n){ $out+=@{hive=$s[0];sub=$s[2];value=$n;name=$n;command="$($k.GetValue($n))";scope=$s[3];source='Registro';enabled=(State $s[0] $s[2] $n)} } } }
}
foreach($f in @(@([Environment]::GetFolderPath('Startup'),'HKCU','Seu usuário'),@([Environment]::GetFolderPath('CommonStartup'),'HKLM','Todos os usuários'))){
 if($f[0] -and (Test-Path -LiteralPath $f[0])){ Get-ChildItem -LiteralPath $f[0] -File | Where-Object Name -ne 'desktop.ini' | ForEach-Object { $out+=@{hive=$f[1];sub='StartupFolder';value=$_.Name;name=$_.BaseName;command=$_.FullName;scope=$f[2];source='Pasta Inicializar';enabled=(State $f[1] 'StartupFolder' $_.Name)} } }
}
Out-Data $out`;

const getStartup = async () => asArray(await runPs(STARTUP)).map((s) => ({ ...s, id: `${s.hive}|${s.sub}|${s.value}` })).sort((a, b) => a.name.localeCompare(b.name));

function suggestions({ volumes, startup, uptime, memPercent }) {
  const list = [];
  for (const v of volumes) {
    const pct = (100 * v.free) / v.size;
    if (v.size && pct < 15) list.push({ title: `Libere espaço em ${v.letter}:`, text: `Restam ${pct.toFixed(0)}% livres. O Windows precisa de folga para atualizações e memória virtual.`, page: 'storage' });
  }
  const on = startup.filter((s) => s.enabled).length;
  if (on > 8) list.push({ title: `${on} programas iniciam com o Windows`, text: 'Revise a lista abaixo. Menos programas na inicialização significam um início de sessão mais rápido e menos memória ocupada.' });
  if (uptime > 14 * 86400) list.push({ title: 'Reinicie o computador', text: `O Windows está ligado há ${Math.floor(uptime / 86400)} dias.` });
  if (memPercent > 85) list.push({ title: 'Memória quase cheia', text: `${memPercent.toFixed(0)}% da RAM está em uso. Veja os programas que mais consomem.`, page: 'monitoring' });
  return list;
}

module.exports = { TEMP_GROUPS, analyzeTemp, getStartup, suggestions };
