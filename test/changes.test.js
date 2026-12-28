'use strict';
// Alterações reais, somente em chaves e pastas descartáveis criadas aqui e apagadas no fim.
// "elevated" roda o mesmo script sem pedir administrador; o UAC em si não é testado.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../src/main/db');
const { runPs } = require('../src/main/ps');
const { scanFolders } = require('../src/main/modules/storage');
const { checkTarget, createChanges, describe, isEssential, stateOff, STATE_ON } = require('../src/main/modules/changes');
const R = require('../src/main/modules/removal');
const repair = require('../src/main/modules/repair');

const elevated = async (script, args) => JSON.parse((await runPs(`function Write-Text($t){}\n$r=& {${script}\n}; Out-Data @{r=(ConvertTo-Json -InputObject $r -Compress -Depth 6)}`, { args })).r ?? 'null');
const denied = async () => { throw Object.assign(new Error('negada'), { untouched: true }); };

function setup(t, extra = {}) {
  const tag = `TcTeste${crypto.randomBytes(5).toString('hex')}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-mod-'));
  const db = openDatabase(path.join(dir, 'a.db'));
  const base = `Software\\${tag}`;
  t.after(async () => {
    db.close();
    await runPs('if($A.k -match "^Software\\\\TcTeste[0-9a-f]{10}$"){ [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($A.k,$false) }; Out-Data 1', { args: { k: base } });
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const c = createChanges({ db, backupDir: path.join(dir, 'backups'), elevated, mouseSub: `${base}\\Mouse`, approvedSub: `${base}\\Approved`, applyMouse: async () => {}, listStartup: async () => [], listPower: async () => ({ plans: [] }), listTasks: async () => [], ...extra });
  return { tag, dir, db, base, c };
}
const str = (value) => ({ exists: true, type: 'String', value });

test.describe('alterações', { concurrency: 5 }, () => {
test('ajuste de mouse: backup da chave, aplicação, padrão e reversão', async (t) => {
  const { db, base, c } = setup(t);
  const target = { hive: 'HKCU', sub: `${base}\\Mouse`, name: 'MouseSpeed' };
  await c.regWrite(target, str('1'));
  await c.mouse({ id: 'MouseSpeed', action: 'apply' });
  assert.equal((await c.regGet(target)).value, '0');
  const b = db.backups()[0];
  assert.ok(fs.readFileSync(b.file_path, 'utf16le').includes('"MouseSpeed"="1"'));
  assert.equal(describe(b).text, 'de 1 para 0');
  assert.deepEqual(await c.mouse({ id: 'MouseSpeed', action: 'apply' }), { unchanged: true });
  await c.revert(b.id);
  assert.equal((await c.regGet(target)).value, '1');
  await assert.rejects(c.revert(b.id), /já foi revertida/);
  await assert.rejects(c.mouse({ id: 'MouseDataQueueSize', action: 'apply' }), /não disponível/);
});

test('inicialização: desativa com o formato do Windows e reverte para "sem valor"', async (t) => {
  const item = { id: 'HKCU|Run|App com espaço', hive: 'HKCU', sub: 'Run', value: 'App com espaço', name: 'App', enabled: true };
  const { db, base, c } = setup(t, { listStartup: async () => [item] });
  const target = { hive: 'HKCU', sub: `${base}\\Approved\\Run`, name: item.value };
  await c.startup({ id: item.id, enabled: false });
  const v = await c.regGet(target);
  assert.equal(v.type, 'Binary');
  assert.match(v.value, /^03 00 00 00( [0-9A-F]{2}){8}$/);
  await c.revert(db.backups()[0].id);
  assert.equal((await c.regGet(target)).exists, false);
  await assert.rejects(c.startup({ id: 'outro', enabled: false }), /não está mais/);
  assert.equal(STATE_ON.split(' ').length, 12);
  assert.equal(stateOff(0).split(' ').length, 12);
});

test('autorização negada não deixa registro de alteração; falha no meio mantém o valor anterior', async (t) => {
  const tasks = async () => [{ path: '\\X\\', name: 'T', state: 'Ready' }];
  const a = setup(t, { elevated: denied, listTasks: tasks });
  await assert.rejects(a.c.task({ path: '\\X\\', name: 'T', enabled: false }), /negada/);
  assert.equal(a.db.backups().length, 0);
  const b = setup(t, { elevated: async () => { throw new Error('falhou'); }, listTasks: tasks });
  await assert.rejects(b.c.task({ path: '\\X\\', name: 'T', enabled: false }), /continua guardado/);
  assert.equal(b.db.backups().length, 1);
});

test('serviços: essenciais bloqueados, dependentes respeitados e estado anterior guardado', async (t) => {
  const calls = [];
  const { db, c } = setup(t, { elevated: async (_s, a) => { calls.push(a); } });
  for (const n of ['RpcSs', 'WinDefend', 'Dhcp', 'CDPUserSvc_1a2b3']) assert.ok(isEssential(n), n);
  await assert.rejects(c.service({ name: 'RpcSs', state: 'Stopped', mode: null }), /essencial/);
  const s = await c.serviceInfo('Spooler');
  assert.ok(s.mode && !s.essential);
  const mode = s.mode === 'demand' ? 'auto' : 'demand';
  await c.service({ name: 'Spooler', state: null, mode });
  assert.deepEqual(calls[0], { name: 'Spooler', mode, state: null });
  await c.revert(db.backups()[0].id);
  assert.deepEqual(calls[1], { name: 'Spooler', mode: s.mode, state: null });
});

test('limpeza: itens recentes, em uso ou ilegíveis ficam de fora', () => {
  const now = 10 * 86400000;
  const e = (p, x = {}) => ({ path: p, newest: 0, incomplete: false, ...x });
  const r = R.cleanable([e('C:\\t\\a'), e('C:\\t\\b', { newest: now - 1000 }), e('C:\\t\\c', { incomplete: true }), e('C:\\t\\d')], ['c:\\T\\d\\x.exe'], now);
  assert.deepEqual(r.ok.map((x) => x.path), ['C:\\t\\a']);
  assert.equal(r.skipped, 3);
});

test('limpeza: só remove o item marcado e só o que a análise listou', async (t) => {
  const { dir, db, c } = setup(t);
  const temp = path.join(dir, 'temp');
  const bin = path.join(dir, 'lixeira');
  const outside = path.join(dir, 'fora');
  for (const d of [temp, bin, outside, path.join(temp, 'velha')]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(outside, 'importante.txt'), 'x');
  fs.writeFileSync(path.join(temp, 'velha', 'a.txt'), 'abc');
  fs.writeFileSync(path.join(temp, 'outro.txt'), 'abc');
  fs.writeFileSync(path.join(temp, 'novo.txt'), 'abc');
  fs.symlinkSync(outside, path.join(temp, 'juncao'), 'junction');
  await runPs(`$d=(Get-Date).AddDays(-5); foreach($p in $A.p){ $i=Get-Item -LiteralPath $p; $i.CreationTime=$d; $i.LastWriteTime=$d }; Out-Data 1`, { args: { p: [path.join(temp, 'velha', 'a.txt'), path.join(temp, 'outro.txt'), path.join(temp, 'velha')] } });
  const removal = R.createRemoval({ db, changes: c, elevated: denied, trash: async (p) => fs.renameSync(p, path.join(bin, path.basename(p))), scanFolders, tempGroups: [{ id: 'user', name: 'Temp', root: temp }], listApps: async () => [] });
  const ctx = { signal: new AbortController().signal, report() {} };
  const plan = await removal.cleanPlan(['user'], ctx);
  assert.deepEqual(plan.items.map((x) => path.basename(x.path)).sort(), ['outro.txt', 'velha']);
  const r = await removal.clean([plan.items.find((x) => x.path.endsWith('velha')).id], ctx);
  assert.equal(r.removed, 1);
  assert.ok(fs.existsSync(path.join(temp, 'outro.txt')) && fs.existsSync(path.join(temp, 'novo.txt')) && fs.existsSync(path.join(outside, 'importante.txt')));
  await assert.rejects(removal.clean([0], ctx), /Nenhum item/);
});

test('exclusão com administrador recusa caminhos fora das pastas temporárias do Windows', async (t) => {
  const { dir } = setup(t);
  const keep = path.join(dir, 'fica.txt');
  fs.writeFileSync(keep, 'x');
  await elevated(R.DELETE, { paths: [keep, `${process.env.SystemRoot}\\Temp\\..\\..\\${keep.slice(3)}`, `${process.env.SystemRoot}\\Temp\\`] });
  assert.ok(fs.existsSync(keep));
  const r = await elevated(R.LIST, { roots: [dir] });
  assert.equal((r.entries ?? []).length, 0);
});

test('áreas protegidas, pastas de outros programas e comandos de desinstalação', () => {
  const w = process.env.SystemRoot;
  for (const p of ['C:\\', w, `${w}\\System32`, process.env.ProgramFiles, `${process.env.ProgramFiles}\\Common Files\\X`, `${process.env.APPDATA}\\Microsoft\\Y`, process.env.LOCALAPPDATA, os.homedir(), `${os.homedir()}\\Documents`, '\\\\servidor\\pasta', 'relativo']) assert.ok(R.isProtected(p), p);
  assert.ok(!R.isProtected(`${process.env.ProgramFiles}\\Programa Qualquer`));
  assert.ok(R.usedByOthers('C:\\Jogos', [{ location: 'C:\\Jogos\\Outro' }]));
  assert.ok(!R.usedByOthers('C:\\Jogos\\A', [{ location: 'C:\\Jogos\\AB' }]));
  assert.equal(R.nameKey('Programa X 1.2.3 (64-bit)'), 'programax');
  const all = () => true;
  assert.deepEqual(R.parseUninstall('"C:\\A b\\un.exe" /S', all), { exe: 'C:\\A b\\un.exe', args: '/S' });
  assert.deepEqual(R.parseUninstall('C:\\A b\\un.exe /S', all), { exe: 'C:\\A b\\un.exe', args: '/S' });
  assert.match(R.parseUninstall('MsiExec.exe /I{12345678-1234-1234-1234-123456789012}').args, /^\/x \{1234/);
  assert.equal(R.parseUninstall('C:\\nao\\existe.exe', () => false), null);
});

test('desinstalador: executa, busca resíduos, remove só o marcado e restaura o Registro', async (t) => {
  const { tag, dir, db, base, c } = setup(t);
  const name = `${tag} Editor`;
  const roots = [[path.join(dir, 'Dados'), 'Dados do seu usuário']];
  const inst = path.join(dir, 'Programas', `${tag}Editor`);
  const data = path.join(dir, 'Dados', name);
  const shared = path.join(dir, 'Dados', 'Compartilhada');
  const bin = path.join(dir, 'lixeira');
  for (const d of [inst, data, shared, bin]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(data, 'config.ini'), 'a=1');
  const unKey = `HKEY_CURRENT_USER\\${base}\\Uninstall`;
  fs.writeFileSync(path.join(inst, 'un.cmd'), `@reg delete "${unKey}" /f >nul\r\n`);
  await c.regWrite({ hive: 'HKCU', sub: `${base}\\Uninstall`, name: 'UninstallString' }, str(`"${path.join(inst, 'un.cmd')}"`));
  // Chave de configuração do programa, em HKCU\Software com o nome dele.
  const soft = `Software\\${tag}Editor`;
  const cfg = { hive: 'HKCU', sub: soft, name: 'Tema' };
  await c.regWrite(cfg, str('azul'));
  t.after(() => runPs('if($A.k -match "^Software\\\\TcTeste[0-9a-f]{10}Editor$"){ [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($A.k,$false) }; Out-Data 1', { args: { k: soft } }));
  const app = { key: unKey, name, publisher: 'Fabricante Teste', version: '1', location: inst };
  let apps = [app];
  const removal = R.createRemoval({ db, changes: c, elevated: denied, trash: async (p) => fs.renameSync(p, path.join(bin, path.basename(p))), scanFolders, tempGroups: [], listApps: async () => apps, roots });
  const r = await removal.uninstall(unKey, {});
  assert.equal(r.installed, false);
  apps = [];
  const found = await removal.leftovers();
  const kinds = found.items.map((x) => x.path);
  assert.ok(kinds.includes(inst) && kinds.includes(data) && kinds.includes(`HKCU\\${soft}`), JSON.stringify(kinds));
  assert.ok(!kinds.includes(shared));
  const pick = found.items.filter((x) => x.path === data || x.path === `HKCU\\${soft}`).map((x) => x.id);
  const done = await removal.removeLeftovers(pick);
  assert.ok(done.results.every((x) => x.ok), JSON.stringify(done));
  assert.ok(fs.existsSync(inst) && !fs.existsSync(data) && fs.existsSync(path.join(bin, name, 'config.ini')));
  assert.equal((await c.regGet(cfg)).exists, false);
  // Backup adulterado é recusado; o original restaura.
  const bk = db.backups().find((b) => b.kind === 'regkey');
  const good = fs.readFileSync(bk.file_path);
  fs.writeFileSync(bk.file_path, Buffer.concat([good, Buffer.from('\r\n', 'utf16le')]));
  await assert.rejects(c.revert(bk.id), /foi modificado/);
  const evil = Buffer.concat([good, Buffer.from(`\r\n[HKEY_CURRENT_USER\\${base}\\Invasor]\r\n`, 'utf16le')]);
  fs.writeFileSync(bk.file_path, evil);
  const id = db.addBackup('regkey', 'x', { ...bk.payload, hash: null }, bk.file_path);
  await assert.rejects(c.revert(id), /chaves inesperadas/);
  assert.equal((await c.regGet(cfg)).exists, false);
  fs.writeFileSync(bk.file_path, good);
  await c.revert(bk.id);
  assert.equal((await c.regGet(cfg)).value, 'azul');
  assert.equal(db.uninstalls()[0].status, 'resíduos removidos');
});

test('programa ainda instalado ou com nome repetido não libera busca por nome', async (t) => {
  const { dir } = setup(t);
  const data = path.join(dir, 'Dados');
  fs.mkdirSync(path.join(data, 'Zyxwv Editor'), { recursive: true });
  const f = (others) => R.findLeftovers({ app: { name: 'Zyxwv Editor' }, dir: null }, others, [[data, 'Dados']]);
  const [free, dup] = await Promise.all([f([]), f([{ name: 'Zyxwv Editor 2.0' }])]);
  assert.equal(free.items.length, 1);
  assert.equal(dup.items.length, 0);
  assert.equal(dup.nameOk, false);
});

test('reversão em HKLM só alcança locais que o aplicativo altera', () => {
  for (const sub of ['Software\\Editor', 'Software\\WOW6432Node\\Editor', 'Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32']) checkTarget({ hive: 'HKLM', sub });
  for (const sub of ['SYSTEM\\CurrentControlSet\\Services\\X', 'Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon', 'Software\\WOW6432Node\\Microsoft\\X', 'Software\\Policies\\X', 'Software\\WOW6432Node', 'Software', undefined]) assert.throws(() => checkTarget({ hive: 'HKLM', sub }), /não permitido/, String(sub));
  assert.throws(() => checkTarget({ hive: 'HKCR', sub: 'x' }));
});

test('rede é salva antes das redefinições e o resultado não esconde falhas', async (t) => {
  const { dir, db } = setup(t);
  const order = [];
  const file = await repair.saveNetwork({ db, backupDir: path.join(dir, 'b'), getConfig: async () => [{ name: 'Ethernet', model: 'X', v4: ['10.0.0.2'], gateway: ['10.0.0.1'], dns: ['1.1.1.1'], dhcp: false }] });
  assert.match(fs.readFileSync(file, 'utf8'), /10\.0\.0\.2/);
  assert.equal(describe(db.backups()[0]).revertible, false);
  const r = await repair.execute('winsock', { report() {}, saveNet: async () => { order.push('salvar'); return 'f'; }, elevated: async () => { order.push('executar'); return { code: 1, output: 'x' }; } });
  assert.deepEqual(order, ['salvar', 'executar']);
  assert.equal(r.ok, false);
  assert.match(r.text, /código 1/);
});
});
