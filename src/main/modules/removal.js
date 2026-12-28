'use strict';
// Exclusões: limpeza de temporários e resíduos de programas. Só remove itens que uma análise anterior
// listou e que o usuário marcou; a interface envia números de itens, nunca caminhos.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPs, asArray } = require('../ps');

const env = process.env;
const WIN = env.SystemRoot || 'C:\\Windows';
const HOME = os.homedir();
const LOCAL = env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const ROAMING = env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
const DATA = env.ProgramData || 'C:\\ProgramData';
const PF = [...new Set([env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)']].filter(Boolean))];

const low = (p) => path.resolve(p).toLowerCase().replace(/\\+$/, '');
const inside = (child, parent) => { const c = low(child); const p = low(parent); return c === p || c.startsWith(`${p}\\`); };
const DAY = 86400000;

/* ---------- Temporários ---------- */

const RUNNING = String.raw`Out-Data @(Get-Process | ForEach-Object { Try-Get { $_.Path } } | Where-Object { $_ } | Sort-Object -Unique)`;
const runningPaths = async () => asArray(await runPs(RUNNING));

// Item recente ou com programa aberto dentro fica de fora: pode ser um instalador ou aplicativo portátil em uso.
function cleanable(entries, running, now = Date.now()) {
  const ok = [];
  let skipped = 0;
  for (const e of entries) {
    if (now - e.newest < DAY || e.incomplete || running.some((r) => inside(r, e.path))) skipped++;
    else ok.push(e);
  }
  return { ok, skipped };
}

// Apaga sem seguir junções: de um atalho de pasta remove só o próprio atalho.
const DELETE = String.raw`
$roots=@("$env:SystemRoot\Temp\","$env:SystemRoot\SoftwareDistribution\Download\")
$open=@(Get-Process | ForEach-Object { Try-Get { $_.Path } } | Where-Object { $_ })
function Remove-Tree($p){ $a=[IO.File]::GetAttributes($p)
 if($a -band [IO.FileAttributes]::Directory){ if(-not ($a -band [IO.FileAttributes]::ReparsePoint)){ foreach($c in [IO.Directory]::GetFileSystemEntries($p)){ try { Remove-Tree $c } catch { } } }; [IO.Directory]::Delete($p,$false) }
 else { if($a -band [IO.FileAttributes]::ReadOnly){ [IO.File]::SetAttributes($p,[IO.FileAttributes]::Normal) }; [IO.File]::Delete($p) } }
foreach($p in @($A.paths)){ $f=[IO.Path]::GetFullPath($p); if(@($open | Where-Object { $_ -eq $f -or $_.StartsWith("$f\",[StringComparison]::OrdinalIgnoreCase) }).Count){ continue }; if(@($roots | Where-Object { $f.StartsWith($_,[StringComparison]::OrdinalIgnoreCase) -and $f.Length -gt $_.Length }).Count){ try { Remove-Tree $f } catch { } } }
@{done=$true}`;

// Lista com administrador as pastas que o usuário comum não consegue abrir. Somente leitura.
const LIST = String.raw`
$roots=@("$env:SystemRoot\Temp","$env:SystemRoot\SoftwareDistribution\Download"); $out=@()
$epoch=[datetime]::new(1970,1,1,0,0,0,[DateTimeKind]::Utc)
foreach($root in @($A.roots)){ if($roots -notcontains $root){ continue }
 foreach($i in Get-ChildItem -LiteralPath $root -Force){ if($i.Attributes -band [IO.FileAttributes]::ReparsePoint){ continue }
  $size=0L; $files=0; $new=[datetime]::MinValue; $bad=$false; $stack=[Collections.Generic.Stack[object]]::new(); $stack.Push($i)
  while($stack.Count){ $x=$stack.Pop(); foreach($d in $x.LastWriteTimeUtc,$x.CreationTimeUtc){ if($d -gt $new){ $new=$d } }
   if($x -is [IO.DirectoryInfo]){ try { foreach($c in $x.GetFileSystemInfos()){ if(-not ($c.Attributes -band [IO.FileAttributes]::ReparsePoint)){ $stack.Push($c) } } } catch { $bad=$true } } else { $size+=$x.Length; $files++ } }
  $out+=@{root=$root;path=$i.FullName;size=$size;files=$files;newest=[math]::Round(($new-$epoch).TotalMilliseconds);incomplete=$bad} } }
@{entries=$out}`;

// Lixeira com elevação, para pastas como Arquivos de Programas.
const RECYCLE = String.raw`
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class TCShell {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Op { public IntPtr h; public uint f; public string from; public string to; public ushort flags; public bool any; public IntPtr map; public string title; }
 [DllImport("shell32.dll", CharSet=CharSet.Unicode)] static extern int SHFileOperation(ref Op o);
 public static int Recycle(string p) { var o = new Op { f = 3, from = p + "\0", flags = 0x40 | 0x10 | 0x4 | 0x400 }; return SHFileOperation(ref o); }
}
'@
foreach($p in @($A.paths)){ if(-not ([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint)){ $null=[TCShell]::Recycle($p) } }
@{done=$true}`;

const gone = (p) => { try { fs.lstatSync(p); return false; } catch (e) { return e.code === 'ENOENT'; } };

/* ---------- Resíduos de programas ---------- */

// Nomes que nunca identificam um programa sozinhos.
const GENERIC = new Set(['microsoft', 'windows', 'commonfiles', 'google', 'adobe', 'apple', 'intel', 'nvidia', 'nvidiacorporation', 'amd', 'realtek', 'oracle', 'java', 'mozilla', 'temp', 'packages', 'programs', 'program', 'classes', 'policies', 'clients', 'wow6432node', 'registeredapplications', 'packagecache', 'cache', 'data', 'update', 'updater', 'setup', 'installer', 'driver', 'drivers', 'games', 'tools', 'system', 'users', 'public', 'default', 'desktop', 'documents', 'downloads', 'software', 'config', 'local', 'roaming', 'common', 'shared', 'launcher', 'client', 'server', 'studio', 'player', 'techcontrol']);
const flat = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const stripVersion = (s) => String(s ?? '').replace(/\((?:[^)]*(?:bit|x64|x86|user|usu[aá]rio|remove only)[^)]*)\)/gi, ' ').replace(/\b(?:x64|x86|64-?bits?|32-?bits?)\b/gi, ' ').replace(/\b(?:vers[aã]o|version|v)?\s*\d+(?:\.\d+)+\b.*$/i, ' ').trim();
const nameKey = (s) => flat(stripVersion(s));

