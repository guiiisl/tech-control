import { h, panel, load, fmt, pageHead, tabs, table, api, norm } from '../ui.js';
import { LineChart, legend } from '../charts.js';
import { prefs, live, subscribe } from '../state.js';

const METRICS = [['cpu', 'Processador (CPU)'], ['gpu', 'Placa de vídeo (GPU)'], ['ram', 'Memória RAM'], ['disk', 'Atividade de disco (unidade mais ocupada)']];

export function mount() {
  const view = h('div.stack.wide');
  let stop = () => {};
  let refresh = () => {};

  function liveView() {
    const charts = METRICS.map(([key, name]) => {
      const c = new LineChart({ series: [{ key, name, color: 'accent' }], label: `${name}, tempo real` });
      const now = h('span.big');
      return { key, c, now, el: h('section.panel', null, h('div.row.between', null, h('h2', null, name), now), c.el) };
    });
    const tempBox = h('div');
    let temp = null;
    let tempKeys = '';
    const update = () => {
      const s = live.samples.at(-1);
      if (!s) return;
      const from = s.ts - prefs['chart.windowSec'] * 1000;
      const recent = live.samples.filter((x) => x.ts >= from - 12000);
      for (const m of charts) {
        m.now.textContent = s[m.key] == null ? 'Sem leitura' : fmt.pct(s[m.key]);
        m.c.set(recent.map((x) => ({ t: x.ts, [m.key]: x[m.key] })), from, s.ts);
      }
      const keys = s.temps.slice(0, 3).map((t) => t.sensor);
      if (keys.join('|') !== tempKeys || !tempBox.childElementCount) {
        tempKeys = keys.join('|');
        temp?.destroy();
        temp = null;
        if (keys.length) {
          const series = keys.map((k, i) => ({ key: k, name: k, color: i }));
          temp = new LineChart({ series, unit: '°', max: 110, label: 'Temperaturas, tempo real' });
          tempBox.replaceChildren(legend(series), temp.el);
        } else tempBox.replaceChildren(h('p.muted', null, 'Nenhum sensor de temperatura disponível para o aplicativo neste computador.'));
      }
      temp?.set(recent.map((x) => ({ t: x.ts, ...Object.fromEntries(x.temps.map((t) => [t.sensor, t.value])) })), from, s.ts);
    };
    view.replaceChildren(h('div.cols', null, charts.map((m) => m.el)),
      panel('Temperaturas', tempBox, h('p.muted.small', null, 'A temperatura da CPU não é oferecida pelo Windows na maioria dos computadores; ela exige um driver de terceiros. O aplicativo não estima esse valor.')));
    update();
    const off = subscribe('sample', update);
    stop = () => { off(); charts.forEach((m) => m.c.destroy()); temp?.destroy(); };
    refresh = update;
  }

  function historyView() {
    const box = h('div.stack.wide');
    let charts = [];
    let hours = 1;
    let asTable = false;
    const drop = () => { charts.forEach((c) => c.destroy()); charts = []; };
    const get = () => load(box, () => tc.monitor.history(hours), (d) => {
      drop();
      if (!d.metrics.length) return h('p.muted', null, 'Ainda não há histórico neste período. O aplicativo grava uma média por minuto enquanto está aberto.');
      const times = [...new Set([...d.metrics, ...d.temps].map((x) => x.t))].sort((a, b) => a - b);
      const sensors = [...new Set(d.temps.map((t) => t.sensor))].slice(0, 3);
      const byT = new Map(times.map((t) => [t, { t }]));
      for (const m of d.metrics) Object.assign(byT.get(m.t), m);
      for (const x of d.temps) byT.get(x.t)[x.sensor] = x.value;
      const pts = [...byT.values()];
      if (asTable) {
        return panel(null, table({ sort: 't', desc: true, rows: pts, columns: [{ key: 't', label: 'Horário', render: (r) => fmt.time(r.t) }, ...METRICS.map(([k, n]) => ({ key: k, label: n.replace(/ \(.*/, ''), num: true, render: (r) => fmt.pct(r[k], 1) })),
          ...sensors.map((k) => ({ key: k, label: k, num: true, render: (r) => (r[k] == null ? '—' : `${fmt.n(r[k], 1)} °C`) }))] }));
      }
      const now = Date.now();
      const make = (opts) => { const c = new LineChart({ live: false, maxGap: d.bucket * 2.5, digits: 1, ...opts }); c.set(pts, now - hours * 3600000, now); charts.push(c); return c.el; };
      const ts = sensors.map((k, i) => ({ key: k, name: k, color: i }));
      return [h('div.cols', null, METRICS.map(([key, name]) => panel(name, make({ series: [{ key, name, color: 'accent' }], label: `${name}, histórico` })))),
        ts.length ? panel('Temperaturas', legend(ts), make({ series: ts, unit: '°', max: 110, label: 'Temperaturas, histórico' })) : ''];
    });
    const sel = h('select', { 'aria-label': 'Período', onchange: () => { hours = Number(sel.value); get(); } }, [[1, 'Última hora'], [24, 'Últimas 24 horas'], [168, 'Últimos 7 dias'], [720, 'Últimos 30 dias']].map(([v, l]) => h('option', { value: v }, l)));
    const chk = h('input', { type: 'checkbox', onchange: () => { asTable = chk.checked; get(); } });
    view.replaceChildren(h('div.row', null, sel, h('label.row', null, chk, 'Ver como tabela')), box);
    get();
    stop = drop;
    refresh = get;
  }

  function processView() {
    let q = '';
    let rows = [];
    const t = table({ rows: [], sort: 'cpu', desc: true, limit: 150, columns: [
      { key: 'name', label: 'Processo' }, { key: 'pid', label: 'PID', num: true },
      { key: 'cpu', label: 'CPU', num: true, render: (r) => fmt.pct(r.cpu, 1) }, { key: 'mem', label: 'Memória', num: true, render: (r) => fmt.bytes(r.mem) },
      { key: 'io', label: 'Leitura e gravação', num: true, render: (r) => `${fmt.bytes(r.io)}/s` }] });
    const status = h('span.muted.small', { role: 'status' }, 'Lendo processos…');
    const draw = () => t.setRows(rows.filter((r) => norm(r.name).includes(q) || String(r.pid).includes(q)));
    let on = true;
    let timer;
    const tick = async () => {
      try { rows = await api(tc.monitor.processes()); if (!on) return; status.textContent = `${rows.length} processos`; if (!t.matches(':hover') || !t.childElementCount || t.querySelector('p')) draw(); else status.textContent += ', lista pausada enquanto o ponteiro está sobre ela'; } catch (e) { status.textContent = `Não foi possível ler os processos: ${e.message}`; }
      if (on) { clearTimeout(timer); timer = setTimeout(tick, Math.max(3000, prefs.refreshSec * 1000)); }
    };
    view.replaceChildren(panel(null, h('div.stack', null, h('div.row', null, h('input', { type: 'search', class: 'grow', placeholder: 'Filtrar por nome ou PID', 'aria-label': 'Filtrar processos', oninput: (e) => { q = norm(e.target.value); draw(); } }), status), t)));
    tick();
    stop = () => { on = false; clearTimeout(timer); };
    refresh = tick;
  }

  const views = { live: liveView, history: historyView, processes: processView };
  const bar = tabs([['live', 'Tempo real'], ['history', 'Histórico'], ['processes', 'Processos']], (id) => { stop(); views[id](); });
  return { el: h('div.stack.wide', null, pageHead('Monitoramento', 'Leituras reais dos contadores do Windows. Quando um sensor não existe, o espaço fica sem valor.'), bar, view), refresh: () => refresh(), destroy: () => stop() };
}
