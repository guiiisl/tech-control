// Peças comuns às páginas que alteram o Windows: confirmação, execução e lista de reversões.
import { h, act, btn, confirm, dl, fmt, load, table, toast } from './ui.js';

// Explica, confirma e executa. Estas confirmações não podem ser desativadas nas Configurações.
export async function change({ title, rows, text, go, danger = false, admin = false, run, done }) {
  const yes = await confirm({ title, safe: 'Voltar', go, danger, body: [text && h('p', null, text), rows && h('div', { style: { 'margin-top': '.7rem' } }, dl(rows)),
    admin && h('p.muted', { style: { 'margin-top': '.7rem' } }, 'O Windows pedirá autorização de administrador em seguida.')].filter(Boolean) });
  if (!yes) return false;
  const r = await act(run());
  if (r) toast(r.unchanged ? 'O Windows já estava com este valor. Nada mudou.' : done);
  return !!r;
}

export function changesList(kinds, after) {
  const box = h('div');
  const get = () => load(box, tc.changes.list, (l) => table({
    rows: kinds ? l.filter((x) => kinds.includes(x.code)) : l, sort: 'ts', desc: true, empty: 'Nenhuma alteração feita pelo TECH CONTROL.',
    columns: [{ key: 'ts', label: 'Quando', render: (r) => fmt.time(r.ts) }, { key: 'kind', label: 'Tipo' }, { key: 'target', label: 'Item', render: (r) => h('b', null, r.target) }, { key: 'text', label: 'Alteração' },
      { label: '', render: (r) => (r.restoredAt ? `Revertida em ${fmt.time(r.restoredAt)}` : !r.revertible ? 'Só consulta' : btn('Reverter', async () => {
        const ok = await change({ title: 'Reverter esta alteração?', text: `${r.target}: o valor anterior guardado pelo TECH CONTROL será gravado de volta.`, rows: [['Alteração feita', `${r.text}, em ${fmt.time(r.ts)}`]], go: 'Reverter', run: () => tc.changes.revert(r.id), done: 'Alteração revertida.' });
        if (ok) { get(); after?.(); }
      })) }],
  }));
  get();
  return Object.assign(box, { refresh: get });
}