const PROTECTED_TREES = [WIN, ...PF.map((p) => path.join(p, 'Common Files')), ...PF.map((p) => path.join(p, 'WindowsApps')), ...PF.flatMap((p) => ['Windows Defender', 'Windows NT', 'WindowsPowerShell', 'Internet Explorer', 'Windows Mail', 'Windows Media Player', 'Windows Photo Viewer'].map((d) => path.join(p, d))),
  ...[LOCAL, ROAMING, DATA].map((p) => path.join(p, 'Microsoft')), path.join(LOCAL, 'Packages'), path.join(DATA, 'Package Cache')];
const PROTECTED_EXACT = [...PF, DATA, LOCAL, ROAMING, path.join(LOCAL, 'Programs'), path.join(HOME, 'AppData'), path.join(HOME, 'AppData', 'LocalLow'), HOME, path.dirname(HOME), os.tmpdir(),
  ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive', 'Saved Games'].map((d) => path.join(HOME, d))];

function isProtected(p) {
  if (!/^[A-Za-z]:\\/.test(p)) return true;
  if (low(p).split('\\').length < 2 || /^[a-z]:$/.test(low(p))) return true;
  // Também protege qualquer pasta que contenha uma área protegida.
  return PROTECTED_TREES.some((t) => inside(p, t) || inside(t, p)) || PROTECTED_EXACT.some((e) => inside(e, p));
}

const usedByOthers = (p, others) => others.some((o) => o.location && /^[A-Za-z]:\\/.test(o.location) && low(o.location).length > 3 && (inside(o.location, p) || inside(p, o.location)));

// Separa executável e argumentos do comando de desinstalação gravado pelo programa.
function parseUninstall(cmd, exists = fs.existsSync) {
  const s = String(cmd ?? '').trim().replace(/%([^%]+)%/g, (m, n) => env[n] ?? m);
  const msi = /msiexec(?:\.exe)?"?\s.*?(\{[0-9a-f-]{36}\})/i.exec(s);
  if (msi) return { exe: path.join(WIN, 'System32', 'msiexec.exe'), args: `/x ${msi[1]}` };
  const quoted = /^"([^"]+)"\s*(.*)$/.exec(s);
  if (quoted) return exists(quoted[1]) ? { exe: quoted[1], args: quoted[2] } : null;
  const re = /\.(?:exe|cmd|bat)(?=\s|$)/gi;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    let exe = s.slice(0, m.index + m[0].length);
    if (!/[\\/]/.test(exe)) exe = path.join(WIN, 'System32', exe);
    if (exists(exe)) return { exe, args: s.slice(m.index + m[0].length).trim() };
  }
  return null;
}

