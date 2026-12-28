import { h, icon, btn, confirm, dialog, toast, norm, act } from './ui.js';
import { init, prefs, live, subscribe } from './state.js';
import { MODULES, FEATURES } from './modules.js';
import { comboOf } from './keys.js';

const nav = document.getElementById('nav');
const main = document.getElementById('main');
const taskbar = document.getElementById('taskbar');
let current = null;
let page = null;

let navigation = 0;
async function go(id, opts = {}) {
  const turn = ++navigation;
  if (id === 'advanced' && current !== 'advanced') {
    const ok = await confirm({
      title: 'Entrar no módulo Avançado?',
      body: ['Esta área reúne ferramentas que mexem em configurações sensíveis do Windows. Uma escolha errada pode afetar rede, serviços ou a inicialização.', h('p.muted', null, 'Entrar não altera nada. Cada operação tem explicação e confirmação próprias.')],
      safe: 'Voltar', go: 'Entendi, entrar', danger: false,
    });
    if (!ok || turn !== navigation) return;
  }
  const mod = await import(`./pages/${id}.js`);
  if (turn !== navigation) return; // Outra página foi pedida enquanto esta carregava.
  page?.destroy?.();
  current = id;
  page = mod.mount({ go, ...opts });
  main.replaceChildren(h('div.page', null, page.el));
  main.scrollTop = 0;
  main.focus({ preventScroll: true });
  drawNav();
}

function refresh() { if (page?.refresh) { page.refresh(); toast('Atualizando informações.'); } }

async function requestExit() {
  const running = live.tasks;
  if (prefs['confirm.exit'] || running.some((t) => t.critical) || (running.length && prefs['confirm.interrupt'])) return exitDialog(running);
  return tc.app.quit();
}

let exiting = false;
async function exitDialog(running) {
  if (exiting) return;
  exiting = true;
  const body = running.length
    ? [`Há operação em andamento: ${running.map((t) => t.name).join(', ')}. Se sair agora, o resultado será perdido.${running.some((t) => t.critical) ? ' Uma alteração no Windows está em curso: o ideal é esperar o fim.' : ''}`]
    : ['Suas preferências já estão salvas. O monitoramento para até você abrir o aplicativo de novo.'];
  const yes = await confirm({ title: 'Sair do TECH CONTROL?', body, safe: 'Continuar usando', go: 'Sair do programa' });
  exiting = false;
  if (yes) tc.app.quit();
}

async function cancelTask(t) {
  if (prefs['confirm.cancel']) {
    const yes = await confirm({ title: 'Cancelar esta operação?', body: `${t.name}. ${t.cancelNote ?? 'O que já foi analisado será descartado.'}`, safe: 'Continuar operação', go: 'Cancelar operação' });
    if (!yes) return;
  }
  if (live.tasks.some((x) => x.id === t.id)) act(tc.tasks.cancel(t.id));
}

let searchOpen = false;
function openSearch() {
  if (searchOpen) return;
  searchOpen = true;
  const all = [...MODULES.map((m) => ({ name: m.name, where: 'Módulo', id: m.id, words: m.words })),
    ...FEATURES.map(([name, id, words, tab]) => ({ name, where: MODULES.find((m) => m.id === id).name, id, words, tab }))];
  let list = all;
  let sel = 0;
  const ul = h('ul', { role: 'listbox', id: 'results' });
  const pick = (r) => { d.close(); go(r.id, { tab: r.tab }); };
  const draw = () => {
    ul.replaceChildren(...(list.length ? list.map((r, i) => h('li', { role: 'option', id: `r${i}`, 'aria-selected': String(i === sel), onclick: () => pick(r) }, h('span', null, r.name), h('span.muted.small', null, r.where)))
      : [h('li.muted', null, 'Nada encontrado. Tente outra palavra, como "disco" ou "ping".')]));
    input.setAttribute('aria-activedescendant', `r${sel}`);
    ul.children[sel]?.scrollIntoView({ block: 'nearest' });
  };
  const input = h('input', { type: 'search', placeholder: 'Buscar módulo ou função', 'aria-label': 'Buscar módulo ou função', 'aria-controls': 'results',
    oninput: () => { const q = norm(input.value).split(/\s+/).filter(Boolean); list = all.filter((r) => q.every((w) => norm(`${r.name} ${r.words}`).includes(w)));
      const score = (r) => q.filter((w) => norm(r.name).includes(w)).length;
      list.sort((x, y) => score(y) - score(x)); sel = 0; draw(); },
    onkeydown: (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, Math.min(list.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); draw(); }
      if (e.key === 'Enter' && list[sel]) { e.preventDefault(); pick(list[sel]); }
    } });
  const d = dialog({ cls: 'search', body: [input, ul], onClose: () => { searchOpen = false; } });
  draw();
  input.focus();
}

function drawNav() {
  const item = (m) => h('button.nav-item', { type: 'button', class: m.risk ? 'risk' : '', 'aria-current': current === m.id ? 'page' : null, title: m.name, onclick: () => go(m.id) },
    icon(m.id), h('span', null, m.name), prefs.sidebarHints && prefs.shortcuts[m.id] ? h('kbd', null, prefs.shortcuts[m.id]) : null);
  const scroll = nav.querySelector('.list')?.scrollTop ?? 0;
  nav.replaceChildren(
    h('div.brand', null, icon('overview'), h('b', null, 'TECH CONTROL')),
    h('div.list', null, MODULES.filter((m) => !m.risk && !m.foot).map(item)),
    h('div.foot', null, MODULES.filter((m) => m.risk || m.foot).map(item),
      h('button.nav-item', { type: 'button', title: 'Busca rápida', onclick: openSearch }, icon('search'), h('span', null, 'Busca rápida'), prefs.sidebarHints && prefs.shortcuts.search ? h('kbd', null, prefs.shortcuts.search) : null),
      h('button.nav-item', { type: 'button', title: 'Sair', onclick: requestExit }, icon('exit'), h('span', null, 'Sair'))));
  nav.querySelector('.list').scrollTop = scroll;
}

function drawTasks() {
  taskbar.replaceChildren(...live.tasks.map((t) => {
    const p = t.progress;
    const detail = p?.files != null ? `${p.files.toLocaleString('pt-BR')} arquivos` : p?.replies ? `${p.replies.length} respostas` : '';
    return h('div.t', null, h('span.spin'), h('span.grow', null, h('b', null, t.name), detail && ` ${detail}`),
      t.cancellable ? btn('Cancelar', () => cancelTask(t)) : h('span.muted.small', null, 'Não pode ser interrompida'));
  }));
}

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return; // Esc fecha a janela aberta pelo próprio <dialog>.
  if (e.target.closest?.('[data-capture]')) return;
  if (e.key === 'Escape') {
    const t = live.tasks.findLast((x) => x.cancellable);
    if (t) { e.preventDefault(); cancelTask(t); }
    return;
  }
  const combo = comboOf(e);
  const action = combo && Object.entries(prefs.shortcuts).find(([, c]) => c === combo)?.[0];
  if (!action) return;
  e.preventDefault();
  if (action === 'search') openSearch();
  else if (action === 'refresh') refresh();
  else go(action);
});

tc.app.onCloseRequested(({ running }) => { tc.app.closeAck(); exitDialog(running); });

try {
  await init();
  subscribe('prefs', drawNav);
  subscribe('tasks', drawTasks);
  drawTasks();
  await go(prefs.startPage);
} catch (e) {
  main.replaceChildren(h('div.state.error', null, h('b', null, 'O aplicativo não conseguiu iniciar.'), h('p', null, e.message)));
}
