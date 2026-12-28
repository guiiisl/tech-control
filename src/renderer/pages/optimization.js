import { h, panel, load, fmt, pageHead, btn, badge, table, tool, plural, act, confirm, api, dialog, toast } from '../ui.js';
import { change, changesList } from '../changes.js';

let temp = null;

export function mount({ go }) {
  const sug = h('div');
  const tmp = h('div');
  const start = h('div');
  const heavy = h('div');

  // Segunda etapa da limpeza: mostra cada item encontrado antes de excluir.
  async function review(ids) {
    let d;
    try { d = await api(tc.optimization.cleanPlan(ids)); } catch (e) { toast(e.cancelled ? 'Operação cancelada.' : e.message, !e.cancelled); return; }
    const info = [d.note, d.skipped && `${fmt.n(d.skipped)} ${d.skipped === 1 ? 'item ficou' : 'itens ficaram'} de fora por ter menos de 24 horas, estar em uso ou não poder ser lido.`].filter(Boolean).map((t) => h('p.muted', { style: { 'margin-top': '.5rem' } }, t));
    if (!d.items.length) { dialog({ title: 'Nada para limpar agora', body: info, buttons: [{ label: 'Entendi', value: true }] }); return; }
    const picked = new Set();
    const boxes = [];
    const total = h('b', { role: 'status' }, 'Nenhum item selecionado');
    const go = btn('Limpar selecionados', () => dlg.close(true), { kind: 'danger', disabled: true });
    const count = () => { const l = d.items.filter((x) => picked.has(x.id)); total.textContent = l.length ? `${fmt.n(l.length)} ${l.length === 1 ? 'item' : 'itens'}, ${fmt.bytes(l.reduce((a, x) => a + x.size, 0))}` : 'Nenhum item selecionado'; go.disabled = !l.length; };
    const toggle = (box, x, on) => { box.checked = on; if (on) picked.add(x.id); else picked.delete(x.id); };
    const all = btn('Marcar todos', () => { const on = picked.size < d.items.length; for (const [b, x] of boxes) toggle(b, x, on); all.textContent = on ? 'Desmarcar todos' : 'Marcar todos'; count(); });
    const list = [...Map.groupBy(d.items, (x) => x.group)].map(([g, l]) => h('div', { style: { 'margin-bottom': '1rem' } }, h('h3', null, g), h('p.muted.small', null, l[0].admin ? 'Exclusão definitiva, com administrador. Não vai para a Lixeira.' : 'Vai para a Lixeira.'),
      l.sort((a, b) => b.size - a.size).map((x) => { const b = h('input', { type: 'checkbox', onchange: () => { toggle(b, x, b.checked); count(); } }); boxes.push([b, x]); return h('label.pick', null, b, h('div.grow', null, h('code', null, x.path), h('div.muted.small', null, `${plural(x.files, 'arquivo', 'arquivos')}, última alteração em ${fmt.date(x.newest)}`)), h('b.num', null, fmt.bytes(x.size))); })));
    const dlg = dialog({ cls: 'wide', title: 'Escolha o que limpar', body: [h('p', null, 'Nada está selecionado. Arquivos em uso serão mantidos.'), ...info, h('div.scroll', { style: { 'margin-top': '.8rem' } }, list), h('div.row.between', null, total, h('div.row', { style: { 'margin-top': '0' } }, btn('Voltar', () => dlg.close(null)), all, go))] });
    if (!await dlg) return;
    const chosen = d.items.filter((x) => picked.has(x.id));
    const admin = chosen.filter((x) => x.admin);
    const yes = await confirm({ title: `Limpar ${fmt.n(chosen.length)} ${chosen.length === 1 ? 'item' : 'itens'}?`, safe: 'Voltar', go: 'Limpar', body: [chosen.length > admin.length && `${plural(chosen.length - admin.length, 'item vai', 'itens vão')} para a Lixeira. O espaço só é liberado quando você a esvaziar.`, admin.length > 0 && `${plural(admin.length, 'item será excluído', 'itens serão excluídos')} de forma definitiva, sem reversão. O Windows pedirá administrador.`].filter(Boolean) });
    if (!yes) return;
    const r = await act(tc.optimization.clean([...picked]));
    if (!r) return;
    dialog({ title: 'Limpeza concluída', buttons: [{ label: 'Entendi', value: true }], body: [`${plural(r.removed, 'item removido', 'itens removidos')} e ${plural(r.kept, 'mantido', 'mantidos')}.`, r.trashBytes > 0 && `${fmt.bytes(r.trashBytes)} na Lixeira.`, r.freedBytes > 0 && `${fmt.bytes(r.freedBytes)} liberados.`, r.kept > 0 && 'Itens mantidos costumam estar em uso.', r.note].filter(Boolean) });
    analyze();
  }

  const drawTemp = (list) => {
    temp = list;
    const picked = new Set();
    const go = btn('Ver itens e limpar', () => review([...picked]), { kind: 'main', disabled: true });
    const total = list.reduce((a, g) => a + g.bytes, 0);
    return h('div', null, h('p', null, h('span.big', null, fmt.bytes(total)), ' encontrados. Nada foi excluído.'),
      list.map((g) => h('div.item', null, h('div.row.between', null, h('input', { type: 'checkbox', 'aria-label': g.name, disabled: g.missing, onchange: (e) => { if (e.target.checked) picked.add(g.id); else picked.delete(g.id); go.disabled = !picked.size; } }), h('div.grow', null, h('h3', null, g.name), h('p.muted', null, g.note)), h('div', null, h('b.num', null, g.missing ? 'Pasta inexistente' : fmt.bytes(g.bytes)), h('div.muted.small', null, `${plural(g.files, 'arquivo', 'arquivos')}`))),
        g.denied ? h('p.small.warning', null, `${fmt.n(g.denied)} pasta(s) ou arquivo(s) sem permissão de leitura não entraram na conta.`) : null)),
      h('div.row', { style: { 'margin-top': '.8rem' } }, go, btn('Analisar de novo', analyze), tool('cleanmgr', 'Limpeza de Disco do Windows')));
  };
  const analyze = () => { tmp.replaceChildren(); load(tmp, tc.optimization.temp, drawTemp, 'Somando arquivos temporários…'); };
  const getStart = () => load(start, tc.optimization.startup, (l) => [table({ rows: l, sort: 'name', columns: [
    { key: 'name', label: 'Programa', render: (r) => h('div', null, h('b', null, r.name), h('div', null, h('code', null, r.command))) }, { key: 'scope', label: 'Vale para' },
    { key: 'enabled', label: 'Estado', value: (r) => (r.enabled ? 0 : 1), render: (r) => (r.enabled ? badge('ok', 'Ativado') : badge('info', 'Desativado')) },
    { label: '', render: (r) => btn(r.enabled ? 'Desativar' : 'Ativar', async () => {
      if (await change({ title: `${r.enabled ? 'Desativar' : 'Ativar'} ${r.name} na inicialização?`, text: r.enabled ? 'O programa deixa de abrir junto com o Windows. Ele continua instalado e pode ser aberto normalmente.' : 'O programa volta a abrir junto com o Windows.', rows: [['Programa', h('code', null, r.command)], ['Vale para', r.scope]], admin: r.hive === 'HKLM', go: r.enabled ? 'Desativar' : 'Ativar', run: () => tc.optimization.startupSet({ id: r.id, enabled: !r.enabled }), done: 'Alteração salva. Vale a partir do próximo início.' })) { getStart(); undo.refresh(); }
    }) }] }),
  h('div.row', { style: { 'margin-top': '.8rem' } }, tool('startupApps', 'Gerenciar pelo Windows'))]);
  const undo = changesList(['startup'], getStart);
  const getHeavy = () => load(heavy, tc.monitor.processes, (l) => {
    const by = new Map();
    for (const p of l) { const g = by.get(p.name) ?? { name: p.name, n: 0, cpu: 0, mem: 0 }; g.n++; g.cpu += p.cpu; g.mem += p.mem; by.set(p.name, g); }
    const top = [...by.values()].sort((a, b) => b.mem - a.mem).slice(0, 10);
    return table({ rows: top, sort: 'mem', desc: true, columns: [{ key: 'name', label: 'Programa', render: (r) => `${r.name}${r.n > 1 ? ` (${r.n} processos)` : ''}` }, { key: 'cpu', label: 'CPU agora', num: true, render: (r) => fmt.pct(r.cpu, 1) }, { key: 'mem', label: 'Memória', num: true, render: (r) => fmt.bytes(r.mem) }] });
  });
  const getSug = () => load(sug, tc.optimization.suggestions, (l) => (l.length ? l.map((s) => h('div.item.row.between', null, h('div.grow', null, h('h3', null, s.title), h('p', null, s.text)), s.page ? btn('Abrir', () => go(s.page)) : null)) : badge('ok', 'Nenhuma manutenção sugerida agora')));

  if (temp) tmp.replaceChildren(drawTemp(temp));
  else tmp.replaceChildren(h('div.state', null, h('p', null, 'A análise soma o tamanho das pastas temporárias conhecidas. Nada é excluído.'), btn('Analisar temporários', analyze, { kind: 'main' })));
  const all = () => { getSug(); getStart(); getHeavy(); };
  all();
  return { refresh: all, el: h('div.stack.wide', null, pageHead('Otimização', 'Manutenção com medidas reais. Aqui não há limpeza de Registro nem promessa de ganho de desempenho.'),
    panel('Sugestões para este computador', sug), panel('Arquivos temporários', tmp), panel('Programas de inicialização', start), panel('Alterações na inicialização', undo),
    h('div.cols', null, panel('Programas que mais usam memória', heavy, btn('Ver todos os processos', () => go('monitoring'))), panel('Espaço em disco', h('p', null, 'Descubra quais arquivos e pastas ocupam mais espaço.'), h('div.row', { style: { 'margin-top': '.7rem' } }, btn('Analisar arquivos grandes', () => go('storage'), { ic: 'storage' })))),
    panel('Ferramentas do Windows', h('div.row', null, tool('taskmgr', 'Gerenciador de Tarefas'), tool('resmon', 'Monitor de Recursos'), tool('storageSense', 'Armazenamento'), tool('defrag', 'Otimizar unidades'), tool('update', 'Windows Update')))) };
}
