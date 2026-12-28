'use strict';
const { runPs, asArray } = require('../ps');

// Mesmas regras de "Aplicativos instalados": ignora componentes de sistema e atualizações.
const SCRIPT = String.raw`
$out=@()
foreach($r in @(@('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall','64 bits'),@('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall','32 bits'),@('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall','Seu usuário'))){
 Get-ChildItem -LiteralPath $r[0] -EA SilentlyContinue | ForEach-Object { $k=$_; $n=$k.GetValue('DisplayName')
  if($n -and $k.GetValue('SystemComponent') -ne 1 -and -not $k.GetValue('ParentKeyName') -and $k.GetValue('ReleaseType') -notmatch 'Update|Hotfix'){
   $out+=@{key=$k.Name;name="$n";publisher="$($k.GetValue('Publisher'))";version="$($k.GetValue('DisplayVersion'))";sizeKb=$k.GetValue('EstimatedSize');date="$($k.GetValue('InstallDate'))";location="$($k.GetValue('InstallLocation'))";scope=$r[1];hasUninstaller=[bool]$k.GetValue('UninstallString')} } } }
Out-Data $out`;

function parseDate(s) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(s || '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d.getTime() : null;
}

function normalize(list) {
  const seen = new Set();
  return list.map((a) => ({ ...a, name: a.name.trim(), size: a.sizeKb > 0 ? a.sizeKb * 1024 : null, date: parseDate(a.date) }))
    .filter((a) => { const k = `${a.name}|${a.version}|${a.publisher}`; return seen.has(k) ? false : seen.add(k); })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

const listApps = async () => normalize(asArray(await runPs(SCRIPT)));

module.exports = { listApps, normalize, parseDate };
