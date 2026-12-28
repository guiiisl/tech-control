'use strict';
// Regras puras: transformam dados lidos do Windows em achados explicados.
const DEVICE_ERRORS = {
  1: ['O dispositivo não está configurado corretamente.', 'Instale o driver oficial do fabricante.'],
  3: ['O driver pode estar corrompido ou falta memória.', 'Reinstale o driver do dispositivo.'],
  10: ['O dispositivo não conseguiu iniciar.', 'Atualize ou reinstale o driver. Se for um dispositivo virtual de um programa que você não usa mais, reinstale ou remova esse programa.'],
  12: ['Não há recursos livres suficientes para o dispositivo.', 'Desconecte dispositivos em conflito ou revise a BIOS/UEFI.'],
  14: ['O dispositivo precisa que o computador seja reiniciado.', 'Reinicie o Windows.'],
  18: ['Os drivers precisam ser reinstalados.', 'Reinstale o driver do fabricante.'],
  19: ['A configuração do dispositivo no Registro está incompleta ou danificada.', 'Desinstale o dispositivo no Gerenciador de Dispositivos e reinicie.'],
  21: ['O Windows está removendo o dispositivo.', 'Aguarde alguns segundos e atualize. Se persistir, reinicie.'],
  22: ['O dispositivo está desativado.', 'Se você precisa dele, ative-o no Gerenciador de Dispositivos.'],
  24: ['O dispositivo não está presente ou não funciona corretamente.', 'Verifique a conexão física e o driver.'],
  28: ['Não há driver instalado para este dispositivo.', 'Veja a página Drivers para encontrar a fonte oficial.'],
  31: ['O Windows não conseguiu carregar os drivers necessários.', 'Atualize o driver do dispositivo.'],
  32: ['O serviço deste driver está desativado.', 'Reinstale o driver do dispositivo.'],
  37: ['O driver falhou ao inicializar.', 'Reinstale o driver do fabricante.'],
  39: ['O driver está corrompido ou ausente.', 'Reinstale o driver do fabricante.'],
  43: ['O Windows parou o dispositivo porque ele relatou problemas.', 'Reconecte o dispositivo e atualize o driver. Se continuar, pode ser defeito de hardware.'],
  45: ['O dispositivo não está conectado no momento.', 'Reconecte-o, se precisar usá-lo.'],
  48: ['O driver foi bloqueado por problemas de compatibilidade conhecidos.', 'Procure uma versão mais nova no site do fabricante.'],
  52: ['O Windows não conseguiu verificar a assinatura digital do driver.', 'Use apenas o driver assinado oferecido pelo fabricante.'],
};

const deviceError = (code) => DEVICE_ERRORS[code] ?? [`O Windows relatou o código de problema ${code}.`, 'Consulte as propriedades do dispositivo no Gerenciador de Dispositivos.'];

