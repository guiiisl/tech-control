'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Lista fechada: a interface só alcança estes canais.
const call = (channel) => (arg) => ipcRenderer.invoke(channel, arg);
const on = (channel) => (fn) => {
  const listener = (_e, data) => fn(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('tc', {
  app: { info: call('app:info'), openData: call('app:openData'), quit: call('app:quit'), closeAck: call('app:closeAck'), onCloseRequested: on('app:closeRequested') },
  settings: { all: call('settings:all'), set: call('settings:set'), reset: call('settings:reset') },
  overview: { get: call('overview:get') },
  monitor: { buffer: call('monitor:buffer'), processes: call('monitor:processes'), history: call('monitor:history'), onSample: on('monitor:sample') },
  hardware: { get: call('hardware:get') },
  diagnostics: { run: call('diagnostics:run'), integrity: call('diagnostics:integrity') },
  reports: { list: call('reports:list'), get: call('reports:get'), export: call('reports:export') },
  optimization: { temp: call('optimization:temp'), startup: call('optimization:startup'), startupSet: call('optimization:startupSet'), cleanPlan: call('optimization:cleanPlan'), clean: call('optimization:clean'), suggestions: call('optimization:suggestions') },
  storage: { disks: call('storage:disks'), smart: call('storage:smart'), pick: call('storage:pick'), scan: call('storage:scan'), reveal: call('storage:reveal') },
  network: { config: call('network:config'), test: call('network:test'), ping: call('network:ping') },
  drivers: { get: call('drivers:get') },
  gaming: { get: call('gaming:get'), set: call('gaming:set') },
  changes: { list: call('changes:list'), revert: call('changes:revert') },
  uninstaller: { list: call('uninstaller:list'), run: call('uninstaller:run'), check: call('uninstaller:check'), leftovers: call('uninstaller:leftovers'), remove: call('uninstaller:remove'), history: call('uninstaller:history') },
  advanced: { get: call('advanced:get'), operations: call('advanced:operations'), run: call('advanced:run'), power: call('advanced:power'), task: call('advanced:task'), serviceInfo: call('advanced:serviceInfo'), service: call('advanced:service') },
  tools: { open: call('tools:open') },
  links: { open: call('links:open'), whatsapp: call('links:whatsapp') },
  tasks: { list: call('tasks:list'), cancel: call('tasks:cancel'), onChange: on('tasks:change') },
  history: { operations: call('history:operations'), logs: call('history:logs') },
});
