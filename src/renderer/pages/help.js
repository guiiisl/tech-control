import { h, panel, pageHead, btn, dl, tool, whatsapp } from '../ui.js';
import { prefs } from '../state.js';
import { ACTIONS } from '../keys.js';

const FAQ = [
  ['Por que não vejo a temperatura do processador?', 'O Windows não oferece esse sensor na maioria dos computadores. O aplicativo mostra apenas o que consegue ler de verdade.'],
  ['Por que o Windows pede autorização de administrador?', 'Algumas leituras, como SMART e integridade do sistema, só são permitidas a administradores. O pedido aparece somente quando você inicia uma delas.'],
  ['Como desfaço uma alteração?', 'Abra Avançado e a aba Alterações e backups. Ajustes de mouse, inicialização, energia, tarefas, serviços e entradas de Registro têm o botão Reverter. Arquivos removidos do seu usuário ficam na Lixeira.'],
  ['Meus dados saem do computador?', 'Não. Tudo fica em um banco local. Os testes de rede apenas contatam o endereço indicado, e sites abrem no navegador quando você clica.'],
];

export function mount({ go }) {
  return { el: h('div.stack.wide', null, pageHead('Central de ajuda', 'Respostas rápidas, atalhos e contato.'),
    panel('Falar com o atendimento', h('p.big', null, prefs['support.number']), h('p.muted', { style: { margin: '.2rem 0 .8rem' } }, `Mensagem inicial: "${prefs['support.message']}"`), h('div.row', null, whatsapp('Abrir conversa no WhatsApp'), btn('Alterar contato', () => go('settings', { tab: 'support' })))),
    h('div.cols', null, panel('Dúvidas comuns', FAQ.map(([q, a]) => h('div.item', null, h('h3', null, q), h('p', null, a)))),
      h('div.stack.wide', null, panel('Atalhos de teclado', dl([...Object.entries(ACTIONS).filter(([k]) => prefs.shortcuts[k]).map(([k, n]) => [n, prefs.shortcuts[k]]), ['Fechar janela ou cancelar ação', 'Esc']]), h('div.row', { style: { 'margin-top': '.6rem' } }, btn('Editar atalhos', () => go('settings', { tab: 'shortcuts' })))),
        panel('Licenças e ativação legal', h('div.stack', null, h('p', null, h('b', null, 'Windows: '), 'use a licença que veio com o computador, vinculada à sua conta Microsoft, ou compre uma na Microsoft Store.'), h('p', null, h('b', null, 'Office: '), 'entre com a conta usada na compra. A assinatura e as instalações ficam na sua conta Microsoft.'), h('p', null, h('b', null, 'Softwares profissionais: '), 'compre do fabricante ou de revenda autorizada e guarde a nota e a chave.'), h('p.muted', null, 'Desconfie de chaves muito baratas e de ativadores: além de ilegais, eles costumam trazer vírus.'), h('div.row', null, tool('activation', 'Ver ativação do Windows'), whatsapp('Tirar dúvida sobre licença'))))))) };
}
