'use strict';
// Tudo o que o aplicativo pode abrir fora dele: ferramentas nativas e sites permitidos.
const path = require('node:path');
const sys = (f) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', f);

const TOOLS = {
  taskmgr: { name: 'Gerenciador de Tarefas', file: sys('Taskmgr.exe') },
  cleanmgr: { name: 'Limpeza de Disco', file: sys('cleanmgr.exe') },
  storageSense: { name: 'Armazenamento do Windows', uri: 'ms-settings:storagesense' },
  startupApps: { name: 'Aplicativos de inicialização', uri: 'ms-settings:startupapps' },
  defrag: { name: 'Otimizar unidades', file: sys('dfrgui.exe') },
  update: { name: 'Windows Update', uri: 'ms-settings:windowsupdate' },
  resmon: { name: 'Monitor de Recursos', file: sys('resmon.exe') },
  mouse: { name: 'Configurações do mouse', uri: 'ms-settings:mousetouchpad' },
  mousePointer: { name: 'Propriedades de Mouse', file: sys('main.cpl') },
  network: { name: 'Configurações de rede', uri: 'ms-settings:network' },
  apps: { name: 'Aplicativos instalados', uri: 'ms-settings:appsfeatures' },
  activation: { name: 'Ativação do Windows', uri: 'ms-settings:activation' },
  devmgmt: { name: 'Gerenciador de Dispositivos', file: sys('devmgmt.msc') },
  diskmgmt: { name: 'Gerenciamento de Disco', file: sys('diskmgmt.msc') },
  services: { name: 'Serviços', file: sys('services.msc') },
  taskschd: { name: 'Agendador de Tarefas', file: sys('taskschd.msc') },
  msconfig: { name: 'Configuração do Sistema', file: sys('msconfig.exe') },
  power: { name: 'Opções de Energia', file: sys('powercfg.cpl') },
  memory: { name: 'Diagnóstico de Memória do Windows', file: sys('MdSched.exe') },
  graphics: { name: 'Configurações de gráficos', uri: 'ms-settings:display-advancedgraphics' },
  eventvwr: { name: 'Visualizador de Eventos', file: sys('eventvwr.msc') },
};

const HOSTS = ['nvidia.com', 'amd.com', 'intel.com', 'realtek.com', 'catalog.update.microsoft.com', 'support.microsoft.com', 'asus.com', 'msi.com', 'gigabyte.com', 'asrock.com'];

// Perfis do autor: só o endereço exato é aceito.
const AUTHOR_LINKS = ['https://github.com/guiiisl'];

function allowedUrl(value) {
  let u;
  try { u = new URL(value); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  if (AUTHOR_LINKS.includes(u.href)) return u.href;
  return HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`)) ? u.href : null;
}

module.exports = { TOOLS, allowedUrl };
