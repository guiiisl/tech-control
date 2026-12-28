'use strict';
const { app, BrowserWindow, Menu, protocol, session, net, dialog, ipcMain } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openDatabase } = require('./db');
const { createSettings } = require('./settings');
const { Tasks } = require('./tasks');
const { Monitor } = require('./modules/monitor');
const { registerIpc } = require('./ipc');

const ORIGIN = 'app://tech-control/';
const RENDERER = path.join(__dirname, '..', 'renderer');
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

let win = null;
let allowClose = false;
let services = null;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox('TECH CONTROL', `Não foi possível iniciar: ${e.message}`); app.exit(1); });
}

async function serve(request) {
  const url = new URL(request.url);
  const file = path.normalize(path.join(RENDERER, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
  if (url.host !== 'tech-control' || !file.startsWith(RENDERER + path.sep)) return new Response('Não encontrado', { status: 404 });
  const res = await net.fetch(pathToFileURL(file).href);
  const headers = new Headers(res.headers);
  headers.set('Content-Security-Policy', CSP);
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(res.body, { status: res.status, headers });
}

function start() {
  Menu.setApplicationMenu(null);
  protocol.handle('app', serve);
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  const db = openDatabase(path.join(app.getPath('userData'), 'tech-control.db'));
  const settings = createSettings(db);
  const tasks = new Tasks(db);
  const monitor = new Monitor({ db, settings });
  services = { db, settings, tasks, monitor };
  const send = (channel, data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, data); };
  monitor.on('sample', (s) => send('monitor:sample', s));
  tasks.on('change', (l) => send('tasks:change', l));
  registerIpc({ ...services, getWindow: () => win, origin: ORIGIN, quit: forceQuit, elevDir: path.join(app.getPath('userData'), 'elevacao'), backupDir: path.join(app.getPath('userData'), 'backups') });
  db.log('info', 'aplicativo', `Iniciado, versão ${app.getVersion()}`);
  createWindow();
  monitor.start();
}

function forceQuit() {
  allowClose = true;
  services?.tasks.cancelAll();
  app.quit();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 900, minHeight: 600, show: false, title: 'TECH CONTROL', backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, '..', 'preload', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', (_e, d) => services.db.log('erro', 'interface', `Processo encerrado: ${d.reason}`));
  win.on('close', onClose);
  // Desligamento ou logoff do Windows nunca é bloqueado.
  win.on('query-session-end', () => { allowClose = true; });
  win.on('session-end', () => { allowClose = true; });
  win.on('closed', () => { win = null; });
  win.loadURL(ORIGIN);
}

function onClose(e) {
  if (allowClose) return;
  const running = services.tasks.list();
  // Alterações em andamento sempre avisam, mesmo com as confirmações desativadas.
  const interrupting = running.some((t) => t.critical) || (running.length > 0 && services.settings.get('confirm.interrupt'));
  if (!services.settings.get('confirm.exit') && !interrupting) { allowClose = true; services.tasks.cancelAll(); return; }
  e.preventDefault();
  // Se a interface não responder, o próprio Windows mostra a pergunta: o fechamento nunca fica preso.
  const fallback = setTimeout(() => {
    const r = dialog.showMessageBoxSync(win, { type: 'question', message: 'Sair do TECH CONTROL?', buttons: ['Continuar usando', 'Sair do programa'], defaultId: 0, cancelId: 0, noLink: true });
    if (r === 1) { allowClose = true; win.destroy(); app.quit(); }
  }, 2500);
  ipcMain.removeHandler('app:closeAck');
  ipcMain.handle('app:closeAck', () => clearTimeout(fallback));
  win.webContents.send('app:closeRequested', { running });
}

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  if (!services) return;
  services.monitor.stop();
  services.db.close();
  services = null;
});
