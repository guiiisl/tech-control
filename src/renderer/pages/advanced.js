import { h, panel, load, pageHead, dl, tabs, tool, searchTable, badge, note, btn, act, api, confirm, loading, dialog } from '../ui.js';
import { change, changesList } from '../changes.js';
import { live, subscribe } from '../state.js';

const STATE = { Running: 'Em execução', Stopped: 'Parado', Paused: 'Pausado' };
const START = { Auto: 'Automático', Manual: 'Manual', Disabled: 'Desativado' };
const TASK = { Ready: 'Pronta', Running: 'Em execução', Disabled: 'Desativada', Queued: 'Na fila' };
const native = (id, label, what, risk) => h('div.item.row.between', null, h('div.grow', null, h('h3', null, label), h('p', null, what), h('p.muted', null, `Risco: ${risk}`)), tool(id, 'Abrir'));

// Resultados desta sessão, para continuarem visíveis ao voltar à página.
const results = {};
const output = (text) => { const p = h('pre.output', { tabIndex: 0, 'aria-label': 'Saída do comando' }, text); queueMicrotask(() => { p.scrollTop = p.scrollHeight; }); return p; };
function op(o) {
  const res = h('div', { role: 'status' });
  const paint = () => {
    const r = results[o.id];
    const task = live.tasks.find((t) => t.name === o.name);
    go.disabled = !!task;
    if (task) res.replaceChildren(loading(task.progress?.output ? 'Executando…' : 'Aguardando a autorização do Windows…'), task.progress?.output ? output(task.progress.output) : '');
    else if (r) res.replaceChildren(h('div', { style: { 'margin-top': '.6rem' } }, badge(r.ok ? 'ok' : 'warning', r.ok ? 'Concluído' : 'Verifique o resultado'), h('p.wrap', { style: { 'margin-top': '.4rem' } }, r.text), r.file ? h('p.muted.small.wrap', null, `Configuração anterior salva em ${r.file}`) : '', r.output ? output(r.output) : ''));
    else res.replaceChildren();
  };
  const go = btn('Executar', async () => {
    const yes = await confirm({ title: `${o.name}?`, safe: 'Voltar', go: 'Executar', body: [h('p', null, o.what), h('div', { style: { 'margin-top': '.7rem' } }, dl([['Risco', o.risk], ['Consequência', o.effect], ['Comando', h('code', null, o.command)]])),
      h('p.muted', { style: { 'margin-top': '.7rem' } }, 'O Windows pedirá autorização de administrador. Depois de iniciada, a operação não pode ser interrompida pelo TECH CONTROL.')] });
    if (!yes) return;
    delete results[o.id];
    try { results[o.id] = await api(tc.advanced.run(o.id)); } catch (e) { results[o.id] = { ok: false, text: e.message }; }
    paint();
  });
  paint();
  return h('div.item', { onpaint: paint }, h('div.row.between', null, h('h3', null, o.name), go), h('p', null, o.what), dl([['Risco', o.risk], ['Consequência', o.effect], ['Comando', h('code', null, o.command)]]), res);
}

const MODES = [['auto', 'Automático'], ['delayed-auto', 'Automático (atrasado)'], ['demand', 'Manual'], ['disabled', 'Desativado']];
async function editService(name, done) {
  const s = await act(tc.advanced.serviceInfo(name));
  if (!s) return;
  if (s.essential) { dialog({ title: s.title, body: 'Este serviço é essencial para o Windows ou é recriado a cada sessão. O TECH CONTROL não o altera.', buttons: [{ label: 'Entendi', value: true }] }); return; }
  const mode = h('select', null, MODES.map(([v, l]) => h('option', { value: v, selected: v === s.mode }, l)));
  const state = h('select', null, h('option', { value: '' }, `Manter ${s.state === 'Running' ? 'em execução' : 'parado'}`), s.state === 'Running' ? h('option', { value: 'Stopped' }, 'Parar agora') : h('option', { value: 'Running' }, 'Iniciar agora'));
  const yes = await confirm({ title: `Alterar ${s.title}`, safe: 'Voltar', go: 'Alterar serviço', body: [h('p', null, 'Parar ou desativar o serviço errado afeta rede, áudio, segurança ou programas. Mude somente se souber para que ele serve.'),
    h('div', { style: { 'margin-top': '.8rem' } }, dl([['Nome interno', h('code', null, s.name)], ['Tipo de inicialização', mode], ['Estado', state], ['Dependem dele', s.dependents.length ? s.dependents.map((d) => d.title).join(', ') : 'Nenhum serviço']])),
    h('p.muted', { style: { 'margin-top': '.7rem' } }, 'O estado anterior fica guardado para reverter. O Windows pedirá administrador.')] });
  if (!yes) return;
  const r = await act(tc.advanced.service({ name: s.name, mode: mode.value === s.mode ? null : mode.value, state: state.value || null }));
  if (r) { act(Promise.resolve({ ok: true }), r.unchanged ? 'Nenhuma mudança escolhida.' : 'Serviço alterado.'); done(); }
}