// Eventos conhecidos: [provedor, id] → explicação. "hw" marca indício de falha de hardware.
const EVENTS = [
  ['Microsoft-Windows-Kernel-Power', 41, 'critical', 'O computador desligou sem encerrar o Windows', 'Aconteceu uma queda de energia, travamento, botão de energia pressionado ou falha da fonte. O evento não identifica a causa sozinho.', 'Se você não desligou à força, verifique cabo, tomada, fonte e temperatura. Repetições frequentes merecem teste de hardware.', true],
  ['EventLog', 6008, 'info', 'Desligamento anterior inesperado', 'Registro complementar de um desligamento que não passou pelo encerramento normal.', 'Veja se coincide com quedas de energia ou travamentos.'],
  ['Microsoft-Windows-WHEA-Logger', null, 'critical', 'Erro de hardware relatado pelo processador ou pelas placas', 'O Windows recebeu um erro diretamente do hardware (processador, memória ou PCI Express).', 'Desfaça overclock, confira temperaturas e faça o teste de memória. Persistindo, procure assistência.', true],
  ['disk', 7, 'critical', 'Setor defeituoso', 'O disco não conseguiu ler uma parte da superfície. É um sinal de desgaste físico, mesmo quando o Windows ainda classifica o disco como saudável.', 'Copie agora os arquivos importantes deste disco para outro. Depois leia os dados SMART em Armazenamento e planeje a troca.', true],
  ['disk', 153, 'warning', 'Operação de disco repetida', 'O disco demorou a responder e o Windows precisou tentar de novo. Pode ser cabo, energia ou desgaste do disco.', 'Faça backup, confira o cabo e a energia do disco e observe se continua.', true],
  ['disk', null, 'warning', 'Erro ao acessar um disco', 'O Windows teve problema para ler ou gravar em um disco.', 'Faça backup dos arquivos importantes e confira a saúde e o cabo do disco.', true],
  ['Ntfs', 55, 'critical', 'Estrutura de arquivos danificada em um volume', 'O sistema de arquivos encontrou inconsistências.', 'Faça backup e verifique erros do volume pelo Windows (Propriedades da unidade → Ferramentas).', true],
  ['Microsoft-Windows-WER-SystemErrorReporting', 1001, 'critical', 'O Windows reiniciou após uma tela azul', 'Ocorreu um erro grave do sistema, geralmente ligado a driver ou hardware.', 'Atualize drivers recentes e observe se o código se repete.', true],
  ['BugCheck', 1001, 'critical', 'O Windows reiniciou após uma tela azul', 'Ocorreu um erro grave do sistema, geralmente ligado a driver ou hardware.', 'Atualize drivers recentes e observe se o código se repete.', true],
  ['Display', 4101, 'warning', 'O driver de vídeo parou de responder e foi recuperado', 'A placa de vídeo demorou demais para responder.', 'Atualize o driver de vídeo e confira temperatura e overclock.', true],
  ['Service Control Manager', 7000, 'warning', 'Um serviço não conseguiu iniciar', 'Um programa ou componente tentou iniciar um serviço e falhou.', 'Identifique o serviço na mensagem. Se for de um programa que você usa, reinstale-o.'],
  ['Service Control Manager', 7009, 'info', 'Um serviço demorou demais para iniciar', 'O Windows esperou o tempo limite por um serviço.', 'Costuma ser passageiro. Só investigue se algum programa estiver falhando.'],
  ['Service Control Manager', 7031, 'warning', 'Um serviço foi encerrado inesperadamente', 'Um serviço fechou sozinho.', 'Se repetir, atualize ou reinstale o programa dono do serviço.'],
  ['Service Control Manager', 7034, 'warning', 'Um serviço foi encerrado inesperadamente', 'Um serviço fechou sozinho.', 'Se repetir, atualize ou reinstale o programa dono do serviço.'],
  ['Microsoft-Windows-DistributedCOM', null, 'info', 'Um componente do Windows não respondeu a tempo', 'Aviso comum em computadores saudáveis.', 'Normalmente não exige ação.'],
  ['Microsoft-Windows-WindowsUpdateClient', null, 'warning', 'Uma atualização do Windows falhou', 'O Windows Update não conseguiu instalar um item.', 'Abra o Windows Update e tente novamente.'],
];

function explainEvent(provider, id) {
  const e = EVENTS.find((x) => x[0].toLowerCase() === provider.toLowerCase() && (x[1] === null || x[1] === id));
  if (!e) return { severity: 'info', title: `${provider}, evento ${id}`, explanation: 'O TECH CONTROL não tem uma interpretação confirmada para este evento.', solution: 'Leia a mensagem original antes de qualquer ação.', hardware: false, known: false };
  return { severity: e[2], title: e[3], explanation: e[4], solution: e[5], hardware: !!e[6], known: true };
}

const gb = (b) => `${(b / 1073741824).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`;

function volumeFindings(volumes) {
  return volumes.filter((v) => v.size > 0 && v.letter).flatMap((v) => {
    const pct = (100 * v.free) / v.size;
    if (pct >= 10) return [];
    return [{
      severity: pct < 5 ? 'critical' : 'warning',
      title: `Pouco espaço na unidade ${v.letter}:`,
      explanation: `Restam ${gb(v.free)} (${pct.toFixed(1).replace('.', ',')}%) de ${gb(v.size)}.`,
      solution: 'Use a análise de arquivos grandes em Armazenamento para decidir o que mover ou excluir.',
      page: 'storage',
    }];
  });
}

function deviceFindings(devices) {
  return devices.filter((d) => d.error).map((d) => {
    const [explanation, solution] = deviceError(d.error);
    const off = d.error === 22 || d.error === 45;
    return { severity: off ? 'info' : 'warning', title: d.name || 'Dispositivo sem nome', explanation: `${explanation} (código ${d.error})`, solution, page: 'drivers' };
  });
}

function diskFindings(disks) {
  return disks.filter((d) => d.health && d.health !== 'Healthy').map((d) => ({
    severity: d.health === 'Unhealthy' ? 'critical' : 'warning',
    title: `O disco ${d.name} não está saudável`,
    explanation: `O Windows classifica a saúde como "${d.health === 'Unhealthy' ? 'não íntegro' : d.health === 'Warning' ? 'atenção' : 'desconhecida'}".`,
    solution: 'Faça backup dos arquivos importantes agora e planeje a troca do disco.',
    page: 'storage',
  }));
}

function eventFindings(groups) {
  return groups.map((g) => {
    const e = explainEvent(g.provider, g.id);
    return { ...e, title: g.disk != null ? `${e.title} no Disco ${g.disk}` : e.title, disk: g.disk ?? null, count: g.count, last: g.last, provider: g.provider, eventId: g.id, message: g.message };
  });
}

const ORDER = { critical: 0, warning: 1, info: 2, ok: 3 };
const bySeverity = (list) => [...list].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);

module.exports = { deviceError, explainEvent, volumeFindings, deviceFindings, diskFindings, eventFindings, bySeverity };
