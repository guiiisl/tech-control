import { h, panel, load, fmt, pageHead, btn, tool, searchTable, note, confirm, act, api, loading, badge, table, toast, plural } from '../ui.js';
import { changesList } from '../changes.js';

// Com uma desinstalação em curso, a mesma página volta à tela: o resultado não se perde ao navegar.
let kept = null;

export function mount() {
  if (kept?.busy()) { kept.refresh(); return kept; }
  const box = h('div');
  const flow = h('div');
  const hist = h('div');
  const regs = changesList(['regkey', 'regvalue']);
  const show = (title, ...kids) => { flow.replaceChildren(panel(title, ...kids)); flow.scrollIntoView({ block: 'nearest' }); };
  const finish = () => { flow.replaceChildren(); get(); };

  async function uninstall(app) {
    const yes = await confirm({ title: `Desinstalar ${app.name}?`, safe: 'Voltar', go: 'Abrir desinstalador', body: [
      h('p', null, 'O desinstalador original do programa será aberto. Siga as telas dele; o Windows pode pedir autorização de administrador.'),
      h('p', { style: { 'margin-top': '.6rem' } }, 'Depois, o TECH CONTROL procura resíduos e mostra a lista. Nada é removido sem a sua escolha.'),
      h('p.muted', { style: { 'margin-top': '.6rem' } }, 'A desinstalação não pode ser desfeita aqui. Para voltar atrás, instale o programa de novo.')] });
    if (!yes) return;
    show(`Desinstalando ${app.name}`, loading('Aguardando o desinstalador terminar…'), h('p.muted', null, 'Conclua as telas do desinstalador. Elas podem estar atrás desta janela.'));
    try { after(app, await api(tc.uninstaller.run(app.key))); } catch (e) {
      if (e.cancelled) return waiting(app, 'O TECH CONTROL parou de esperar. O desinstalador pode continuar aberto.');
      show(`Desinstalação de ${app.name}`, badge('critical', 'Não foi possível desinstalar'), h('p.wrap', { style: { margin: '.6rem 0' } }, e.message), h('div.row', null, tool('apps', 'Aplicativos instalados do Windows'), btn('Fechar', finish)));
    }
    hist.refresh();
  }

  function waiting(app, text) {
    show(`Desinstalação de ${app.name}`, badge('warning', 'O programa ainda aparece como instalado'), h('p', { style: { margin: '.6rem 0' } }, text),
      h('div.row', null, btn('Verificar de novo', async () => { const r = await act(tc.uninstaller.check()); if (r) after(app, r); }, { kind: 'main' }), btn('Fechar', finish)));
  }

  function after(app, r) {
    if (r.installed) return waiting(app, 'A desinstalação pode ter sido cancelada, ou ainda está terminando em segundo plano. A busca de resíduos só é liberada quando o programa sair da lista do Windows.');
    get();
    const res = h('div');
    show(`Resíduos de ${app.name}`, res);
    load(res, tc.uninstaller.leftovers, (d) => leftovers(app, d), 'Procurando pastas, atalhos e entradas de Registro…');
  }

  function leftovers(app, d) {
    const limits = h('p.muted', { style: { margin: '.6rem 0' } }, 'Não é possível garantir a remoção completa: arquivos com outros nomes ou em outros locais não aparecem aqui.');
    if (!d.items.length) return [badge('ok', 'O programa foi desinstalado'), h('p', { style: { margin: '.6rem 0' } }, d.nameOk ? 'Nenhum resíduo foi encontrado nos locais conhecidos.' : 'O nome deste programa é curto, genérico ou igual ao de outro programa instalado. Por segurança, a busca por nome não foi feita.'), limits, btn('Fechar', finish)];
    const picked = new Set();
    const go = btn('Remover selecionados', remove, { kind: 'danger', disabled: true });
    const rows = [...Map.groupBy(d.items, (x) => x.group)].map(([g, list]) => h('div', { style: { 'margin-bottom': '1rem' } }, h('h3', null, g), list.map((x) => h('label.pick', null,
      h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) picked.add(x.id); else picked.delete(x.id); go.disabled = !picked.size; } }),
      h('div.grow', null, h('code', null, x.path), h('div.muted.small', null, x.why, x.files != null ? `. ${plural(x.files, 'arquivo', 'arquivos')}, ${fmt.bytes(x.size)}` : ''))))));
    async function remove() {
      const list = d.items.filter((x) => picked.has(x.id));
      const reg = list.filter((x) => x.type.startsWith('reg')).length;
      const yes = await confirm({ title: `Remover ${list.length} ${list.length === 1 ? 'item' : 'itens'}?`, safe: 'Voltar', go: 'Remover', body: [
        h('div.scroll', { style: { 'max-height': '12rem' } }, list.map((x) => h('div', null, h('code', null, x.path)))),
        h('p', { style: { 'margin-top': '.7rem' } }, [list.length > reg && 'Arquivos e pastas vão para a Lixeira.', reg && 'Entradas de Registro têm backup antes da remoção e podem ser revertidas.'].filter(Boolean).join(' ')),
        h('p.muted', { style: { 'margin-top': '.5rem' } }, 'Pastas de dados podem conter configurações e arquivos salvos. O Windows pode pedir administrador.')] });
      if (!yes) return;
      go.disabled = true;
      const r = await act(tc.uninstaller.remove([...picked]));
      hist.refresh();
      regs.refresh();
      if (!r) { go.disabled = false; return; }
      const failed = r.results.filter((x) => !x.ok);
      show(`Resíduos de ${app.name}`, badge(failed.length ? 'warning' : 'ok', `${plural(r.results.length - failed.length, 'removido', 'removidos')}, ${plural(failed.length, 'mantido', 'mantidos')}`), failed.map((x) => h('div.item', null, h('code', null, x.path), h('p.muted', null, x.error))), limits, btn('Fechar', finish));
      toast('Remoção concluída.');
    }
    return [h('p', { style: { 'margin-bottom': '.8rem' } }, 'Marque somente o que você reconhece. Nada está selecionado.'), h('div.scroll', null, rows), limits, h('div.row', null, go, btn('Manter tudo', finish))];
  }

  const get = () => load(box, tc.uninstaller.list, (l) => searchTable({ rows: l, sort: 'name', columns: [
    { key: 'name', label: 'Aplicativo', render: (r) => h('b', null, r.name) }, { key: 'publisher', label: 'Fabricante', render: (r) => r.publisher || '—' }, { key: 'version', label: 'Versão', render: (r) => r.version || '—' },
    { key: 'size', label: 'Tamanho', num: true, render: (r) => (r.size ? fmt.bytes(r.size) : '—') }, { key: 'date', label: 'Instalado em', num: true, render: (r) => (r.date ? fmt.date(r.date) : '—') },
    { label: '', render: (r) => (r.hasUninstaller ? btn('Desinstalar', () => uninstall(r)) : h('span.muted.small', null, 'Sem desinstalador')) }] },
  ['name', 'publisher'], 'Buscar por nome ou fabricante'), 'Lendo programas instalados…');
  hist.refresh = () => load(hist, tc.uninstaller.history, (l) => table({ rows: l, sort: 'ts', desc: true, empty: 'Nenhuma desinstalação feita pelo TECH CONTROL.', columns: [{ key: 'ts', label: 'Quando', render: (r) => fmt.time(r.ts) }, { key: 'app_name', label: 'Aplicativo' }, { key: 'version', label: 'Versão' }, { key: 'status', label: 'Resultado' },
    { label: 'Itens removidos', render: (r) => { const ok = r.leftovers.filter((x) => x.ok); return ok.length ? h('details', null, h('summary', null, `${ok.length}`), ok.map((x) => h('div', null, h('code', null, x.path)))) : '—'; } }] }));
  get();
  hist.refresh();
  kept = { busy: () => flow.childElementCount > 0, refresh: get, el: h('div.stack.wide', null, pageHead('Desinstalador de aplicativos', 'Programas instalados neste computador. Tamanho e data aparecem quando o próprio programa os informa.', btn('Atualizar', get, { ic: 'refresh' })),
    flow, panel(null, box), note('Componentes do Windows e pastas compartilhadas ou usadas por outros programas não entram na lista de resíduos.'), h('div.row', null, tool('apps', 'Aplicativos instalados do Windows')),
    panel('Histórico de desinstalações', hist), panel('Entradas de Registro removidas', regs)) };
  return kept;
}