const APP_KEY = String.raw`
$k=Try-Get { Get-Item -LiteralPath "Registry::$($A.key)" }
if($k){ Out-Data @{exists=$true;command="$($k.GetValue('UninstallString'))";icon="$($k.GetValue('DisplayIcon'))"} } else { Out-Data @{exists=$false} }`;
const RUN = String.raw`
$o=@{FilePath=$A.exe;Wait=$true;PassThru=$true}; if($A.args){ $o.ArgumentList=$A.args }; if(Test-Path -LiteralPath (Split-Path $A.exe)){ $o.WorkingDirectory=Split-Path $A.exe }
try { $p=Start-Process @o; Out-Data @{started=$true;code=$p.ExitCode} } catch { Out-Data @{started=$false;error=$_.Exception.Message} }`;

const FIND = String.raw`
function Flat($s){ "$s".ToLowerInvariant() -replace '[^a-z0-9]','' }
function In-Dir($t){ if(-not $A.dir -or -not $t){ return $false }; $x="$t".Trim().TrimStart('"'); $x.StartsWith("$($A.dir)\",[StringComparison]::OrdinalIgnoreCase) }
$never='microsoft','classes','policies','clients','wow6432node','registeredapplications'; $names=@($A.names); $keys=@(); $vals=@(); $links=@()
foreach($loc in @(@('HKCU','Software'),@('HKLM','Software'),@('HKLM','Software\WOW6432Node'))){
 $k=Try-Get { Get-Item -LiteralPath "$($loc[0]):\$($loc[1])" }; if(-not $k){ continue }
 foreach($n in $k.GetSubKeyNames()){ $f=Flat $n; if($never -contains $f){ continue }
  if($names -contains $f){ $keys+=@{hive=$loc[0];sub="$($loc[1])\$n"} }
  elseif($A.publisher -and $f -eq $A.publisher){ $p=Try-Get { $k.OpenSubKey($n) }; if($p){ foreach($m in $p.GetSubKeyNames()){ if($names -contains (Flat $m)){ $keys+=@{hive=$loc[0];sub="$($loc[1])\$n\$m"} } } } } } }
foreach($loc in @(@('HKCU','Software\Microsoft\Windows\CurrentVersion'),@('HKLM','Software\Microsoft\Windows\CurrentVersion'),@('HKLM','Software\WOW6432Node\Microsoft\Windows\CurrentVersion'))){
 $r=Try-Get { Get-Item -LiteralPath "$($loc[0]):\$($loc[1])\Run" }; if($r){ foreach($n in $r.GetValueNames()){ if(In-Dir $r.GetValue($n)){ $vals+=@{hive=$loc[0];sub="$($loc[1])\Run";name=$n} } } }
 $r=Try-Get { Get-Item -LiteralPath "$($loc[0]):\$($loc[1])\App Paths" }; if($r){ foreach($n in $r.GetSubKeyNames()){ $q=Try-Get { $r.OpenSubKey($n) }; if($q -and (In-Dir $q.GetValue(''))){ $keys+=@{hive=$loc[0];sub="$($loc[1])\App Paths\$n"} } } } }
if($A.dir){ $sh=New-Object -ComObject WScript.Shell
 foreach($d in 'Programs','CommonPrograms','DesktopDirectory','CommonDesktopDirectory'){ $p=[Environment]::GetFolderPath($d); if($p){ Get-ChildItem -LiteralPath $p -Filter *.lnk -Recurse -EA SilentlyContinue | ForEach-Object { if(In-Dir (Try-Get { $sh.CreateShortcut($_.FullName).TargetPath })){ $links+=$_.FullName } } } } }
Out-Data @{regKeys=$keys;regValues=$vals;links=$links}`;

