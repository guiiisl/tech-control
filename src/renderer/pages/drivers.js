import { h, panel, load, fmt, pageHead, btn, badge, dl, note, act, whatsapp } from '../ui.js';

const link = (l) => btn(l.label, () => act(tc.links.open(l.url)), { ic: 'external', title: l.url });
const card = (d) => h('div.item', null, h('div.row.between', null, h('h3', null, d.name), d.error ? badge('warning', 'Precisa de atenção') : badge('ok', 'Funcionando')),
  h('p', { style: { margin: '.25rem 0 .4rem', 'max-width': '85ch' } }, d.advice),
  dl([['Driver instalado', d.version ? `${d.marketing ? `${d.marketing} (${d.version})` : d.version}, de ${fmt.date(d.date)}` : 'Nenhum informado'], ['Fornecedor do driver', d.provider], ['ID de hardware', d.id && h('code', null, d.id)]]),
  h('div.row', { style: { 'margin-top': '.5rem' } }, d.links.map(link)));

export function mount() {
  const box = h('div.stack.wide');
  const get = () => load(box, tc.drivers.get, (d) => {
    const groups = Map.groupBy(d.devices, (x) => (x.error ? 'Dispositivos com problema' : x.cls));
    return [
      panel('Este computador', dl([['Sistema', `${d.os.name} ${d.os.version ?? ''}, compilação ${d.os.build}`], ['Arquitetura', d.os.arch], ['Processador', d.cpu], ['Placa-mãe', `${d.board.maker} ${d.board.model}`]]), h('div.row', { style: { 'margin-top': '.6rem' } }, d.boardLink ? link(d.boardLink) : h('span.muted', null, 'Procure o suporte no site do fabricante da placa-mãe indicado acima.'))),
      note('A compatibilidade é definida pelo ID de hardware, pelo sistema e pela arquitetura, não só pelo nome. O aplicativo não sabe qual é a versão mais nova: compare com a página oficial antes de baixar. Nenhum driver é instalado por aqui.'),
      ...[...groups].map(([name, list]) => panel(name, list.map(card))),
      h('div.row', null, h('span.muted', null, 'Não sabe qual driver escolher?'), whatsapp()),
    ];
  }, 'Identificando dispositivos e drivers…');
  get();
  return { refresh: get, el: h('div.stack.wide', null, pageHead('Drivers', 'Dispositivos identificados pelo ID de hardware, com o caminho até a fonte oficial.', btn('Atualizar', get, { ic: 'refresh' })), box) };
}
