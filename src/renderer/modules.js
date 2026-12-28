// Ordem do menu e termos da busca rápida.
export const MODULES = [
  { id: 'overview', name: 'Visão geral', words: 'dashboard resumo alertas inicio' },
  { id: 'monitoring', name: 'Monitoramento', words: 'cpu gpu ram temperatura processos historico grafico' },
  { id: 'hardware', name: 'Hardware', words: 'processador placa mae memoria video usb perifericos bluetooth wifi audio' },
  { id: 'diagnostics', name: 'Diagnóstico', words: 'integridade eventos falhas relatorio sfc dism problemas' },
  { id: 'optimization', name: 'Otimização', words: 'limpeza temporarios inicializacao manutencao' },
  { id: 'gaming', name: 'Otimização para jogos', words: 'mouse dpi polling aceleracao mira regedit registro' },
  { id: 'network', name: 'Rede', words: 'ip gateway dns ping perda pacotes internet conexao' },
  { id: 'storage', name: 'Armazenamento', words: 'disco ssd hd smart particoes arquivos grandes pastas' },
  { id: 'drivers', name: 'Drivers', words: 'nvidia amd intel realtek driver download' },
  { id: 'uninstaller', name: 'Desinstalador de aplicativos', words: 'desinstalar programas residuos remover' },
  { id: 'personalization', name: 'Personalização', words: 'tema cor fonte densidade escuro claro' },
  { id: 'settings', name: 'Configurações', words: 'preferencias confirmacoes atalhos atendimento logs historico' },
  { id: 'advanced', name: 'Avançado', words: 'servicos tarefas agendadas energia winsock tcp ip redefinir reparo memoria', risk: true },
  { id: 'help', name: 'Central de ajuda', words: 'whatsapp contato suporte licenca ativacao', foot: true },
];

// Funções dentro dos módulos, também localizáveis pela busca.
export const FEATURES = [
  ['Processos em execução', 'monitoring', 'programas consumo recursos'], ['Histórico de uso', 'monitoring', 'ultima hora semana'],
  ['Integridade do Windows', 'diagnostics', 'sfc dism arquivos'], ['Relatórios de diagnóstico', 'diagnostics', 'exportar'],
  ['Programas de inicialização', 'optimization', 'iniciar com o windows startup'], ['Arquivos temporários', 'optimization', 'limpeza temp'],
  ['Medir taxa de polling do mouse', 'gaming', 'hz latencia'], ['Aceleração do ponteiro', 'gaming', 'precisao aprimorada'],
  ['Teste de ping', 'network', 'latencia perda'], ['Teste de conectividade', 'network', 'internet caiu'],
  ['Arquivos e pastas grandes', 'storage', 'espaco analise'], ['Dados SMART', 'storage', 'saude disco'],
  ['Temas', 'personalization', 'escuro noturno cores'], ['Confirmações', 'settings', 'sair cancelar', 'behavior'], ['Editar atalhos', 'settings', 'teclado', 'shortcuts'],
  ['Número do WhatsApp', 'settings', 'atendimento mensagem', 'support'], ['Histórico de operações e logs', 'settings', 'registro erros', 'general'],
  ['Serviços do Windows', 'advanced', 'services'], ['Tarefas agendadas', 'advanced', 'agendador'], ['Teste de memória', 'advanced', 'ram diagnostico'], ['Plano de energia', 'advanced', 'desempenho'], ['Alterações e backups', 'advanced', 'reverter desfazer restaurar', 'changes'],
];
