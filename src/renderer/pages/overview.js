import { h, panel, load, fmt, meter, finding, pageHead, badge, btn } from '../ui.js';
import { LineChart } from '../charts.js';
import { prefs, live, subscribe } from '../state.js';

const TRACES = [
  ['cpu', 'Processador', () => 'Uso da CPU'],
  ['gpu', 'Placa de vídeo', (s) => (s.vramTotal ? `${fmt.bytes(s.vramUsed)} de ${fmt.bytes(s.vramTotal)}` : 'Uso da GPU')],
  ['ram', 'Memória RAM', (s) => `${fmt.bytes(s.memUsed)} de ${fmt.bytes(s.memTotal)}`],
  ['disk', 'Atividade de disco', (s) => (s.diskRead == null ? 'Sem leitura' : `L ${fmt.bytes(s.diskRead)}/s, G ${fmt.bytes(s.diskWrite)}/s`)],
];

export function mount({ go }) {
  const show = prefs.dashboard;
  const title = h('h1', { role: 'status' }, 'Verificando o computador…');
  const sub = h('p');
  const rows = TRACES.filter(([k]) => show[k]).map(([key, name, detail]) => {
    const val = h('div.val', null, '—');
    const det = h('div.muted.small', null, 'Aguardando leitura');
    const chart = new LineChart({ series: [{ key, name, color: 'accent' }], height: 84, axis: false, label: `${name}, uso recente` });
    return { key, detail, val, det, chart, el: h('div.trace', null, h('div.read', null, h('div', null, name), val, det), h('div.plot', null, chart.el)) };
  });
  const temps = h('div');
  const uptime = h('div.big', null, '—');
  const alerts = h('div');
  const volumes = h('div');
  const net = h('div');

  const update = () => {
    const s = live.samples.at(-1);
    if (!s) return;
    const from = s.ts - prefs['chart.windowSec'] * 1000;
    const pts = live.samples.filter((x) => x.ts >= from - 12000).map((x) => ({ t: x.ts, cpu: x.cpu, gpu: x.gpu, ram: x.ram, disk: x.disk }));
    for (const r of rows) {
      r.val.replaceChildren(s[r.key] == null ? h('small', null, 'Sem leitura') : fmt.n(s[r.key]), s[r.key] == null ? '' : h('small', null, '%'));
      r.det.textContent = r.detail(s);
      r.chart.set(pts, from, s.ts);
    }
    uptime.textContent = fmt.uptime(s.uptime);
    temps.replaceChildren(s.temps.length ? h('div.stack', null, s.temps.map((t) => h('div.row.between', null, h('span', null, t.sensor), h('span.big', null, `${fmt.n(t.value)} °C`)))) : h('p.muted', null, 'Nenhum sensor disponível.'),
      h('p.muted.small', { style: { 'margin-top': '.5rem' } }, 'Só aparecem sensores que o Windows ou a placa de vídeo informam.'));
  };

  const fetchState = () => load(alerts, tc.overview.get, (o) => {
    const n = o.alerts.filter((a) => a.severity !== 'info').length;
    title.textContent = n === 0 ? 'Tudo em ordem no computador' : n === 1 ? '1 ponto pede atenção' : `${n} pontos pedem atenção`;
    sub.textContent = `Verificado às ${new Date(o.at).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}. As leituras abaixo são atualizadas a cada ${prefs.refreshSec} s.`;
    volumes.replaceChildren(...o.volumes.filter((v) => v.size).map((v) => {
      const used = (100 * (v.size - v.free)) / v.size;
      return h('div.item', null, h('div.row.between', null, h('b', null, `${v.letter}:`, v.label ? ` ${v.label}` : ''), h('span.num', null, `${fmt.bytes(v.free)} livres de ${fmt.bytes(v.size)}`)), meter(used, used > 95 ? 'critical' : used > 90 ? 'warning' : ''));
    }));
    net.replaceChildren(h('div.stack', null, o.online ? badge('ok', 'Conectado à internet') : badge('warning', o.net.length ? 'Rede sem internet' : 'Sem conexão'), h('span.muted', null, o.net.map((x) => `${x.name} (${x.alias})`).join(', '))));
    return o.alerts.length ? h('div', null, o.alerts.map((a) => finding(a, go))) : badge('ok', 'Nenhum problema identificado');
  }, 'Verificando dispositivos, discos, rede e eventos recentes…');

  update();
  fetchState();
  const off = subscribe('sample', update);
  const timer = setInterval(fetchState, 120000);
  const el = h('div.stack.wide', null,
    h('header.head', null, h('div', null, title, sub), btn('Diagnóstico completo', () => go('diagnostics'), { ic: 'diagnostics' })),
    rows.length ? h('section.panel.traces', { 'aria-label': 'Uso em tempo real' }, rows.map((r) => r.el)) : null,
    show.alerts ? panel('Alertas e possíveis problemas', alerts) : null,
    h('div.cols', null, show.volumes && panel('Espaço nos discos', volumes), show.temps && panel('Temperaturas', temps),
      show.network && panel('Internet', net), show.uptime && panel('Windows ligado há', uptime)));
  return { el, refresh: fetchState, destroy() { off(); clearInterval(timer); rows.forEach((r) => r.chart.destroy()); } };
}

export { pageHead };
