'use strict';
// Único ponto de entrada da interface. Cada canal valida a origem e os argumentos.
const { app, ipcMain, shell, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { whatsappUrl, DEFAULT_SHORTCUTS, RESERVED } = require('./settings');
const diagnostics = require('./modules/diagnostics');
const optimization = require('./modules/optimization');
const storage = require('./modules/storage');
const network = require('./modules/network');
const advanced = require('./modules/advanced');
const { getHardware } = require('./modules/hardware');
const { getDrivers } = require('./modules/drivers');
const { getGaming } = require('./modules/gaming');
const { listApps } = require('./modules/uninstaller');
const { TOOLS, allowedUrl } = require('./modules/links');
const { runElevated } = require('./ps');
const { createChanges, describe } = require('./modules/changes');
const { createRemoval } = require('./modules/removal');
const repair = require('./modules/repair');

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const none = (v) => v === undefined;
const id = (v) => Number.isSafeInteger(v) && v > 0;
const key = (map) => (v) => typeof v === 'string' && Object.hasOwn(map, v);
const bool = (v) => typeof v === 'boolean';
const localPath = (v) => typeof v === 'string' && v.length < 1000 && /^[A-Za-z]:\\/.test(v) && !v.includes('\0');
const text = (v) => typeof v === 'string' && v.length > 0 && v.length < 600 && !v.includes('\0');
const ids = (v) => Array.isArray(v) && v.length > 0 && v.length <= 100000 && v.every((x) => Number.isSafeInteger(x) && x >= 0);

function registerIpc({ db, settings, tasks, monitor, getWindow, origin, quit, elevDir, backupDir }) {
  const scanned = new Set();
  const elevated = (script, args, opts) => runElevated(script, elevDir, { ...opts, args });
  const changes = createChanges({ db, backupDir, elevated, listStartup: optimization.getStartup, listPower: () => advanced.getAdvanced('power'), listTasks: () => advanced.getAdvanced('scheduled') });
  const removal = createRemoval({ db, changes, elevated, trash: (p) => shell.trashItem(p), scanFolders: storage.scanFolders, tempGroups: optimization.TEMP_GROUPS, listApps });
  // Toda alteração passa por aqui: uma por vez, registrada no histórico e com aviso ao fechar o aplicativo.
  const modify = (name, module, fn, detail) => tasks.run({ name, module, cancellable: false, exclusive: 'admin', critical: true, detail }, fn);
  const handle = (channel, valid, fn) => ipcMain.handle(channel, async (event, arg) => {
    const from = event.senderFrame;
    if (!from || from !== event.sender.mainFrame || !from.url.startsWith(origin)) return { ok: false, error: 'Origem não permitida.' };
    if (!valid(arg)) return { ok: false, error: 'Parâmetro inválido.' };
    try { return { ok: true, data: await fn(arg) }; } catch (e) {
      if (e.name !== 'AbortError') db.log('erro', channel, e.message);
      return { ok: false, error: e.message, cancelled: e.name === 'AbortError' };
    }
  });

  handle('app:info', none, () => ({ version: app.getVersion(), electron: process.versions.electron, dataDir: app.getPath('userData') }));
  handle('app:openData', none, () => shell.openPath(app.getPath('userData')));
  handle('app:quit', none, () => quit());

  handle('settings:all', none, () => ({ values: settings.all(), defaults: { shortcuts: DEFAULT_SHORTCUTS }, reserved: RESERVED }));
  handle('settings:set', (v) => isObj(v) && typeof v.key === 'string', ({ key: k, value }) => { settings.set(k, value); return settings.all(); });
  handle('settings:reset', (v) => Array.isArray(v) && v.length <= 40 && v.every((x) => typeof x === 'string'), (keys) => { settings.reset(keys); return settings.all(); });

  handle('overview:get', none, () => diagnostics.overview());
  handle('monitor:buffer', none, () => monitor.buffer);
  handle('monitor:processes', none, () => monitor.processes());
  handle('monitor:history', (v) => [1, 24, 168, 720].includes(v), (h) => monitor.history(h));
  handle('hardware:get', bool, getHardware);

  handle('diagnostics:run', none, () => tasks.run({ name: 'Diagnóstico completo', module: 'Diagnóstico', cancellable: false }, () => diagnostics.runDiagnostics(db)));
  handle('diagnostics:integrity', key(diagnostics.INTEGRITY), (kind) => tasks.run({ name: diagnostics.INTEGRITY[kind].name, module: 'Diagnóstico', cancellable: false, exclusive: 'admin' }, () => diagnostics.integrity(kind, elevDir)));
  handle('reports:list', none, () => db.reports());
  handle('reports:get', id, (n) => db.report(n));
  handle('reports:export', id, async (n) => {
    const r = db.report(n);
    if (!r) throw new Error('Relatório não encontrado.');
    const day = new Date(r.ts).toISOString().slice(0, 10);
    const res = await dialog.showSaveDialog(getWindow(), { defaultPath: path.join(app.getPath('documents'), `diagnostico-${day}.txt`), filters: [{ name: 'Texto', extensions: ['txt'] }] });
    if (res.canceled) return null;
    fs.writeFileSync(res.filePath, `\ufeff${diagnostics.reportToText({ ...r.data, at: r.ts })}`, 'utf8');
    db.addOperation('Diagnóstico', 'Exportar relatório', 'concluída', { file: res.filePath });
    return res.filePath;
  });

  handle('optimization:temp', none, () => tasks.run({ name: 'Análise de arquivos temporários', module: 'Otimização' }, optimization.analyzeTemp));
  handle('optimization:startup', none, optimization.getStartup);
  handle('optimization:suggestions', none, async () => {
    const [o, startup] = await Promise.all([diagnostics.overview(), optimization.getStartup()]);
    const s = monitor.buffer.at(-1);
    return optimization.suggestions({ volumes: o.volumes, startup, uptime: s?.uptime ?? 0, memPercent: s?.ram ?? 0 });
  });

  handle('storage:disks', none, async () => {
    const [disks, events] = await Promise.all([storage.getDisks(), diagnostics.diskEvents().catch(() => ({}))]);
    return disks.map((d) => ({ ...d, events: events[d.number] ?? [] }));
  });
  handle('storage:smart', none, () => tasks.run({ name: 'Leitura SMART dos discos', module: 'Armazenamento', cancellable: false, exclusive: 'admin' }, () => storage.getSmart(elevDir)));
  handle('storage:pick', none, async () => {
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('storage:scan', localPath, async (root) => {
    if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error('A pasta não existe ou não está acessível.');
    const [r] = await tasks.run({ name: `Análise de arquivos em ${root}`, module: 'Armazenamento', exclusive: 'scan' }, (ctx) => storage.scanFolders([{ root: path.resolve(root) }], ctx));
    scanned.clear();
    for (const x of [...r.top, ...r.folders]) scanned.add(x.path);
    return r;
  });
  // Só mostra no Explorador itens que a própria análise encontrou.
  handle('storage:reveal', (v) => localPath(v) && scanned.has(v), (p) => shell.showItemInFolder(p));

  handle('network:config', none, network.getConfig);
  handle('network:test', none, () => tasks.run({ name: 'Teste de conectividade', module: 'Rede' }, network.testConnection));
  handle('network:ping', (v) => isObj(v) && typeof v.host === 'string' && network.HOST.test(v.host) && [4, 10, 25, 50, 100].includes(v.count),
    (v) => tasks.run({ name: `Ping para ${v.host}`, module: 'Rede', exclusive: 'ping' }, (ctx) => network.ping(v, ctx)));

  handle('changes:list', none, () => db.backups().map(describe));
  handle('changes:revert', id, (n) => modify('Reverter alteração', 'Alterações', () => changes.revert(n), { backup: n }));
  handle('gaming:set', (v) => isObj(v) && text(v.id) && ['apply', 'default'].includes(v.action), (v) => modify(`Ajuste de mouse: ${v.id}`, 'Otimização para jogos', () => changes.mouse(v), v));
  handle('optimization:startupSet', (v) => isObj(v) && text(v.id) && bool(v.enabled), (v) => modify(v.enabled ? 'Ativar programa na inicialização' : 'Desativar programa na inicialização', 'Otimização', () => changes.startup(v), v));
  handle('optimization:cleanPlan', (v) => Array.isArray(v) && v.length > 0 && v.every((g) => optimization.TEMP_GROUPS.some((x) => x.id === g)), (v) => tasks.run({ name: 'Listar temporários para limpeza', module: 'Otimização', exclusive: 'admin' }, (ctx) => removal.cleanPlan(v, ctx)));
  handle('optimization:clean', ids, (v) => modify('Limpeza de temporários', 'Otimização', (ctx) => removal.clean(v, ctx), { itens: v.length }));
  handle('advanced:power', text, (v) => modify('Trocar plano de energia', 'Avançado', () => changes.power({ id: v }), { plano: v }));
  handle('advanced:task', (v) => isObj(v) && text(v.path) && text(v.name) && bool(v.enabled), (v) => modify(`${v.enabled ? 'Ativar' : 'Desativar'} tarefa: ${v.name}`, 'Avançado', () => changes.task(v), v));
  handle('advanced:serviceInfo', text, (v) => changes.serviceInfo(v));
  handle('advanced:service', (v) => isObj(v) && text(v.name) && [null, 'Running', 'Stopped'].includes(v.state) && [null, 'auto', 'delayed-auto', 'demand', 'disabled'].includes(v.mode), (v) => modify(`Alterar serviço: ${v.name}`, 'Avançado', () => changes.service(v), v));
  handle('advanced:run', key(repair.COMMANDS), (v) => {
    const o = advanced.OPERATIONS.find((x) => x.id === v);
    return modify(o.name, 'Avançado', async (ctx) => {
      const r = await repair.execute(v, { elevated, report: ctx.report, saveNet: () => repair.saveNetwork({ db, backupDir, getConfig: network.getConfig }) });
      db.log(r.ok ? 'info' : 'aviso', o.command, r.text);
      return r;
    }, { comando: o.command });
  });
  handle('uninstaller:run', text, (v) => tasks.run({ name: 'Desinstalação em andamento', module: 'Desinstalador', exclusive: 'admin', critical: true, detail: { chave: v }, cancelNote: 'O desinstalador do programa continua aberto; o TECH CONTROL só deixa de esperar por ele.' }, (ctx) => removal.uninstall(v, ctx)));
  handle('uninstaller:check', none, () => removal.check());
  handle('uninstaller:leftovers', none, () => tasks.run({ name: 'Busca de resíduos', module: 'Desinstalador', cancellable: false }, () => removal.leftovers()));
  handle('uninstaller:remove', ids, (v) => modify('Remoção de resíduos', 'Desinstalador', () => removal.removeLeftovers(v), { itens: v.length }));
  handle('uninstaller:history', none, () => db.uninstalls());

  handle('drivers:get', none, getDrivers);
  handle('gaming:get', none, getGaming);
  handle('uninstaller:list', none, listApps);
  handle('advanced:get', (v) => advanced.KINDS.includes(v), advanced.getAdvanced);
  handle('advanced:operations', none, () => advanced.OPERATIONS);

  handle('tools:open', key(TOOLS), async (t) => {
    const tool = TOOLS[t];
    if (tool.uri) await shell.openExternal(tool.uri);
    else { const err = await shell.openPath(tool.file); if (err) throw new Error(`Não foi possível abrir ${tool.name}: ${err}`); }
    db.addOperation('Atalhos do Windows', `Abrir ${tool.name}`, 'concluída');
  });
  handle('links:open', (v) => typeof v === 'string' && !!allowedUrl(v), (v) => shell.openExternal(allowedUrl(v)));
  handle('links:whatsapp', none, () => shell.openExternal(whatsappUrl(settings.get('support.number'), settings.get('support.message'))));

  handle('tasks:list', none, () => tasks.list());
  handle('tasks:cancel', id, (n) => tasks.cancel(n));
  handle('history:operations', none, () => db.operations());
  handle('history:logs', none, () => db.logs());
}

module.exports = { registerIpc };
