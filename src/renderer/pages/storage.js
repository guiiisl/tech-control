import { h, panel, load, fmt, pageHead, btn, badge, dl, tool, table, health, meter, adminConfirm, act, tabs, finding } from '../ui.js';

let scan = null;
let smart = null;
const TYPE = { System: 'Sistema EFI', Reserved: 'Reservada da Microsoft', Recovery: 'Recuperação', Basic: 'Dados', IFS: 'Dados' };
const MEDIA = { SSD: 'SSD', HDD: 'HD', Unspecified: 'Tipo não informado' };

const smartInfo = (d) => {
  if (!smart) return h('p.muted', null, 'Use "Ler dados SMART" para ver temperatura, horas de uso e erros.');
  const s = smart.disks.find((x) => x.number === d.number);
  if (!s || ['temp', 'wear', 'hours', 'readErr', 'writeErr', 'cycles'].every((k) => s[k] == null)) return h('p.muted', null, 'Este disco ou seu controlador não informa dados SMART ao Windows.');
  return dl([['Temperatura', s.temp != null ? `${s.temp} °C` : 'Não informada'], ['Desgaste do SSD', s.wear != null && d.media === 'SSD' ? `${s.wear}% usado` : null], ['Horas ligado', s.hours != null ? `${fmt.n(s.hours)} h` : 'Não informadas'], ['Erros de leitura não corrigidos', s.readErr != null ? fmt.n(s.readErr) : 'Não informados'], ['Erros de gravação não corrigidos', s.writeErr != null ? fmt.n(s.writeErr) : 'Não informados'], ['Ciclos de partida', s.cycles != null ? fmt.n(s.cycles) : null]]);
};

const disk = (d) => {
  const vols = d.partitions.filter((p) => p.total);
  const total = vols.reduce((a, p) => a + p.total, 0);
  const free = vols.reduce((a, p) => a + p.free, 0);
  return h('section.panel', null, h('div.row.between', null, h('h2', null, `Disco ${d.number}: ${d.name}`), d.events.length ? badge(d.events.some((e) => e.severity === 'critical') ? 'critical' : 'warning', 'Erros registrados pelo Windows') : health(d.health)),
    h('div.stats', { style: { margin: '.7rem 0' } }, [['Capacidade', d.size], ['Utilizado', total ? total - free : null], ['Disponível', total ? free : null]].map(([k, v]) => h('div', null, h('div.big', null, v == null ? '—' : fmt.bytes(v)), h('div.muted', null, k)))),
    d.events.length ? h('div', { style: { margin: '.4rem 0 .8rem' } }, d.events.map((e) => finding(e))) : null,
    h('p.muted', null, `${MEDIA[d.media] ?? d.media}, conexão ${d.bus}, firmware ${d.fw || 'não informado'}`),
    table({ rows: d.partitions, columns: [{ label: 'Partição', render: (p) => (p.letter ? h('b', null, `${p.letter}: ${p.label ?? ''}`) : `${p.number}`) }, { label: 'Tipo', render: (p) => [TYPE[p.type] ?? p.type, p.fs && `, ${p.fs}`] }, { label: 'Tamanho', num: true, render: (p) => fmt.bytes(p.size) }, { label: 'Livre', num: true, render: (p) => (p.free == null ? '—' : fmt.bytes(p.free)) },
      { label: 'Uso', render: (p) => { if (!p.total) return '—'; const u = (100 * (p.total - p.free)) / p.total; return h('div', { style: { 'min-width': '7rem' } }, meter(u, u > 95 ? 'critical' : u > 90 ? 'warning' : ''), h('span.small.muted', null, fmt.pct(u))); } }] }),
    h('h3', { style: { margin: '.9rem 0 .3rem' } }, 'Dados SMART'), smartInfo(d));
};

export function mount() {
  const disks = h('div.stack.wide');
  const res = h('div');
  const path = h('select', { 'aria-label': 'Unidade' });
  const get = () => load(disks, tc.storage.disks, (l) => {
    path.replaceChildren(...l.flatMap((d) => d.partitions).filter((p) => p.letter).map((p) => h('option', { value: `${p.letter}:\\` }, `${p.letter}: ${p.label ?? ''}`)));
    return l.map(disk);
  });
  const reveal = (p) => btn('Mostrar', () => act(tc.storage.reveal(p)), { ic: 'folder', title: 'Mostrar no Explorador de Arquivos' });
  const drawScan = (r) => {
    scan = r;
    const view = h('div');
    const files = () => table({ rows: r.top, sort: 'size', desc: true, columns: [{ key: 'path', label: 'Arquivo' }, { key: 'size', label: 'Tamanho', num: true, render: (x) => fmt.bytes(x.size) }, { key: 'modified', label: 'Modificado', num: true, render: (x) => fmt.date(x.modified) }, { label: '', render: (x) => reveal(x.path) }] });
    const folders = () => table({ rows: r.folders, sort: 'size', desc: true, columns: [{ key: 'path', label: 'Pasta, incluindo subpastas' }, { key: 'size', label: 'Tamanho', num: true, render: (x) => fmt.bytes(x.size) }, { key: 'files', label: 'Arquivos', num: true, render: (x) => fmt.n(x.files) }, { label: '', render: (x) => reveal(x.path) }] });
    return h('div.stack', null, h('p', null, h('b', null, r.root), `: ${fmt.n(r.files)} arquivos, ${fmt.bytes(r.bytes)}.`, r.denied ? ` ${fmt.n(r.denied)} itens protegidos não puderam ser lidos.` : ''),
      tabs([['files', 'Maiores arquivos'], ['folders', 'Maiores pastas']], (id) => view.replaceChildren(id === 'files' ? files() : folders())), view,
      h('p.muted.small', null, 'Pastas do Windows, como WinSxS, parecem maiores do que são porque o mesmo arquivo aparece em mais de um lugar. Antes de excluir algo pelo Explorador, confirme para que serve.'));
  };
  const run = (p) => { if (!p) return; res.replaceChildren(); load(res, () => tc.storage.scan(p), drawScan, `Percorrendo ${p}. Unidades grandes podem levar alguns minutos.`); };
  if (scan) res.replaceChildren(drawScan(scan));
  get();
  const readSmart = async () => {
    if (!await adminConfirm('Leitura dos dados SMART de todos os discos. Nada é gravado neles.')) return;
    const r = await act(tc.storage.smart(), 'Dados SMART lidos.');
    if (!r) return;
    smart = r;
    predict.replaceChildren(r.predict.some((x) => x.fail) ? badge('critical', 'Um disco prevê falha. Faça backup agora.') : r.predict.length ? badge('ok', 'Nenhum disco prevê falha') : badge('info', 'Os discos não informam previsão de falha'));
    get();
  };
  const predict = h('div');
  return { refresh: get, el: h('div.stack.wide', null, pageHead('Armazenamento', 'Discos, partições, saúde e o que ocupa espaço.', btn('Ler dados SMART', readSmart, { ic: 'diagnostics' })), predict, disks,
    panel('Arquivos e pastas grandes', h('div.stack', null, h('p.muted', null, 'Análise somente de leitura. O aplicativo não exclui nenhum arquivo aqui.'), h('div.row', null, path, btn('Analisar unidade', () => run(path.value), { kind: 'main' }), btn('Escolher pasta', async () => run(await act(tc.storage.pick())), { ic: 'folder' })), res)),
    h('div.row', null, tool('storageSense', 'Armazenamento do Windows'), tool('cleanmgr', 'Limpeza de Disco'))) };
}
