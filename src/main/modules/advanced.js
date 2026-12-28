'use strict';
const { runPs, asArray } = require('../ps');

const SCRIPTS = {
  services: String.raw`Out-Data @(Get-CimInstance Win32_Service | ForEach-Object { @{name=$_.Name;title=$_.DisplayName;state=$_.State;start=$_.StartMode;delayed=$_.DelayedAutoStart;account=$_.StartName;desc=$_.Description} })`,
  scheduled: String.raw`Out-Data @(Get-ScheduledTask | ForEach-Object { @{name=$_.TaskName;path=$_.TaskPath;state="$($_.State)";author=$_.Author;desc=$_.Description;run=(@($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)".Trim() }) -join '; ')} })`,
  power: String.raw`$o=@(& "$env:SystemRoot\System32\powercfg.exe" /list | ForEach-Object { if($_ -match '([0-9a-f]{8}-[0-9a-f-]{27})\s+\((.+)\)\s*(\*)?'){ @{id=$matches[1];name=$matches[2];active=[bool]$matches[3]} } }); $g=Try-Get { (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers').HwSchMode }; Out-Data @{plans=$o;hags=$g}`,
};

async function getAdvanced(kind) {
  const r = await runPs(SCRIPTS[kind]);
  return kind === 'power' ? { ...r, plans: asArray(r.plans) } : asArray(r);
}

// Explicações mostradas antes de cada operação. A execução fica em repair.js e changes.js.
const OPERATIONS = [
  { id: 'sfc', group: 'Reparo do Windows', name: 'Reparar arquivos do sistema (SFC)', command: 'sfc /scannow', what: 'Compara os arquivos protegidos do Windows com os originais e substitui os danificados.', risk: 'Baixo. Personalizações feitas em arquivos do sistema são desfeitas.', effect: 'Leva de 5 a 30 minutos e pode pedir reinicialização. Não pode ser desfeito.' },
  { id: 'dism', group: 'Reparo do Windows', name: 'Reparar o repositório do Windows (DISM)', command: 'DISM /Online /Cleanup-Image /RestoreHealth', what: 'Corrige a origem usada pelo SFC, baixando componentes do Windows Update.', risk: 'Baixo. Usa internet.', effect: 'Pode demorar mais de 30 minutos. Não pode ser desfeito.' },
  { id: 'dns', group: 'Redefinições de rede', name: 'Limpar o cache de DNS', command: 'ipconfig /flushdns', what: 'Apaga os endereços memorizados. Eles são consultados de novo na próxima visita.', risk: 'Muito baixo.', effect: 'Sem efeito permanente.' },
  { id: 'winsock', group: 'Redefinições de rede', name: 'Redefinir o Winsock', command: 'netsh winsock reset', what: 'Restaura a camada que os programas usam para acessar a rede.', risk: 'Médio. VPNs, antivírus e filtros de rede podem precisar de reinstalação.', effect: 'Exige reiniciar. Não há reversão automática. As configurações atuais são salvas antes, para consulta.' },
  { id: 'tcpip', group: 'Redefinições de rede', name: 'Redefinir o TCP/IP', command: 'netsh int ip reset', what: 'Regrava as configurações de IP com os valores padrão.', risk: 'Médio. Perde IP fixo, gateway e DNS configurados à mão.', effect: 'Exige reiniciar. As configurações atuais são salvas antes, para consulta.' },
  { id: 'serviceEdit', group: 'Serviços e tarefas', name: 'Alterar serviços', command: 'Set-Service / Start-Service / Stop-Service', what: 'Inicia, para ou muda o tipo de inicialização de um serviço por vez.', risk: 'Alto. Parar o serviço errado afeta rede, áudio, segurança ou o próprio início do Windows.', effect: 'Reversível com o estado anterior registrado.' },
  { id: 'taskEdit', group: 'Serviços e tarefas', name: 'Ativar ou desativar tarefas agendadas', command: 'Enable-ScheduledTask / Disable-ScheduledTask', what: 'Liga ou desliga uma tarefa por vez, sem excluir.', risk: 'Médio. Programas podem deixar de se atualizar.', effect: 'Reversível.' },
  { id: 'powerEdit', group: 'Energia', name: 'Trocar o plano de energia', command: 'powercfg /setactive', what: 'Ativa outro plano já existente no computador.', risk: 'Baixo. Planos de desempenho consomem mais energia e aquecem mais.', effect: 'Reversível.' },
];

module.exports = { getAdvanced, OPERATIONS, KINDS: Object.keys(SCRIPTS) };
