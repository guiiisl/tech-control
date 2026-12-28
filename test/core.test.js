'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../src/main/db');
const { createSettings, whatsappUrl, SHORTCUT, DEFAULT_SHORTCUTS } = require('../src/main/settings');
const { scan } = require('../src/main/scan-worker');
const f = require('../src/main/modules/findings');
const d = require('../src/main/modules/drivers');
const n = require('../src/main/modules/network');
const { parseSmi } = require('../src/main/modules/monitor');
const { normalize } = require('../src/main/modules/uninstaller');
const { interpretIntegrity } = require('../src/main/modules/diagnostics');
const { allowedUrl } = require('../src/main/modules/links');
const { Tasks } = require('../src/main/tasks');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('preferências persistem entre sessões e valores inválidos são recusados', (t) => {
  const file = path.join(tmp(t), 'a.db');
  let db = openDatabase(file);
  let s = createSettings(db);
  assert.equal(s.get('confirm.exit'), true);
  s.set('theme', 'petroleo');
  s.set('confirm.exit', false);
  assert.throws(() => s.set('theme', 'inexistente'));
  assert.throws(() => s.set('__proto__', {}));
  assert.throws(() => s.set('shortcuts', { overview: 'Ctrl+C' }));
  assert.throws(() => s.set('shortcuts', { overview: 'Ctrl+J', help: 'Ctrl+J' }));
  db.close();
  db = openDatabase(file);
  s = createSettings(db);
  assert.equal(s.get('theme'), 'petroleo');
  assert.equal(s.get('confirm.exit'), false);
  s.reset(['theme']);
  assert.equal(s.get('theme'), 'claro');
  db.close();
});

test('todos os atalhos padrão têm formato aceito', () => {
  for (const c of Object.values(DEFAULT_SHORTCUTS)) if (c) assert.match(c, SHORTCUT);
  assert.doesNotMatch('A', SHORTCUT);
  assert.doesNotMatch('Shift+A', SHORTCUT);
});

test('WhatsApp usa o número completo com código do país', () => {
  assert.equal(whatsappUrl('(85) 99434-4834', 'Olá!'), 'https://wa.me/5585994344834?text=Ol%C3%A1!');
  assert.equal(whatsappUrl('+55 85 99434-4834', 'a'), 'https://wa.me/5585994344834?text=a');
});

test('análise soma pastas, ordena arquivos e não segue junções', (t) => {
  const root = tmp(t);
  fs.mkdirSync(path.join(root, 'a', 'b', 'c', 'd', 'e'), { recursive: true });
  fs.writeFileSync(path.join(root, 'a', 'b', 'c', 'd', 'e', 'grande.bin'), Buffer.alloc(5000));
  fs.writeFileSync(path.join(root, 'pequeno.bin'), Buffer.alloc(10));
  fs.symlinkSync(root, path.join(root, 'laco'), 'junction');
  const r = scan({ root });
  assert.equal(r.files, 2);
  assert.equal(r.bytes, 5010);
  assert.ok(r.top[0].path.endsWith('grande.bin'));
  assert.equal(r.folders.find((x) => x.path === path.join(root, 'a')).size, 5000);
});

test('achados: espaço, dispositivos e eventos', () => {
  const v = f.volumeFindings([{ letter: 'C', size: 1000, free: 30 }, { letter: 'D', size: 1000, free: 500 }]);
  assert.equal(v.length, 1);
  assert.equal(v[0].severity, 'critical');
  assert.equal(f.deviceFindings([{ name: 'x', error: 22 }])[0].severity, 'info');
  assert.equal(f.explainEvent('Microsoft-Windows-Kernel-Power', 41).hardware, true);
  assert.equal(f.explainEvent('Desconhecido', 5).known, false);
  const [bad] = f.eventFindings([{ provider: 'disk', id: 7, disk: 1, count: 3 }]);
  assert.equal(bad.severity, 'critical');
  assert.match(bad.title, /Disco 1/);
});

