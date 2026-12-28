// Converte um evento de teclado em texto, por exemplo "Ctrl+Shift+A".
export function comboOf(e) {
  if (e.getModifierState?.('AltGraph')) return null; // AltGr digita símbolos no teclado brasileiro.
  let k = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta', 'Dead', 'Unidentified', ' '].includes(k) || e.metaKey) return null;
  if (k === 'Escape') k = 'Esc';
  // Com Shift o número vira símbolo; usa a tecla física para manter a combinação estável.
  if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (/^Numpad\d$/.test(e.code)) k = e.code.slice(6);
  if (k.length === 1) k = k.toUpperCase();
  return `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${k}`;
}

export const ACTIONS = {
  overview: 'Visão geral', monitoring: 'Monitoramento', hardware: 'Hardware', diagnostics: 'Diagnóstico', optimization: 'Otimização', gaming: 'Otimização para jogos',
  network: 'Rede', storage: 'Armazenamento', drivers: 'Drivers', uninstaller: 'Desinstalador de aplicativos', personalization: 'Personalização', settings: 'Configurações',
  search: 'Busca rápida', refresh: 'Atualizar informações', advanced: 'Acessar Avançado, com aviso', help: 'Central de ajuda',
};
