import { h, panel, pageHead, btn, toast } from '../ui.js';
import { prefs, setPref, applyPrefs } from '../state.js';

const THEMES = [['claro', 'Branco'], ['escuro', 'Preto'], ['noturno', 'Noturno'], ['azul', 'Azul'], ['verde', 'Verde'], ['roxo', 'Roxo'], ['vermelho', 'Vermelho'], ['laranja', 'Laranja'], ['ciano', 'Ciano'], ['rosa', 'Rosa'], ['cinza', 'Cinza'], ['dourado', 'Dourado'], ['petroleo', 'Petróleo']];
const save = (k, v) => setPref(k, v).catch((e) => toast(e.message, true));

export const select = (key, label, options, num) => {
  const s = h('select', { id: `f-${key}`, onchange: () => save(key, num ? Number(s.value) : s.value) }, options.map(([v, l]) => h('option', { value: v, selected: prefs[key] === v }, l)));
  return h('div.field', null, h('label', { for: `f-${key}` }, label), h('div', null, s));
};
export const check = (key, label, desc) => {
  const i = h('input', { type: 'checkbox', checked: prefs[key], onchange: () => save(key, i.checked) });
  return h('label.check', null, i, h('span', null, label, desc ? h('div.muted.small', null, desc) : null));
};

export function themePicker() {
  const box = h('div.themes');
  const draw = () => box.replaceChildren(...THEMES.map(([id, name]) => {
    const mini = h('div.mini', null, h('i'), h('b'));
    mini.dataset.theme = id;
    return h('button.theme', { type: 'button', 'aria-pressed': String(prefs.theme === id), onclick: async () => { await save('theme', id); draw(); box.querySelector('[aria-pressed="true"]')?.focus(); } }, mini, h('span', null, name));
  }));
  draw();
  return box;
}

export const appearance = () => [
  select('accent', 'Cor de destaque', [['tema', 'A do tema'], ['azul', 'Azul'], ['verde', 'Verde'], ['roxo', 'Roxo'], ['vermelho', 'Vermelho'], ['laranja', 'Laranja'], ['ciano', 'Ciano'], ['rosa', 'Rosa'], ['dourado', 'Dourado'], ['petroleo', 'Petróleo']]),
  select('fontSize', 'Tamanho da fonte', [['pequena', 'Pequena'], ['media', 'Média'], ['grande', 'Grande'], ['enorme', 'Muito grande']]),
  select('density', 'Densidade', [['confortavel', 'Confortável'], ['compacta', 'Compacta']]),
];

const CARDS = [['cpu', 'Uso da CPU'], ['gpu', 'Uso da GPU'], ['ram', 'Uso da memória'], ['disk', 'Atividade de disco'], ['alerts', 'Alertas'], ['volumes', 'Espaço nos discos'], ['temps', 'Temperaturas'], ['network', 'Internet'], ['uptime', 'Tempo de atividade']];

export function mount({ go }) {
  const el = h('div.stack.wide');
  const draw = () => el.replaceChildren(
    pageHead('Personalização', 'Cada mudança vale na hora e fica salva neste computador.', btn('Restaurar aparência padrão', async () => {
      const r = await tc.settings.reset(['theme', 'accent', 'fontSize', 'density', 'dashboard', 'sidebarHints', 'chart.fill', 'chart.grid', 'chart.windowSec']);
      if (r.ok) { applyPrefs(r.data); draw(); toast('Aparência padrão restaurada.'); } else toast(r.error, true);
    })),
    panel('Tema', themePicker()), panel('Cores e texto', appearance()),
    h('div.cols', null,
      panel('Mostrar na Visão geral', CARDS.map(([k, l]) => { const i = h('input', { type: 'checkbox', checked: prefs.dashboard[k], onchange: () => save('dashboard', { ...prefs.dashboard, [k]: i.checked }) }); return h('label.check', null, i, l); })),
      h('div.stack.wide', null, panel('Gráficos', check('chart.fill', 'Preencher a área sob a linha'), check('chart.grid', 'Mostrar linhas de grade'), select('chart.windowSec', 'Período ao vivo', [[60, '1 minuto'], [120, '2 minutos'], [300, '5 minutos']], true)),
        panel('Menu e atalhos', check('sidebarHints', 'Mostrar atalhos de teclado no menu'), btn('Editar atalhos', () => go('settings', { tab: 'shortcuts' }))))));
  draw();
  return { el };
}
