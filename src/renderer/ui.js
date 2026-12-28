// Peças de interface compartilhadas. Todo texto vindo do Windows entra por textContent.
const SVG = 'http://www.w3.org/2000/svg';
const PATHS = {
  overview: 'M3 13h4l3-8 4 14 3-6h4', monitoring: 'M4 4v16h16M8 15l3-4 3 2 5-7', hardware: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  diagnostics: 'M6 3v6a4 4 0 0 0 8 0V3M10 13v3a5 5 0 0 0 10 0v-2M20 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4', optimization: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4',
  gaming: 'M8 3h8a4 4 0 0 1 4 4v8a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6V7a4 4 0 0 1 4-4zM12 7v4', network: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  storage: 'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0', drivers: 'M12 3v12M7 10l5 5 5-5M4 20h16', uninstaller: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  personalization: 'M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3c2 0 3-1 3-3 0-5-4-9-9-9zM7.5 11h.01M11 7.5h.01M16 9h.01', settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  advanced: 'M12 3 2 20h20zM12 10v4M12 17h.01', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01', exit: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21', refresh: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3', external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', chat: 'M4 20l1.5-4A8 8 0 1 1 9 19z', folder: 'M3 6h6l2 2h10v11H3z',
  ok: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', warning: 'M12 3 2 20h20zM12 10v4M12 17h.01', critical: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9l6 6M15 9l-6 6',
};

export function icon(name, cls = '') {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', `ico ${cls}`);
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', PATHS[name] ?? PATHS.info);
  s.append(p);
  return s;
}

export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !k.startsWith('aria')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return el;
}

// Chama a API e transforma falha em exceção.
export async function api(promise) {
  const r = await promise;
  if (r.ok) return r.data;
  throw Object.assign(new Error(r.error), { cancelled: r.cancelled });
}

const nf = (d) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: d });
export const fmt = {
  n: (v, d = 0) => (v == null ? '—' : nf(d).format(v)),
  pct: (v, d = 0) => (v == null ? '—' : `${nf(d).format(v)}%`),
  bytes(v) {
    if (v == null) return 'não informado';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (v >= 1024 && i < 4) { v /= 1024; i++; }
    return `${nf(i > 1 ? 1 : 0).format(v)} ${u[i]}`;
  },
  date: (v) => (v ? new Date(v).toLocaleDateString('pt-BR') : 'não informada'),
  time: (v) => new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
  uptime(s) {
    const d = Math.floor(s / 86400);
    const hh = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return [d && `${d} d`, (d || hh) && `${hh} h`, `${m} min`].filter(Boolean).join(' ');
  },
};

export const plural = (n, one, many) => `${fmt.n(n)} ${n === 1 ? one : many}`;
export const btn = (label, onclick, { kind = '', ic, disabled, title } = {}) => h('button.btn', { type: 'button', class: kind, onclick, disabled, title }, ic && icon(ic), label);
export const panel = (title, ...kids) => h('section.panel', null, title && h('h2', null, title), ...kids);
export const note = (text, kind = '') => h('div.note', { class: kind }, icon(kind === 'warn' ? 'warning' : 'info'), h('p', null, text));
export const dl = (rows) => h('dl.dl', null, rows.filter((r) => r && r[1] != null && r[1] !== '').map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
export const SEV = { ok: 'Tudo certo', info: 'Informativo', warning: 'Aviso', critical: 'Crítico' };
export const badge = (sev, text) => h('span.badge', { class: sev }, icon(sev), text ?? SEV[sev]);
export const HEALTH = { Healthy: ['ok', 'Saudável'], Warning: ['warning', 'Atenção'], Unhealthy: ['critical', 'Não íntegro'] };
export const health = (v) => badge(...(HEALTH[v] ?? ['info', 'Saúde não informada']));
export const clean = (v) => (v && !/^(unknown|to be filled|default string|not specified)/i.test(v) ? v : null);

export function meter(percent, sev = '') {
  const i = h('i');
  i.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  return h('div.meter', { class: sev, role: 'img', 'aria-label': `${Math.round(percent)}% em uso` }, i);
}

export function toast(text, error = false) {
  const t = h('div.toast', { class: error ? 'error' : '' }, text);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), error ? 8000 : 4000);
}

export const loading = (text = 'Lendo informações do Windows…') => h('div.state', { role: 'status' }, h('div.row', null, h('span.spin'), text));

// Ação direta com erro tratado.
export async function act(promise, okText) {
  try { const r = await api(promise); if (okText) toast(okText); return r; } catch (e) { toast(e.cancelled ? 'Operação cancelada.' : e.message, !e.cancelled); return undefined; }
}

export const whatsapp = (label = 'Pedir ajuda pelo WhatsApp') => btn(label, () => act(tc.links.whatsapp()), { ic: 'chat' });

// Carrega dados em um contêiner com estados de espera e de erro. O último pedido vence.
export async function load(box, promiseFn, render, text) {
  const token = (box.loadToken = Symbol('load'));
  if (!box.childElementCount) box.replaceChildren(loading(text));
  box.setAttribute('aria-busy', 'true');
  try {
    const data = await api(promiseFn());
    if (box.loadToken !== token) return;
    box.replaceChildren(...[render(data)].flat());
  } catch (e) {
    if (box.loadToken !== token) return;
    box.replaceChildren(h('div.state.error', null, h('div.row', null, icon('critical', 'critical'), h('b', null, 'Não foi possível concluir a leitura.')), h('p.wrap', null, e.message),
      h('div.row', null, btn('Tentar novamente', () => { box.replaceChildren(); load(box, promiseFn, render, text); }), whatsapp())));
  } finally { box.removeAttribute('aria-busy'); }
}

