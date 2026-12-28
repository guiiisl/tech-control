'use strict';
const { runPs, asArray } = require('../ps');

const SCRIPT = String.raw`
$m=Get-Item 'HKCU:\Control Panel\Mouse'; $q=Try-Get { Get-Item 'HKLM:\SYSTEM\CurrentControlSet\Services\mouclass\Parameters' }
$hex={ param($v) if($v){ ($v | ForEach-Object { $_.ToString('X2') }) -join ' ' } else { $null } }
Out-Data @{
 MouseSensitivity=$m.GetValue('MouseSensitivity');MouseSpeed=$m.GetValue('MouseSpeed');MouseThreshold1=$m.GetValue('MouseThreshold1');MouseThreshold2=$m.GetValue('MouseThreshold2')
 SmoothMouseXCurve=(& $hex $m.GetValue('SmoothMouseXCurve'));SmoothMouseYCurve=(& $hex $m.GetValue('SmoothMouseYCurve'));MouseDataQueueSize=$(if($q){$q.GetValue('MouseDataQueueSize')})
 mice=@(Get-CimInstance Win32_PnPEntity -Filter "PNPClass='Mouse'" | ForEach-Object { @{name=$_.Name;maker=$_.Manufacturer;id=$_.DeviceID} })
}`;

const MOUSE = 'HKCU\\Control Panel\\Mouse';
// kind "real": efeito documentado. kind "unproven": circula em guias, sem benefício comprovado.
const TWEAKS = [
  { id: 'MouseSpeed', path: MOUSE, kind: 'real', name: 'Aceleração do ponteiro', target: '0', def: '1',
    what: 'É a opção "Aprimorar precisão do ponteiro". Em 1, o cursor anda mais quando você move o mouse mais rápido. Em 0, a distância depende só do movimento da mão.',
    benefit: 'Movimento previsível em jogos que usam o cursor do Windows.',
    limits: 'Jogos com entrada bruta (raw input) já ignoram esta opção; neles nada muda.',
    risk: 'Baixo. O ponteiro parece diferente na área de trabalho até você se acostumar.' },
  { id: 'MouseThreshold1', path: MOUSE, kind: 'real', name: 'Primeiro limite de aceleração', target: '0', def: '6',
    what: 'Velocidade de movimento que ativa a aceleração. Acompanha a opção anterior.',
    benefit: 'Nenhum isolado: mantém o conjunto coerente quando a aceleração está desligada.',
    limits: 'É ignorado quando a aceleração já está em 0.', risk: 'Baixo.' },
  { id: 'MouseThreshold2', path: MOUSE, kind: 'real', name: 'Segundo limite de aceleração', target: '0', def: '10',
    what: 'Segundo ponto de velocidade da aceleração. Acompanha as opções anteriores.',
    benefit: 'Nenhum isolado: mantém o conjunto coerente quando a aceleração está desligada.',
    limits: 'É ignorado quando a aceleração já está em 0.', risk: 'Baixo.' },
  { id: 'MouseSensitivity', path: MOUSE, kind: 'real', name: 'Velocidade do ponteiro', target: '10', def: '10',
    what: 'Posição do controle deslizante do Windows, de 1 a 20. O valor 10 é a sexta marca.',
    benefit: 'Em 10, com a aceleração desligada, cada contagem do mouse vale um pixel, sem salto nem perda.',
    limits: 'Jogos com raw input usam a sensibilidade do próprio jogo.', risk: 'Baixo. Muda a velocidade do cursor em todo o Windows.' },
  { id: 'SmoothMouseXCurve', path: MOUSE, kind: 'unproven', name: 'Curvas de suavização (X e Y)', target: null, def: null,
    what: 'Tabelas usadas pelo Windows somente quando a aceleração está ligada.',
    benefit: 'Sem benefício comprovado com a aceleração desligada, pois não são consultadas.',
    limits: 'Guias de "mira perfeita" costumam substituí-las por valores próprios.', risk: 'Médio. Valores errados deixam o ponteiro imprevisível se a aceleração voltar a ser usada.' },
  { id: 'MouseDataQueueSize', path: 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\mouclass\\Parameters', kind: 'unproven', name: 'Fila de dados do mouse', target: null, def: '100 (sem valor gravado)',
    what: 'Quantos movimentos o driver guarda enquanto o Windows não os lê.',
    benefit: 'Sem redução de latência comprovada: em uso normal a fila é esvaziada muito antes de encher.',
    limits: 'Só faria diferença com o sistema já travando.', risk: 'Alto. Valores baixos perdem movimentos, sobretudo em 1000 Hz ou mais.' },
];

async function getGaming() {
  const r = await runPs(SCRIPT);
  return { mice: asArray(r.mice), tweaks: TWEAKS.map((t) => ({ ...t, current: r[t.id] == null ? null : String(r[t.id]) })) };
}

module.exports = { getGaming, TWEAKS };
