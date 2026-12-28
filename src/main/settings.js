'use strict';
// Preferências: valores padrão e validação. Só chaves declaradas aqui podem ser gravadas.
const THEMES = ['claro', 'escuro', 'noturno', 'azul', 'verde', 'roxo', 'vermelho', 'laranja', 'ciano', 'rosa', 'cinza', 'dourado', 'petroleo'];
const PAGES = ['overview', 'monitoring', 'hardware', 'diagnostics', 'optimization', 'gaming', 'network', 'storage', 'drivers', 'uninstaller', 'personalization', 'settings', 'advanced'];
const DASHBOARD = ['cpu', 'gpu', 'ram', 'disk', 'alerts', 'temps', 'volumes', 'network', 'uptime'];

const DEFAULT_SHORTCUTS = {
  overview: 'Ctrl+1', monitoring: 'Ctrl+2', hardware: 'Ctrl+3', diagnostics: 'Ctrl+4', optimization: 'Ctrl+5',
  network: 'Ctrl+6', storage: 'Ctrl+7', drivers: 'Ctrl+8', personalization: 'Ctrl+9', settings: 'Ctrl+,',
  search: 'Ctrl+K', refresh: 'Ctrl+R', advanced: 'Ctrl+Shift+A', help: 'F1',
  gaming: '', uninstaller: '',
};

// Combinações usadas pelo Windows ou pela edição de texto.
const RESERVED = ['Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Alt+F4', 'Ctrl+Shift+Esc', 'Ctrl+Alt+Delete', 'Alt+Tab', 'Ctrl+Esc', 'Esc', 'Tab', 'Enter'];

const oneOf = (list) => (v) => list.includes(v);
const bool = (v) => typeof v === 'boolean';
const SHORTCUT = /^(?:(?:Ctrl|Alt)\+(?:Alt\+)?(?:Shift\+)?(?:[A-Z0-9]|[^\sA-Za-z0-9]|F(?:[1-9]|1[0-2]))|F(?:[1-9]|1[0-2]))$/;

function validShortcuts(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const used = new Set();
  for (const [action, combo] of Object.entries(v)) {
    if (!Object.hasOwn(DEFAULT_SHORTCUTS, action) || typeof combo !== 'string') return false;
    if (combo === '') continue;
    if (!SHORTCUT.test(combo) || RESERVED.includes(combo) || used.has(combo)) return false;
    used.add(combo);
  }
  return true;
}

const SPEC = {
  theme: ['claro', oneOf(THEMES)],
  accent: ['tema', oneOf(['tema', 'azul', 'verde', 'roxo', 'vermelho', 'laranja', 'ciano', 'rosa', 'dourado', 'petroleo'])],
  fontSize: ['media', oneOf(['pequena', 'media', 'grande', 'enorme'])],
  density: ['confortavel', oneOf(['confortavel', 'compacta'])],
  dashboard: [Object.fromEntries(DASHBOARD.map((k) => [k, true])),
    (v) => !!v && typeof v === 'object' && Object.entries(v).every(([k, x]) => DASHBOARD.includes(k) && bool(x))],
  sidebarHints: [true, bool],
  'chart.fill': [true, bool],
  'chart.grid': [true, bool],
  'chart.windowSec': [120, oneOf([60, 120, 300])],
  startPage: ['overview', oneOf(PAGES.filter((p) => p !== 'advanced'))],
  refreshSec: [2, oneOf([1, 2, 5, 10])],
  historyDays: [7, oneOf([1, 7, 30])],
  'confirm.exit': [true, bool],
  'confirm.cancel': [true, bool],
  'confirm.interrupt': [true, bool],
  shortcuts: [DEFAULT_SHORTCUTS, validShortcuts],
  'support.number': ['(85) 99434-4834', (v) => typeof v === 'string' && v.length <= 25 && /^[\d\s()+-]+$/.test(v) && [10, 11, 12, 13].includes(v.replace(/\D/g, '').length)],
  'support.message': ['Olá! Preciso de ajuda com o TECH CONTROL.', (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 500],
};

// Aceita número com ou sem o código do Brasil.
function whatsappUrl(number, message) {
  let digits = number.replace(/\D/g, '');
  if (digits.length <= 11) digits = `55${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function createSettings(db) {
  const values = Object.fromEntries(Object.entries(SPEC).map(([k, [d]]) => [k, structuredClone(d)]));
  for (const { key, value } of db.getSettings()) {
    if (!SPEC[key]) continue;
    try {
      const parsed = JSON.parse(value);
      if (!SPEC[key][1](parsed)) continue;
      const base = SPEC[key][0];
      values[key] = base && typeof base === 'object' ? { ...base, ...parsed } : parsed;
    } catch { /* valor corrompido: mantém o padrão */ }
  }
  return {
    all: () => structuredClone(values),
    get: (k) => values[k],
    set(key, value) {
      if (!Object.hasOwn(SPEC, key) || !SPEC[key][1](value)) throw new Error('Valor inválido para esta preferência.');
      values[key] = structuredClone(value);
      db.setSetting(key, value);
    },
    reset(keys) {
      for (const key of keys) {
        if (!Object.hasOwn(SPEC, key)) continue;
        values[key] = structuredClone(SPEC[key][0]);
        db.deleteSetting(key);
      }
    },
  };
}

module.exports = { createSettings, whatsappUrl, DEFAULT_SHORTCUTS, RESERVED, SPEC, PAGES, SHORTCUT };
