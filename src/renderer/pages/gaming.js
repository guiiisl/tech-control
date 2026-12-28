import { h, panel, load, fmt, pageHead, btn, badge, dl, tool, table } from '../ui.js';
import { change, changesList } from '../changes.js';

const CONTROL = [
  ['DPI', 'Fabricante do mouse', 'Fica gravado no próprio mouse. Mude no botão de DPI ou no programa oficial da marca.'],
  ['Velocidade do ponteiro', 'Windows', 'Valor de 1 a 20 no Registro ou nas Configurações do mouse.'],
  ['Precisão aprimorada (aceleração)', 'Windows', 'Liga ou desliga a aceleração do cursor.'],
  ['Taxa de polling', 'Fabricante do mouse', 'O Windows não oferece ajuste oficial. Use o programa da marca, se o modelo permitir.'],
  ['Tempo de resposta e latência', 'Não é um ajuste', 'Resulta do polling, do mouse, da taxa de quadros e do monitor.'],
];

// Mede a taxa real contando os relatórios que chegam do mouse durante o movimento.
function pollingMeter() {
  const out = h('div.big', { role: 'status' }, 'Mova o mouse aqui');
  const info = h('p.small', null, 'Faça círculos rápidos por alguns segundos');
  const pad = h('div.pad', null, h('div', null, out, info));
  let ts = [];
  let best = 0;
  let shown = 0;
  pad.addEventListener('pointerrawupdate', (e) => {
    if (e.pointerType !== 'mouse') return;
    const ev = e.getCoalescedEvents();
    for (const x of ev.length ? ev : [e]) if (x.timeStamp !== ts.at(-1)) ts.push(x.timeStamp);
    const now = e.timeStamp;
    ts = ts.filter((t) => now - t < 400);
    if (now - shown < 200 || ts.length < 20 || now - ts[0] < 300) return;
    shown = now;
    const rate = ((ts.length - 1) * 1000) / (now - ts[0]);
    best = Math.max(best, rate);
    const std = [125, 250, 500, 1000, 2000, 4000, 8000].reduce((a, b) => (Math.abs(b - best) < Math.abs(a - best) ? b : a));
    out.textContent = `${fmt.n(rate)} Hz`;
    info.textContent = `Pico de ${fmt.n(best)} Hz, próximo de ${fmt.n(std)} Hz. Isso equivale a um relatório a cada ${fmt.n(1000 / std, 2)} ms.`;
  });
  return [pad, h('div.row.between', { style: { 'margin-top': '.6rem' } }, h('p.muted.small.grow', null, 'É uma estimativa: movimento lento ou computador ocupado reduzem o resultado. Considere o pico.'), btn('Recomeçar', () => { ts = []; best = 0; out.textContent = 'Mova o mouse aqui'; info.textContent = 'Faça círculos rápidos por alguns segundos'; }))];
}

const same = (t) => t.target != null && t.current === t.target;
const value = (v) => (v == null ? 'Sem valor gravado' : v.length > 30 ? h('details', null, h('summary', null, 'Ver valor binário'), h('code', null, v)) : h('code', null, v));
const set = async (t, action, done) => {
  const next = action === 'default' ? t.def : t.target;
  if (await change({ title: `${action === 'default' ? 'Restaurar o padrão de' : 'Aplicar'} ${t.name.toLowerCase()}?`, text: t.what, go: action === 'default' ? 'Restaurar padrão' : 'Aplicar',
    rows: [['Valor atual', t.current ?? 'Sem valor gravado'], ['Novo valor', next], ['Risco', t.risk], ['Para desfazer', 'Use Reverter na lista de alterações. A chave é copiada antes.']],
    run: () => tc.gaming.set({ id: t.id, action }), done: 'Ajuste gravado e já em uso.' })) done();
};
const tweak = (t, done) => h('div.item', null, h('div.row.between', null, h('h3', null, t.name), t.kind === 'real' ? (same(t) ? badge('ok', 'Já está no valor indicado') : badge('info', 'Diferente do valor indicado')) : badge('warning', 'Sem benefício comprovado')),
  h('p', { style: { margin: '.3rem 0 .5rem', 'max-width': '85ch' } }, t.what),
  dl([['Valor atual', value(t.current)], t.target != null && ['Valor que seria aplicado', h('code', null, t.target)], t.def && ['Padrão do Windows', h('code', null, t.def)], ['Benefício possível', t.benefit], ['Limitações', t.limits], ['Risco', t.risk], ['Local no Registro', h('code', null, `${t.path}\\${t.id}`)]]),
  t.kind === 'real' ? h('div.row', { style: { 'margin-top': '.5rem' } }, btn('Aplicar', () => set(t, 'apply', done), { kind: 'main', disabled: same(t) }), btn('Restaurar padrão', () => set(t, 'default', done), { disabled: t.current === t.def })) : null);

export function mount() {
  const box = h('div.stack.wide');
  const get = () => load(box, tc.gaming.get, (d) => [
    panel('O que dá para ajustar, e onde', table({ rows: CONTROL.map(([a, b, c]) => ({ a, b, c })), columns: [{ label: 'Configuração', render: (r) => h('b', null, r.a) }, { label: 'Quem controla', render: (r) => r.b }, { label: 'Como', render: (r) => r.c }] })),
    h('div.cols', null, panel('Taxa de polling do seu mouse', pollingMeter()),
      panel('DPI em poucas palavras', h('div.stack', null, h('p', null, 'DPI é quantos pontos o mouse envia por polegada percorrida. Mais DPI deixa o cursor mais rápido, não mais preciso.'), h('p', null, 'Escolha um valor nativo do sensor, comum entre 800 e 1600, e ajuste a sensibilidade dentro do jogo. DPI × sensibilidade é o que define a velocidade final da mira.'), h('p', null, 'Mantenha o mesmo par de valores por alguns dias antes de mudar: consistência ajuda mais do que trocar de número.'), h('p.muted.small', null, 'O Windows não informa o DPI atual do mouse.')))),
    panel('Mouses detectados', d.mice.length ? d.mice.map((m) => h('div.item', null, h('b', null, m.name), h('div', null, h('code', null, m.id)))) : h('p.muted', null, 'Nenhum mouse detectado.'), h('div.row', { style: { 'margin-top': '.6rem' } }, tool('mouse', 'Configurações do mouse'), tool('mousePointer', 'Opções do ponteiro'))),
    panel('Ajustes de Registro com efeito documentado', d.tweaks.filter((t) => t.kind === 'real').map((t) => tweak(t, get))),
    panel('Alterações feitas', changesList(['mouse'], get)),
    panel('Ajustes que circulam em guias, sem benefício comprovado', h('p.muted', null, 'Mostrados para consulta. O TECH CONTROL não oferece aplicação para eles.'), d.tweaks.filter((t) => t.kind !== 'real').map((t) => tweak(t))),
  ]);
  get();
  return { refresh: get, el: h('div.stack.wide', null, pageHead('Otimização para jogos', 'Ajustes de mouse explicados um a um, com o que tem efeito real e o que é mito.'), box) };
}