function dirSize(root) {
  let size = 0;
  let files = 0;
  const stack = [root];
  while (stack.length && files < 200000) {
    let list;
    const d = stack.pop();
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p); else { files++; try { size += fs.lstatSync(p).size; } catch { /* sem acesso */ } }
    }
  }
  return { size, files };
}

const isPlainDir = (p) => { try { const s = fs.lstatSync(p); return s.isDirectory() && !s.isSymbolicLink(); } catch { return false; } };

// Pasta do programa: a informada por ele ou, na falta, a do desinstalador ou do ícone.
function installDir(app, details) {
  const icon = /^"?([A-Za-z]:\\[^",]+?\.(?:exe|ico))/i.exec(details.icon || '')?.[1];
  const un = parseUninstall(details.command, () => true)?.exe;
  for (const c of [app.location?.replace(/^"|"$/g, ''), un && path.dirname(un), icon && path.dirname(icon)]) {
    if (!c || !/^[A-Za-z]:\\/.test(c)) continue;
    const p = path.resolve(c);
    if (!isProtected(p)) return p;
  }
  return null;
}

const ROOTS = [...PF.map((p) => [p, 'Programa']), [path.join(LOCAL, 'Programs'), 'Programa'], [DATA, 'Dados do programa'], [LOCAL, 'Dados do seu usuário'], [path.join(HOME, 'AppData', 'LocalLow'), 'Dados do seu usuário'], [ROAMING, 'Dados do seu usuário']];

