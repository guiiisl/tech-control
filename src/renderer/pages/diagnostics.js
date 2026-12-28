import { h, panel, load, fmt, pageHead, btn, badge, finding, act, adminConfirm, tool, whatsapp } from '../ui.js';

let report = null;
const integrity = {};
const CHECKS = [
  ['dism', 'Verificação rápida do repositório', 'Consulta se o Windows já registrou danos nos componentes usados para reparo. Leva alguns segundos.'],
  ['sfc', 'Verificação completa dos arquivos protegidos', 'Compara os arquivos do Windows com os originais, sem reparar nada. Leva de 5 a 20 minutos.'],
];

const drawReport = (r, go) => [
  h('div.row.between', null, h('p', null, h('b', null, r.summary), h('span.muted', null, `, em ${fmt.time(r.at)}`)), btn('Exportar relatório', async () => { const f = await act(tc.reports.export(r.id)); if (f) act(Promise.resolve({ ok: true }), 'Relatório exportado.'); }, { ic: 'external' })),
  ...r.sections.map((s) => panel(s.title, s.findings.length ? s.findings.map((f) => finding(f, go)) : badge('ok', s.okText))),
  h('div.row', null, h('span.muted', null, 'Ficou em dúvida sobre algum resultado?'), whatsapp()),
];

export function mount({ go }) {
  const box = h('div.stack.wide');
  const checks = h('div');
  const past = h('div');

  const list = () => load(past, tc.reports.list, (rows) => (rows.length ? rows.map((r) => h('div.item.row.between', null, h('span', null, h('b', null, fmt.time(r.ts)), h('span.muted', null, `  ${r.summary}`)),
    btn('Abrir', async () => { const x = await act(tc.reports.get(r.id)); if (x) { report = { ...x.data, id: x.id, at: x.ts }; box.replaceChildren(...drawReport(report, go)); box.scrollIntoView(); } }))) : h('p.muted', null, 'Os relatórios aparecem aqui depois do primeiro diagnóstico.')));
  const run = () => { box.replaceChildren(); load(box, tc.diagnostics.run, (r) => { report = r; list(); return drawReport(r, go); }, 'Verificando dispositivos, discos, conexão e eventos dos últimos 7 dias…'); };

  const drawChecks = () => checks.replaceChildren(...CHECKS.map(([id, name, desc]) => {
    const res = h('div');
    const paint = () => { if (integrity[id]) res.replaceChildren(finding(integrity[id])); };
    paint();
    return h('div.item', null, h('div.row.between', null, h('div.grow', null, h('h3', null, name), h('p.muted', null, desc)),
      btn('Verificar', async () => {
        if (!await adminConfirm(`${name}. ${desc} Nenhum arquivo do Windows será alterado.`)) return;
        await load(res, () => tc.diagnostics.integrity(id), (r) => { integrity[id] = r; return finding(r); }, 'Aguardando a autorização do Windows e a verificação…');
      })), res);
  }));

  if (report) box.replaceChildren(...drawReport(report, go));
  else box.replaceChildren(h('div.panel.state', null, h('p', null, 'O diagnóstico lê o estado dos dispositivos, a saúde dos discos, a conexão e os erros registrados pelo Windows. Leva alguns segundos e não altera nada.'), btn('Iniciar diagnóstico', run, { kind: 'main' })));
  drawChecks();
  list();
  return { refresh: run, el: h('div.stack.wide', null, pageHead('Diagnóstico', 'Encontra problemas, explica o que significam e indica o próximo passo.', btn('Executar diagnóstico', run, { ic: 'refresh' })), box,
    panel('Integridade do Windows', checks), panel('Relatórios anteriores', past), h('div.row', null, tool('eventvwr', 'Visualizador de Eventos'))) };
}
