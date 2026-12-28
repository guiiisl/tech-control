import { h, panel, load, fmt, pageHead, btn, badge, dl, tool, icon, toast } from '../ui.js';
import { LineChart } from '../charts.js';
import { live, subscribe } from '../state.js';

const adapter = (a) => h('div.item', null, h('div.row.between', null, h('h3', null, a.name), a.internet ? badge('ok', 'Com internet') : a.status === 'Up' ? badge('info', 'Conectado, sem confirmação de internet') : badge('info', 'Desconectado')),
  dl([['Modelo', a.model], ['Endereço IPv4', a.v4.join(', ') || 'Nenhum'], ['Endereço IPv6', a.v6.join(', ')], ['Gateway', a.gateway.join(', ') || 'Nenhum'], ['DNS', a.dns.join(', ') || 'Nenhum'], ['Obtenção do IP', a.dhcp ? 'Automática (DHCP)' : 'Manual'], ['Velocidade do link', a.status === 'Up' ? a.speed : null], ['Endereço MAC', a.mac], ['Rede', a.profile]]));

export function mount() {
  const conf = h('div');
  const test = h('div');
  const result = h('div.stack');
  let chart = null;
  const getConf = () => load(conf, tc.network.config, (l) => (l.length ? l.map(adapter) : h('p.muted', null, 'Nenhum adaptador encontrado.')));
  const runTest = () => { test.replaceChildren(); load(test, tc.network.test, (r) => [h('p', null, h('b', null, r.summary)), ...r.steps.map((s) => h('div.finding', null, icon(s.ok === true ? 'ok' : s.ok === false ? 'critical' : 'info', s.ok === true ? 'ok' : s.ok === false ? 'critical' : 'info'), h('div', null, h('h3', null, s.title), h('p', null, s.detail), s.fix && s.ok === false ? h('p', null, h('b', null, 'O que fazer: '), s.fix) : null))), btn('Testar de novo', runTest)], 'Testando adaptador, roteador, internet, DNS e navegação…'); };

  const host = h('input', { type: 'text', value: '1.1.1.1', class: 'grow', 'aria-label': 'Endereço ou site', spellcheck: false, maxLength: 253 });
  const count = h('select', { 'aria-label': 'Quantidade de pacotes' }, [4, 10, 25, 50, 100].map((n) => h('option', { value: n, selected: n === 10 }, `${n} pacotes`)));
  const drawReplies = (replies) => {
    if (!replies.length) return;
    chart ??= new LineChart({ series: [{ key: 'ms', name: 'Tempo de resposta', color: 'accent' }], unit: ' ms', max: 'auto', height: 150, label: 'Tempo de resposta por pacote' });
    if (!chart.el.isConnected) result.replaceChildren(chart.el);
    const end = Date.now();
    chart.set(replies.map((r, i) => ({ t: end - (replies.length - 1 - i) * 500, ms: r.ms })), end - Math.max(1, replies.length - 1) * 500, end);
  };
  const run = async () => {
    const v = host.value.trim();
    if (!/^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.:-]*[a-zA-Z0-9])?$/.test(v)) { toast('Digite um endereço IP ou um nome como exemplo.com, sem http:// nem espaços.', true); host.focus(); return; }
    go.disabled = true;
    result.replaceChildren(h('div.row', null, h('span.spin'), 'Enviando pacotes…'));
    const r = await tc.network.ping({ host: v, count: Number(count.value) });
    go.disabled = false;
    if (!r.ok) { result.replaceChildren(h('p', null, r.cancelled ? 'Teste cancelado.' : r.error)); return; }
    const s = r.data.stats;
    result.replaceChildren();
    drawReplies(r.data.replies);
    const verdict = s.received === 0 ? ['critical', 'Sem resposta. O destino pode estar fora do ar ou bloquear ping.'] : s.loss > 0 ? ['warning', 'Houve perda de pacotes. Repita com 100 pacotes e, se puder, com cabo de rede.'] : ['ok', 'Nenhum pacote perdido.'];
    result.append(badge(...verdict), h('div.stats', null, [['Perda', fmt.pct(s.loss, 1)], ['Média', s.avg], ['Menor', s.min], ['Maior', s.max], ['Variação', s.jitter]].map(([k, x]) => h('div', null, h('div.big', null, typeof x === 'string' ? x : x == null ? '—' : `${fmt.n(x, 1)} ms`), h('div.muted', null, k)))),
      h('p.muted.small', null, `${s.received} de ${s.sent} respostas de ${r.data.host}${r.data.ip && r.data.ip !== r.data.host ? ` (${r.data.ip})` : ''}`));
  };
  const go = btn('Iniciar ping', run, { kind: 'main' });
  host.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  const off = subscribe('tasks', (l) => { const t = l.find((x) => x.name.startsWith('Ping para')); if (t?.progress?.replies) drawReplies(t.progress.replies); });

  getConf();
  test.replaceChildren(h('div.state', null, h('p', null, 'Testa cada etapa da conexão, do adaptador até uma página da internet, e mostra onde está a falha.'), h('p.small', null, 'O teste contata o servidor 1.1.1.1 e a página de teste da Microsoft. Nenhum dado do computador é enviado.'), btn('Testar conexão', runTest, { kind: 'main' })));
  return { refresh: getConf, destroy() { off(); chart?.destroy(); }, el: h('div.stack.wide', null, pageHead('Rede', 'Endereços, adaptadores e testes de conexão.', btn('Atualizar', getConf, { ic: 'refresh' })),
    panel('Teste de conectividade', test), panel('Ping e perda de pacotes', h('div.stack', null, h('div.row', null, host, count, go), result)), panel('Adaptadores e endereços', conf),
    h('div.row', null, tool('network', 'Configurações de rede do Windows'), h('span.muted', null, 'As redefinições de Winsock, TCP/IP e DNS ficam em Avançado.'))) };
}