export function dialog({ title, body, buttons, onClose, cls }) {
  const d = h('dialog', { class: cls, 'aria-label': title });
  let result = null;
  const close = (v) => { if (!d.open) return; result = v; d.close(); };
  d.append(title ? h('h2', null, title) : '', ...[body].flat().map((b) => (typeof b === 'string' ? h('p', null, b) : b)).filter(Boolean),
    buttons ? h('div.row', null, buttons.map((b) => btn(b.label, () => close(b.value), { kind: b.kind }))) : '');
  document.body.append(d);
  d.showModal();
  d.querySelector('.row .btn')?.focus();
  return Object.assign(new Promise((resolve) => d.addEventListener('close', () => { d.remove(); onClose?.(); resolve(result); })), { close, el: d });
}

// O primeiro botão é sempre o seguro; Esc equivale a ele.
export const confirm = ({ title, body, safe, go, danger = true }) =>
  dialog({ title, body, buttons: [{ label: safe, value: false }, { label: go, value: true, kind: danger ? 'danger' : 'main' }] }).then((v) => v === true);

export const adminConfirm = (what) => confirm({
  title: 'Esta verificação precisa de administrador',
  body: [what, h('p.muted', { style: { 'margin-top': '.6rem' } }, 'O Windows pedirá sua autorização em seguida. Depois de iniciada, a verificação não pode ser interrompida pelo TECH CONTROL.')],
  safe: 'Voltar', go: 'Continuar', danger: false,
});

export const tool = (id, label) => btn(label, () => act(tc.tools.open(id)), { ic: 'external' });

export function table({ columns, rows, sort, desc = false, limit = 500, empty = 'Nenhum item encontrado.' }) {
  let key = sort;
  let down = desc;
  let data = rows;
  const box = h('div.tbl', { tabIndex: 0 });
  const draw = () => {
    if (!data.length) { box.replaceChildren(h('p.muted', null, empty)); return; }
    const col = columns.find((c) => c.key === key);
    const val = (r) => (col?.value ? col.value(r) : r[key]);
    const list = key ? [...data].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null || y == null) return (x == null) - (y == null);
      const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR');
      return down ? -c : c;
    }) : data;
    const top = box.scrollTop;
    box.replaceChildren(h('table', null,
      h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.num ? 'r' : '', scope: 'col', 'aria-sort': c.key === key ? (down ? 'descending' : 'ascending') : null },
        c.key ? h('button', { type: 'button', onclick: () => { down = key === c.key ? !down : !!c.num; key = c.key; draw(); } }, c.label, c.key === key ? (down ? ' ▾' : ' ▴') : '') : c.label)))),
      h('tbody', null, list.slice(0, limit).map((r) => h('tr', null, columns.map((c) => h('td', { class: c.num ? 'r' : '' }, c.render ? c.render(r) : r[c.key] ?? '—'))))),
    ), list.length > limit ? h('p.muted.small', null, `Mostrando ${limit} de ${list.length}. Use a busca para refinar.`) : '');
    box.scrollTop = top;
  };
  draw();
  return Object.assign(box, { setRows: (r) => { data = r; draw(); } });
}

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function searchTable(opts, fields, placeholder) {
  const t = table(opts);
  const count = h('span.muted.small', { role: 'status' }, `${opts.rows.length} itens`);
  const input = h('input', { type: 'search', placeholder, 'aria-label': placeholder, class: 'grow', oninput: () => {
    const q = norm(input.value);
    const r = opts.rows.filter((x) => fields.some((f) => norm(x[f]).includes(q)));
    count.textContent = `${r.length} itens`;
    t.setRows(r);
  } });
  return h('div.stack', null, h('div.row', null, input, count), t);
}

export function finding(f, go) {
  return h('div.finding', null, icon(f.severity, f.severity), h('div.stack', { style: { gap: '.2rem' } },
    h('h3.wrap', null, f.title, f.count > 1 ? ` (${f.count} vezes)` : ''),
    h('p', null, f.explanation), f.solution && h('p', null, h('b', null, 'O que fazer: '), f.solution),
    f.last && h('p.muted.small', null, `Último registro: ${fmt.time(f.last)}`),
    f.message && h('details', null, h('summary', null, 'Mensagem original'), h('code', null, f.message))),
  h('div', null, f.page && go ? btn('Ver detalhes', () => go(f.page)) : h('span.sr', { 'aria-label': SEV[f.severity] })));
}

export function pageHead(title, desc, ...actions) {
  return h('header.head', null, h('div', null, h('h1', null, title), desc && h('p', null, desc)), h('div.row', null, actions));
}

export function tabs(list, onPick, active) {
  const el = h('div.tabs', { role: 'tablist' });
  const pick = (id) => { for (const b of el.children) b.setAttribute('aria-selected', String(b.dataset.id === id)); onPick(id); };
  el.append(...list.map(([id, label]) => { const b = h('button', { type: 'button', role: 'tab', onclick: () => pick(id) }, label); b.dataset.id = id; return b; }));
  pick(active ?? list[0][0]);
  return el;
}