async function findLeftovers({ app, dir }, others, roots = ROOTS) {
  const key = nameKey(app.name);
  const publisher = flat(app.publisher);
  // Nome curto, genérico ou igual ao de outro programa instalado não serve como prova.
  const nameOk = key.length >= 4 && !GENERIC.has(key) && !others.some((o) => nameKey(o.name) === key || flat(o.publisher) === key);
  const names = nameOk ? [...new Set([key, flat(app.name)])] : [];
  const items = [];
  const seen = new Set();
  const addDir = (p, group, why) => {
    if (seen.has(low(p)) || !isPlainDir(p) || isProtected(p) || usedByOthers(p, others)) return;
    seen.add(low(p));
    items.push({ type: 'folder', path: p, group, why, ...dirSize(p) });
  };
  if (dir) {
    const related = nameOk && (flat(path.basename(dir)).includes(key) || key.includes(flat(path.basename(dir))));
    // Uma pasta logo na raiz do disco só entra se o nome corresponder ao programa.
    if (related || low(dir).split('\\').length >= 3) addDir(dir, 'Programa', 'Pasta de instalação informada pelo programa');
  }
  if (names.length) {
    for (const [root, group] of roots) {
      let list;
      try { list = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { continue; }
      for (const e of list) {
        const f = nameKey(e.name) || flat(e.name);
        const p = path.join(root, e.name);
        if (names.includes(f)) addDir(p, group, 'O nome da pasta é igual ao do programa');
        else if (publisher && f === publisher && f !== 'microsoft') {
          try { for (const s of fs.readdirSync(p, { withFileTypes: true })) if (s.isDirectory() && names.includes(nameKey(s.name))) addDir(path.join(p, s.name), group, 'Pasta com o nome do programa dentro da pasta do fabricante'); } catch { /* sem acesso */ }
        }
      }
    }
  }
  const r = await runPs(FIND, { args: { names, publisher: publisher.length >= 3 && publisher !== 'microsoft' ? publisher : null, dir } });
  for (const p of asArray(r.links)) items.push({ type: 'file', path: p, group: 'Atalhos', why: 'O atalho aponta para a pasta do programa', size: null });
  for (const k of asArray(r.regKeys)) items.push({ type: 'regkey', hive: k.hive, sub: k.sub, path: `${k.hive}\\${k.sub}`, group: 'Registro', why: /App Paths/i.test(k.sub) ? 'Aponta para a pasta do programa' : 'A chave tem o nome do programa' });
  for (const v of asArray(r.regValues)) items.push({ type: 'regvalue', hive: v.hive, sub: v.sub, name: v.name, path: `${v.hive}\\${v.sub}\\${v.name}`, group: 'Registro', why: 'Inicialização que aponta para a pasta do programa' });
  return { items: items.map((x, id) => ({ id, ...x })), nameOk, dir };
}

const DEL_KEY = String.raw`$root=if($A.hive -eq 'HKCU'){[Microsoft.Win32.Registry]::CurrentUser}else{[Microsoft.Win32.Registry]::LocalMachine}; $root.DeleteSubKeyTree($A.sub,$false)`;

function createRemoval({ db, changes, elevated, trash, scanFolders, tempGroups, listApps, roots }) {
  let plan = [];
  let session = null;

  async function cleanPlan(ids, ctx) {
    const groups = tempGroups.filter((g) => ids.includes(g.id));
    const [lists, running] = await Promise.all([scanFolders(groups.map((g) => ({ root: g.root, level: g.level, plan: true })), ctx), runningPaths()]);
    plan = [];
    let skipped = 0;
    let note = null;
    const denied = groups.filter((_g, i) => lists[i].denied);
    const asAdmin = denied.filter((g) => g.admin);
    if (asAdmin.length) {
      try {
        const r = asArray((await elevated(LIST, { roots: asAdmin.map((g) => g.root) })).entries);
        groups.forEach((g, i) => { if (asAdmin.includes(g)) lists[i].entries = r.filter((e) => low(e.root) === low(g.root)); });
      } catch (e) { note = `${asAdmin.map((g) => g.name).join(' e ')}: ${e.message}`; }
    }
    groups.forEach((g, i) => {
      const r = cleanable(lists[i].entries, [...running, process.execPath], Date.now());
      skipped += r.skipped;
      for (const e of r.ok) plan.push({ id: plan.length, group: g.name, admin: !!g.admin, path: e.path, size: e.size, files: e.files, newest: e.newest });
    });
    return { items: plan, skipped, note };
  }

  async function clean(ids, { report }) {
    const chosen = plan.filter((x) => ids.includes(x.id));
    if (!chosen.length) throw new Error('Nenhum item da análise atual foi selecionado.');
    const user = chosen.filter((x) => !x.admin);
    const admin = chosen.filter((x) => x.admin);
    for (let i = 0; i < user.length; i++) {
      try { await trash(user[i].path); } catch { /* em uso: aparece como não removido */ }
      if (i % 10 === 0) report({ files: i + 1 });
    }
    let note = null;
    if (admin.length) try { await elevated(DELETE, { paths: admin.map((x) => x.path) }); } catch (e) { note = e.message; }
    const removed = chosen.filter((x) => gone(x.path));
    plan = [];
    const sum = (l) => l.reduce((a, x) => a + x.size, 0);
    return { removed: removed.length, kept: chosen.length - removed.length, trashBytes: sum(removed.filter((x) => !x.admin)), freedBytes: sum(removed.filter((x) => x.admin)), note };
  }

  async function uninstall(key, { signal }) {
    const app = (await listApps()).find((a) => a.key === key);
    if (!app) throw new Error('O programa não está mais na lista.');
    if (nameKey(app.name) === 'techcontrol') throw new Error('Feche o TECH CONTROL e desinstale-o pela tela Aplicativos instalados do Windows.');
    const details = await runPs(APP_KEY, { args: { key } });
    const cmd = parseUninstall(details.command);
    if (!cmd) throw new Error('Este programa não informa um desinstalador válido. Use a tela Aplicativos instalados do Windows.');
    session = { app, dir: installDir(app, details), id: db.addUninstall(app, 'em andamento'), items: null };
    try {
      const r = await runPs(RUN, { args: cmd, signal, timeout: 2 * 3600000 });
      if (!r.started) throw new Error(`O desinstalador não foi iniciado: ${r.error}`);
      return { ...(await check()), code: r.code };
    } catch (e) {
      db.setUninstall(session.id, e.name === 'AbortError' ? 'espera interrompida' : 'falhou', []);
      throw e;
    }
  }

  // Alguns desinstaladores se copiam e fecham antes de terminar; a verificação pode ser repetida.
  async function check() {
    if (!session) throw new Error('Nenhuma desinstalação em andamento.');
    const r = await runPs(APP_KEY, { args: { key: session.app.key } });
    db.setUninstall(session.id, r.exists ? 'ainda instalado' : 'desinstalado', []);
    return { name: session.app.name, installed: r.exists };
  }

  async function leftovers() {
    if (!session) throw new Error('Nenhuma desinstalação em andamento.');
    if ((await check()).installed) throw new Error('O programa ainda aparece como instalado. A busca de resíduos só é liberada depois da desinstalação.');
    const r = await findLeftovers(session, await listApps(), roots);
    session.items = r.items;
    return { name: session.app.name, items: r.items, nameOk: r.nameOk };
  }

  async function removeLeftovers(ids) {
    const chosen = session?.items?.filter((x) => ids.includes(x.id)) ?? [];
    if (!chosen.length) throw new Error('Nenhum resíduo da análise atual foi selecionado.');
    const others = await listApps();
    if (others.some((a) => a.key === session.app.key)) throw new Error('O programa voltou a aparecer como instalado. Nada foi removido.');
    const results = [];
    const files = chosen.filter((x) => x.type === 'folder' || x.type === 'file').filter((x) => {
      if (isProtected(x.path) && x.type === 'folder' || usedByOthers(x.path, others)) { results.push({ path: x.path, ok: false, error: 'Protegido ou usado por outro programa' }); return false; }
      return true;
    });
    for (const x of files) try { await trash(x.path); } catch { /* tenta com administrador abaixo */ }
    const left = files.filter((x) => !gone(x.path));
    let denied = null;
    if (left.length) try { await elevated(RECYCLE, { paths: left.map((x) => x.path) }); } catch (e) { denied = e.message; }
    for (const x of files) { const ok = gone(x.path); results.push({ path: x.path, ok, error: ok ? null : denied ?? 'Em uso ou sem permissão' }); }
    for (const x of chosen.filter((c) => c.type === 'regkey' || c.type === 'regvalue')) {
      try {
        if (x.type === 'regvalue') {
          const target = { hive: x.hive, sub: x.sub, name: x.name };
          const prev = await changes.regGet(target);
          await changes.guarded('regvalue', x.path, { target, prev }, () => changes.regWrite(target, { exists: false }));
        } else {
          const file = await changes.exportKey(x.path, x.sub.split('\\').pop());
          await changes.guarded('regkey', x.path, { hive: x.hive, sub: x.sub, hash: changes.hashOf(file) }, () => (x.hive === 'HKLM' ? elevated(DEL_KEY, { hive: x.hive, sub: x.sub }) : runPs(`${DEL_KEY}; Out-Data 1`, { args: { hive: x.hive, sub: x.sub } })), file);
        }
        results.push({ path: x.path, ok: true, error: null });
      } catch (e) { results.push({ path: x.path, ok: false, error: e.message }); }
    }
    session.items = session.items.filter((x) => !results.some((r) => r.ok && r.path === x.path));
    db.setUninstall(session.id, results.every((r) => r.ok) ? 'resíduos removidos' : 'resíduos removidos em parte', results);
    return { results };
  }

  return { cleanPlan, clean, uninstall, check, leftovers, removeLeftovers };
}

module.exports = { createRemoval, cleanable, parseUninstall, nameKey, isProtected, usedByOthers, installDir, findLeftovers, DELETE, RECYCLE, LIST };