export function mount({ tab } = {}) {
  const view = h('div.stack.wide');
  const box = (fn, render, text) => { const b = h('div'); load(b, fn, render, text); return b; };
  const views = {
    tools: () => {
      const ops = box(tc.advanced.operations, (l) => [...Map.groupBy(l.filter((o) => !['serviceEdit', 'taskEdit', 'powerEdit'].includes(o.id)), (o) => o.group)].map(([g, x]) => h('div', { style: { 'margin-bottom': '1.2rem' } }, h('h2', null, g), x.map(op))));
      return [note('SFC, DISM e as redefinições de rede não têm reversão automática. Salve seu trabalho antes.', 'warn'), panel(null, ops),
        panel('Ferramentas nativas do Windows', native('diskmgmt', 'Gerenciamento de partições', 'Abre o Gerenciamento de Disco, onde o Windows mostra e altera partições.', 'alto. Excluir ou formatar uma partição apaga tudo o que há nela.'), native('msconfig', 'Configurações de inicialização', 'Abre a Configuração do Sistema, com modo de segurança e opções de boot.', 'médio. Opções de boot erradas dificultam ligar o Windows.'),
          native('devmgmt', 'Gerenciamento avançado de dispositivos', 'Abre o Gerenciador de Dispositivos.', 'médio. Desativar vídeo, disco ou rede pode deixar o computador sem uso até reverter.'), native('memory', 'Teste de memória', 'Abre o Diagnóstico de Memória, que pergunta se você quer reiniciar agora ou depois.', 'baixo. O teste exige reiniciar; salve seu trabalho antes.'))];
    },
    services: () => panel('Serviços do Windows', box(() => tc.advanced.get('services'), (l) => searchTable({ rows: l, sort: 'title', columns: [{ key: 'title', label: 'Serviço', render: (r) => h('div', null, h('b', null, r.title), h('div.muted.small', null, r.name), r.desc ? h('div.small', null, r.desc) : null) }, { key: 'state', label: 'Estado', render: (r) => (r.state === 'Running' ? badge('ok', 'Em execução') : STATE[r.state] ?? r.state) }, { key: 'start', label: 'Inicialização', render: (r) => `${START[r.start] ?? r.start}${r.delayed ? ' (atrasada)' : ''}` }, { label: '', render: (r) => btn('Alterar', () => editService(r.name, () => show('services'))) }] }, ['title', 'name', 'desc'], 'Buscar serviço')), tool('services', 'Abrir Serviços do Windows')),
    scheduled: () => panel('Tarefas agendadas', box(() => tc.advanced.get('scheduled'), (l) => searchTable({ rows: l, sort: 'name', columns: [{ key: 'name', label: 'Tarefa', render: (r) => h('div', null, h('b', null, r.name), h('div.muted.small', null, r.path), r.run ? h('code', null, r.run) : null) }, { key: 'author', label: 'Autor', render: (r) => r.author || '—' }, { key: 'state', label: 'Estado', render: (r) => TASK[r.state] ?? r.state }, { label: '', render: (r) => { const on = r.state === 'Disabled'; return btn(on ? 'Ativar' : 'Desativar', async () => { if (await change({ title: `${on ? 'Ativar' : 'Desativar'} a tarefa ${r.name}?`, text: r.path.startsWith('\\Microsoft\\') ? 'Esta tarefa faz parte do Windows ou de um produto Microsoft. Desativá-la pode afetar manutenção, atualizações ou segurança.' : 'A tarefa não é excluída. Programas podem deixar de se atualizar sem ela.', rows: [['Local', h('code', null, r.path)], ['Descrição', r.desc], ['Executa', r.run && h('code', null, r.run)]], admin: true, danger: !on, go: on ? 'Ativar' : 'Desativar', run: () => tc.advanced.task({ path: r.path, name: r.name, enabled: on }), done: 'Tarefa alterada.' })) show('scheduled'); }); } }] }, ['name', 'path', 'author', 'run'], 'Buscar tarefa')), tool('taskschd', 'Abrir Agendador de Tarefas')),
    power: () => box(() => tc.advanced.get('power'), (d) => [panel('Planos de energia', d.plans.map((p) => h('div.item.row.between', null, h('div', null, h('h3', null, p.name), h('code', null, p.id)), p.active ? badge('ok', 'Em uso') : btn('Ativar', async () => { if (await change({ title: `Usar o plano ${p.name}?`, text: 'Planos de desempenho consomem mais energia e aquecem mais. O plano atual fica guardado para reverter.', rows: [['Plano atual', d.plans.find((x) => x.active)?.name], ['Novo plano', p.name]], go: 'Ativar plano', run: () => tc.advanced.power(p.id), done: 'Plano de energia alterado.' })) show('power'); }))), h('div.row', { style: { 'margin-top': '.6rem' } }, tool('power', 'Opções de Energia'))),
      h('div', { style: { 'margin-top': 'var(--gap)' } }, panel('Placa de vídeo', dl([['Agendamento de GPU por hardware', d.hags === 2 ? 'Ativado' : d.hags === 1 ? 'Desativado' : 'Sem valor gravado: o Windows usa o padrão do driver']]), h('p.muted', { style: { margin: '.5rem 0' } }, 'Transfere parte do gerenciamento da memória de vídeo para a própria placa. O efeito varia por jogo e driver, e a mudança exige reiniciar.'), tool('graphics', 'Configurações de gráficos do Windows')))]),
    changes: () => panel('Alterações e backups', h('p.muted', { style: { 'margin-bottom': '.7rem' } }, 'Tudo o que o TECH CONTROL mudou no Windows, com o valor anterior guardado.'), changesList(null), btn('Abrir pasta de dados', () => act(tc.app.openData()), { ic: 'folder' })),
  };
  const show = (id) => { if (view.isConnected) view.replaceChildren(...[views[id]()].flat()); };
  const bar = tabs([['tools', 'Reparo e ferramentas'], ['services', 'Serviços'], ['scheduled', 'Tarefas agendadas'], ['power', 'Energia e GPU'], ['changes', 'Alterações e backups']], (id) => view.replaceChildren(...[views[id]()].flat()), tab);
  const off = subscribe('tasks', () => { for (const el of view.querySelectorAll('.item')) el.dispatchEvent(new Event('paint')); });
  return { destroy: off, el: h('div.stack.wide', null, pageHead('Avançado', 'Leia o risco e a consequência antes de cada operação. Em dúvida, não execute.'), bar, view) };
}
