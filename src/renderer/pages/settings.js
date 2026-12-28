import { h, panel, load, fmt, pageHead, btn, tabs, toast, table, act, dl, whatsapp } from '../ui.js';
import { prefs, setPref, meta, applyPrefs } from '../state.js';
import { MODULES } from '../modules.js';
import { ACTIONS, comboOf } from '../keys.js';
import { select, check, themePicker, appearance } from './personalization.js';

const confirmations = () => panel('Confirmações', check('confirm.exit', 'Confirmar antes de sair do aplicativo'), check('confirm.cancel', 'Confirmar antes de cancelar operações'), check('confirm.interrupt', 'Confirmar antes de interromper tarefas em andamento'),
  h('p.muted.small', null, 'Desativar uma confirmação executa a ação direto. Os avisos de risco e a autorização para excluir ou alterar o Windows continuam sempre ativos.'));

function general() {
  const info = h('div');
  const ops = h('div');
  const logs = h('div');
  load(info, tc.app.info, (i) => dl([['Criado por', 'Guilherme | GZN'], ['Versão', i.version], ['Electron', i.electron], ['Pasta de dados', h('code', null, i.dataDir)]]));
  load(ops, tc.history.operations, (l) => table({ rows: l, sort: 'ts', desc: true, empty: 'Nenhuma operação registrada.', columns: [{ key: 'ts', label: 'Quando', render: (r) => fmt.time(r.ts) }, { key: 'module', label: 'Módulo' }, { key: 'action', label: 'Operação' }, { key: 'status', label: 'Resultado' }] }));
  load(logs, tc.history.logs, (l) => table({ rows: l, sort: 'ts', desc: true, empty: 'Nenhum registro.', columns: [{ key: 'ts', label: 'Quando', render: (r) => fmt.time(r.ts) }, { key: 'level', label: 'Nível' }, { key: 'source', label: 'Origem' }, { key: 'message', label: 'Mensagem' }] }));
  return [panel('Inicialização e dados', select('startPage', 'Tela inicial', MODULES.filter((m) => !m.risk && !m.foot).map((m) => [m.id, m.name])), select('historyDays', 'Guardar histórico de uso por', [[1, '1 dia'], [7, '7 dias'], [30, '30 dias']], true)),
    panel('Sobre', info, h('div.row', { style: { 'margin-top': '.6rem' } }, btn('Abrir pasta de dados', () => act(tc.app.openData()), { ic: 'folder' }), btn('GitHub do autor', () => act(tc.links.open('https://github.com/guiiisl')), { ic: 'external' }))), panel('Histórico de operações', ops), panel('Logs', logs)];
}

function shortcuts() {
  const box = h('div');
  const save = async (next) => { try { await setPref('shortcuts', next); draw(); return true; } catch { toast('Combinação não aceita. Use Ctrl ou Alt com outra tecla, ou F1 a F12.', true); return false; } };
  const capture = (action, b) => {
    b.textContent = 'Pressione a combinação';
    b.dataset.capture = '1';
    const end = () => { b.removeEventListener('keydown', key); b.removeEventListener('blur', end); draw(); };
    const key = async (e) => {
      if (e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') { end(); return; }
      const c = comboOf(e);
      if (!c) return;
      if (meta.reserved.includes(c)) { toast(`${c} já é usado pelo Windows ou para editar texto.`, true); return; }
      const other = Object.entries(prefs.shortcuts).find(([a, x]) => x === c && a !== action);
      if (other) { toast(`${c} já abre "${ACTIONS[other[0]]}".`, true); return; }
      b.removeEventListener('blur', end);
      if (await save({ ...prefs.shortcuts, [action]: c })) toast('Atalho salvo.'); else end();
    };
    b.addEventListener('keydown', key);
    b.addEventListener('blur', end);
    b.focus();
  };
  const draw = () => box.replaceChildren(...Object.entries(ACTIONS).map(([a, name]) => h('div.field', null, h('span', null, name), h('div.row', null,
    btn(prefs.shortcuts[a] || 'Não definido', (e) => { if (!e.currentTarget.dataset.capture) capture(a, e.currentTarget); }, { title: `Alterar atalho de ${name}` }), prefs.shortcuts[a] ? h('button.link.small', { type: 'button', onclick: () => save({ ...prefs.shortcuts, [a]: '' }) }, 'Remover') : null))),
  h('div.field', null, h('span', null, 'Fechar janela ou cancelar ação'), h('span.muted', null, 'Esc (fixo)')));
  draw();
  return panel('Atalhos de teclado', h('p.muted', null, 'Clique em uma combinação e pressione a nova. Esc desiste.'), box, h('div.row', { style: { 'margin-top': '.8rem' } }, btn('Restaurar atalhos padrão', async () => { const r = await tc.settings.reset(['shortcuts']); if (r.ok) { applyPrefs(r.data); draw(); toast('Atalhos padrão restaurados.'); } })));
}

function support() {
  const num = h('input', { type: 'text', id: 's-num', value: prefs['support.number'], maxLength: 25 });
  const msg = h('textarea', { id: 's-msg', rows: 3, maxLength: 500 }, prefs['support.message']);
  const save = async () => {
    try { await setPref('support.number', num.value.trim()); } catch { toast('Número inválido. Informe DDD e número, por exemplo (85) 99434-4834.', true); num.focus(); return; }
    try { await setPref('support.message', msg.value.trim()); toast('Contato salvo.'); } catch { toast('A mensagem não pode ficar vazia.', true); msg.focus(); }
  };
  return panel('Contato pelo WhatsApp', h('div.field', null, h('label', { for: 's-num' }, 'Número com DDD'), num), h('div.field', null, h('label', { for: 's-msg' }, 'Mensagem inicial'), msg), h('div.row', { style: { 'margin-top': '.6rem' } }, btn('Salvar contato', save, { kind: 'main' }), whatsapp('Abrir no WhatsApp')));
}

const VIEWS = {
  general, shortcuts, support, confirmations,
  behavior: () => [panel('Atualização', select('refreshSec', 'Intervalo das leituras', [[1, '1 segundo'], [2, '2 segundos'], [5, '5 segundos'], [10, '10 segundos']], true), h('p.muted.small', null, 'Intervalos maiores usam menos processador.')), confirmations()],
  appearance: () => [panel('Tema', themePicker()), panel('Cores e texto', appearance())],
};

export function mount({ tab }) {
  const view = h('div.stack.wide');
  const bar = tabs([['general', 'Geral'], ['behavior', 'Comportamento'], ['shortcuts', 'Atalhos'], ['confirmations', 'Confirmações'], ['support', 'Atendimento'], ['appearance', 'Aparência']], (id) => view.replaceChildren(...[VIEWS[id]()].flat()), tab);
  return { el: h('div.stack.wide', null, pageHead('Configurações', 'As preferências são salvas neste computador assim que você muda.'), bar, view) };
}