test('drivers: IDs, versões e recomendação por fabricante', () => {
  assert.equal(d.shortId('PCI\\VEN_10DE&DEV_1F06&SUBSYS_13A310DE&REV_A1'), 'PCI\\VEN_10DE&DEV_1F06');
  assert.equal(d.shortId('HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897&SUBSYS_1'), 'HDAUDIO\\VEN_10EC&DEV_0897');
  assert.equal(d.nvidiaVersion('32.0.16.2147'), '621.47');
  assert.equal(d.boardVendor('Micro-Star International Co., Ltd.'), 'msi');
  const ctx = { os: { name: 'Windows 11', arch: '64 bits' }, board: { model: 'B450M' }, cpu: 'x', boardVendor: 'msi' };
  const r = d.recommend({ id: 'HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897', hw: ['HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897'], cls: 'MEDIA', name: 'Realtek', version: '1' }, ctx);
  assert.deepEqual(r.links.map((l) => new URL(l.url).hostname), ['www.msi.com', 'www.realtek.com', 'www.catalog.update.microsoft.com']);
  for (const l of r.links) assert.ok(allowedUrl(l.url), l.url);
});

test('rede: validação de destino, perda e interpretação', () => {
  for (const ok of ['1.1.1.1', 'example.com', '2606:4700::1111']) assert.match(ok, n.HOST);
  for (const bad of ['', '-n', 'a b', 'a;calc', '$(x)', "a'b"]) assert.doesNotMatch(bad, n.HOST);
  const s = n.pingStats([{ ok: true, ms: 10 }, { ok: false, ms: null }, { ok: true, ms: 20 }, { ok: true, ms: 10 }]);
  assert.equal(s.loss, 25);
  assert.equal(s.jitter, 10);
  assert.equal(n.interpretTest({ adapters: 1, gateway: '192.168.0.1', gw: { ok: 0 }, inet: { ok: 3, sent: 3, ms: 5 }, dns: { ok: true, ms: 1 }, web: true }).ok, true);
  assert.equal(n.interpretTest({ adapters: 0, gateway: null, inet: { ok: 0 }, dns: null, web: null }).steps[0].ok, false);
});

test('sensor sem leitura vira nulo', () => {
  assert.equal(parseSmi('GPU X, [N/A], 45, 1, 2').usage, null);
  assert.equal(parseSmi('GPU X, 20, 45, 1, 2').temp, 45);
});

test('programas: tamanho e data ausentes não são inventados', () => {
  const [a] = normalize([{ name: 'X', version: '1', publisher: '', sizeKb: null, date: '20261399' }]);
  assert.equal(a.size, null);
  assert.equal(a.date, null);
});

test('integridade: resultado inconclusivo não é tratado como íntegro', () => {
  assert.equal(interpretIntegrity('sfc', { code: 0, tail: [] }).severity, 'ok');
  assert.equal(interpretIntegrity('sfc', { code: 5, tail: [] }).severity, 'warning');
  assert.equal(interpretIntegrity('sfc', { code: 0, tail: ['[SR] Cannot repair member file x'] }).severity, 'warning');
  assert.equal(interpretIntegrity('dism', { state: 'Repairable' }).severity, 'warning');
});

test('links externos: somente https e domínios oficiais', () => {
  for (const bad of ['http://www.nvidia.com/', 'https://nvidia.com.evil.com/', 'https://x@www.nvidia.com/', 'file:///c:/', 'javascript:1', 'https://evilnvidia.com', 'https://github.com/outro', 'https://github.com/guiiisl/x']) assert.equal(allowedUrl(bad), null, bad);
  assert.ok(allowedUrl('https://www.nvidia.com/Download/index.aspx'));
  assert.ok(allowedUrl('https://github.com/guiiisl'));
});

test('tarefas: cancelamento, exclusividade e histórico', async (t) => {
  const db = openDatabase(path.join(tmp(t), 'b.db'));
  const tasks = new Tasks(db);
  const wait = ({ signal }) => new Promise((_r, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))));
  const p = tasks.run({ name: 'T', module: 'M' }, wait);
  await assert.rejects(tasks.run({ name: 'T', module: 'M' }, wait), /andamento/);
  tasks.cancel(tasks.list()[0].id);
  await assert.rejects(p, { name: 'AbortError' });
  assert.equal(db.operations()[0].status, 'cancelada');
  assert.equal(tasks.list().length, 0);
  db.close();
});
