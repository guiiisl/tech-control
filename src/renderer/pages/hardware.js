import { h, panel, load, fmt, pageHead, btn, dl, health, clean, badge, table } from '../ui.js';

const MEDIA = { SSD: 'SSD', HDD: 'HD', Unspecified: 'Tipo não informado', SCM: 'Memória de classe de armazenamento' };
const items = (list, render, empty) => (list.length ? list.map((x) => h('div.item', null, render(x))) : h('p.muted', null, empty));
const state = (e) => (e ? badge('warning', `Problema, código ${e}`) : badge('ok', 'Funcionando'));

function render(d) {
  const total = d.ram.reduce((a, m) => a + m.size, 0);
  return [
    d.problems.length ? panel('Dispositivos com problemas ou sem driver', items(d.problems, (p) => h('div.stack', null, h('h3', null, p.name || 'Dispositivo desconhecido'), h('p', null, `${p.why} (código ${p.error})`), h('p', null, h('b', null, 'O que fazer: '), p.fix), h('code', null, p.hw || p.id)))) : panel('Dispositivos com problemas ou sem driver', badge('ok', 'Nenhum dispositivo com problema')),
    h('div.cols', null,
      panel('Processador', d.cpu.map((c) => dl([['Modelo', c.name], ['Fabricante', { AuthenticAMD: 'AMD', GenuineIntel: 'Intel' }[c.maker] ?? c.maker], ['Núcleos', `${c.cores} físicos, ${c.threads} lógicos`], ['Frequência base informada', `${fmt.n(c.mhz)} MHz`], ['Soquete', c.socket], ['Cache L2 / L3', `${fmt.n(c.l2 / 1024, 1)} MB / ${fmt.n(c.l3 / 1024, 1)} MB`], ['Identificação', c.desc]]))),
      panel('Placa-mãe e sistema', dl([['Fabricante', clean(d.board.maker)], ['Modelo', clean(d.board.model)], ['Versão', clean(d.board.version)], ['BIOS/UEFI', `${d.bios.version} (${d.bios.maker})`], ['Data da BIOS', fmt.date(d.bios.date)], ['Windows', `${d.os.name} ${d.os.version ?? ''}`], ['Compilação', d.os.build], ['Arquitetura', d.os.arch]])),
      panel(`Memória RAM, ${fmt.bytes(total)}`, h('p.muted', null, d.system.slots ? `${d.ram.length} de ${d.system.slots} encaixes ocupados` : ''), items(d.ram, (m) => dl([['Encaixe', [m.slot, m.bank].filter(Boolean).join(', ')], ['Capacidade', `${fmt.bytes(m.size)} ${m.type ?? ''}`], ['Velocidade', `${m.clock ?? m.speed} MHz em uso, ${m.speed} MHz nominal`], ['Fabricante', clean(m.maker) ?? 'Não informado pelo módulo'], ['Código da peça', m.part]]), 'O Windows não informou os módulos.')),
      panel('Placa de vídeo', items(d.gpu, (g) => dl([['Modelo', g.name], ['Fabricante', g.maker], ['Memória', g.vram ? fmt.bytes(g.vram) : 'Não informada'], ['Resolução atual', g.w ? `${g.w} × ${g.h}, ${g.hz} Hz` : 'Sem monitor ativo'], ['Driver', `${g.driver}, de ${fmt.date(g.date)}`], ['Estado', state(g.error)]]), 'Nenhuma placa de vídeo encontrada.')),
      panel('SSDs e HDs', items(d.disks, (x) => dl([['Modelo', x.name], ['Tipo', `${MEDIA[x.media] ?? x.media}, ${x.bus}`], ['Capacidade', fmt.bytes(x.size)], ['Firmware', x.fw], ['Saúde', health(x.health)]]), 'Nenhum disco encontrado.')),
      panel('Adaptadores de rede', items(d.net, netCard, 'Nenhum adaptador com fio encontrado.')),
      panel('Wi-Fi', items(d.wifi, netCard, 'Nenhum adaptador Wi-Fi encontrado.')),
      panel('Bluetooth', items(d.bluetooth, (b) => dl([['Adaptador', b.name], ['Fabricante', b.maker], ['Identificação', h('code', null, b.hw || b.id)], ['Estado', state(b.error)]]), 'Nenhum adaptador Bluetooth encontrado.'),
        d.bluetoothPaired.length ? h('p.muted', null, `Dispositivos pareados: ${[...new Set(d.bluetoothPaired.map((b) => b.name))].join(', ')}`) : null),
      panel('Placas de áudio', items(d.audio, (a) => h('div.stack', { style: { gap: 0 } }, h('b', null, a.name), h('span.muted', null, a.maker)), 'Nenhum dispositivo de áudio encontrado.'))),
    panel('Periféricos', table({ rows: d.peripherals, sort: 'kind', columns: [{ key: 'kind', label: 'Tipo' }, { key: 'name', label: 'Nome' }, { key: 'maker', label: 'Fabricante' }, { key: 'hw', label: 'Identificação', render: (r) => h('code', null, r.hw || r.id) }] }),
      h('p.muted.small', null, 'Um único teclado ou mouse pode aparecer mais de uma vez, pois o Windows registra cada função separadamente.')),
    panel('Dispositivos USB', table({ rows: d.usb, sort: 'name', columns: [{ key: 'name', label: 'Nome' }, { key: 'maker', label: 'Fabricante' }, { key: 'hw', label: 'Identificação', render: (r) => h('code', null, r.hw || r.id) }, { key: 'error', label: 'Estado', render: (r) => state(r.error) }] })),
  ];
}
const netCard = (n) => dl([['Nome', n.name], ['Modelo', n.model], ['Estado', n.status === 'Up' ? badge('ok', `Conectado, ${n.speed}`) : badge('info', 'Desconectado')], ['Endereço MAC', n.mac], ['Driver', `${n.driver ?? ''} ${n.maker ? `(${n.maker})` : ''}`]]);

export function mount() {
  const box = h('div.stack.wide');
  const get = (r) => load(box, () => tc.hardware.get(r), render, 'Identificando o hardware…');
  get(false);
  return { el: h('div.stack.wide', null, pageHead('Hardware', 'O que está instalado e conectado, segundo o Windows.', btn('Atualizar', () => get(true), { ic: 'refresh' })), box), refresh: () => get(true) };
}
