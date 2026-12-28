'use strict';
const { runPs, asArray } = require('../ps');
const { deviceError } = require('./findings');

const SCRIPT = String.raw`
$cv=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'; $os=Get-CimInstance Win32_OperatingSystem
$bb=Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$sig=@{}; Get-CimInstance Win32_PnPSignedDriver | ForEach-Object { if($_.DeviceID){ $sig[$_.DeviceID]=$_ } }
Out-Data @{
 os=@{name=$os.Caption;version=$cv.DisplayVersion;build=$cv.CurrentBuild;arch=$os.OSArchitecture}
 board=@{maker=$bb.Manufacturer;model=$bb.Product}
 cpu=(Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
 devices=@(Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -ne 0 -or $_.DeviceID -match '^(PCI|USB|HDAUDIO|ACPI)\\' } | ForEach-Object { $s=$sig[$_.DeviceID]; @{name=$_.Name;cls=$_.PNPClass;id=$_.DeviceID;hw=@($_.HardwareID);error=[int]$_.ConfigManagerErrorCode;maker=$_.Manufacturer;provider=$s.DriverProviderName;version=$s.DriverVersion;date=(To-Iso $s.DriverDate)} })
}`;

const LINKS = {
  nvidia: 'https://www.nvidia.com/Download/index.aspx',
  amd: 'https://www.amd.com/en/support',
  intel: 'https://www.intel.com/content/www/us/en/download-center/home.html',
  realtek: 'https://www.realtek.com/Download/Index?cate_id=194',
  catalog: 'https://www.catalog.update.microsoft.com/',
  asus: 'https://www.asus.com/support/',
  msi: 'https://www.msi.com/support/download',
  gigabyte: 'https://www.gigabyte.com/Support',
  asrock: 'https://www.asrock.com/support/index.asp',
};
const NAMES = { nvidia: 'NVIDIA', amd: 'AMD', intel: 'Intel', realtek: 'Realtek', asus: 'ASUS', msi: 'MSI', gigabyte: 'Gigabyte', asrock: 'ASRock' };
const VENDORS = { 'VEN_10DE': 'nvidia', 'VEN_1002': 'amd', 'VEN_1022': 'amd', 'VEN_8086': 'intel', 'VEN_10EC': 'realtek', 'VID_0BDA': 'realtek', 'VID_8087': 'intel', 'VID_0955': 'nvidia' };
const CLASSES = { Display: 'Vídeo', Net: 'Rede', MEDIA: 'Áudio', Bluetooth: 'Bluetooth', HDC: 'Controlador de disco', SCSIAdapter: 'Controlador de armazenamento', System: 'Chipset e sistema', USB: 'USB', Camera: 'Câmera' };

function boardVendor(maker = '') {
  if (/asustek|^asus/i.test(maker)) return 'asus';
  if (/micro-star|^msi/i.test(maker)) return 'msi';
  if (/gigabyte/i.test(maker)) return 'gigabyte';
  if (/asrock/i.test(maker)) return 'asrock';
  return null;
}

// Reduz o ID ao par fabricante+dispositivo, que é o que identifica o hardware no catálogo.
function shortId(hw = '') {
  const m = /^(\w+)\\.*?(VEN_\w+&DEV_\w+|VID_\w+&PID_\w+)/i.exec(hw);
  return m ? `${m[1]}\\${m[2]}`.toUpperCase() : null;
}

// NVIDIA publica 621.47; o Windows mostra 32.0.16.2147.
function nvidiaVersion(v = '') {
  const d = v.replace(/\D/g, '').slice(-5);
  return d.length === 5 ? `${d.slice(0, 3)}.${d.slice(3)}` : null;
}

function recommend(d, ctx) {
  const id = shortId(asArray(d.hw)[0] || d.id);
  const vendor = id ? VENDORS[id.split('\\')[1].split('&')[0]] ?? null : null;
  const board = ctx.boardVendor;
  const sys = `${ctx.os.name} ${ctx.os.version ?? ''}, ${ctx.os.arch}`;
  const links = [];
  const add = (key, label) => links.push({ label: label ?? `Site oficial ${NAMES[key]}`, url: LINKS[key] });
  let advice;
  let action = 'info';
  if (d.cls === 'Display' && vendor) {
    add(vendor);
    advice = `Baixe na ${NAMES[vendor]} o pacote para "${d.name}" e ${sys}.`;
  } else if (d.cls === 'System' && vendor === 'amd') {
    add('amd');
    advice = `Use o pacote de chipset da AMD para o processador "${ctx.cpu}" e a placa ${ctx.board.model}.`;
  } else if (['MEDIA', 'Net', 'Bluetooth', 'System'].includes(d.cls) && /^(PCI|HDAUDIO)/i.test(d.id) && board && vendor !== 'nvidia') {
    add(board, `Suporte ${NAMES[board]}`);
    advice = `Prefira o driver publicado pela ${NAMES[board]} para a placa ${ctx.board.model}: ele é validado para este modelo.`;
    if (vendor) add(vendor);
  } else if (vendor) {
    add(vendor);
    advice = `Procure o driver da ${NAMES[vendor]} para "${d.name}" e ${sys}.`;
  } else {
    advice = `Fabricante informado: ${d.maker || 'não identificado'}. Procure primeiro no site dele.`;
  }
  if (id) links.push({ label: 'Buscar este ID no catálogo da Microsoft', url: `${LINKS.catalog}Search.aspx?q=${encodeURIComponent(id)}` });
  if (d.error) {
    action = 'problem';
    const [why, fix] = deviceError(d.error);
    advice = `${why} ${fix} ${advice}`;
  } else if (/microsoft/i.test(d.provider || '')) {
    advice = `Funcionando com o driver incluído no Windows. Só troque se faltar algum recurso. ${advice}`;
  } else if (d.version) {
    advice = `Driver do fabricante instalado e sem erro. ${advice}`;
  }
  return { id, vendor, advice, links, action };
}

async function getDrivers() {
  const r = await runPs(SCRIPT);
  const ctx = { os: r.os, board: r.board, cpu: r.cpu, boardVendor: boardVendor(r.board.maker) };
  const seen = new Set();
  const devices = asArray(r.devices)
    .filter((d) => d.error || (CLASSES[d.cls] && !/^ACPI/i.test(d.id) && !/^USB\\ROOT_HUB/i.test(d.id)))
    // Componentes internos do processador com driver da Microsoft não têm o que baixar.
    .filter((d) => d.error || !['System', 'USB', 'HDC', 'SCSIAdapter'].includes(d.cls) || !/microsoft/i.test(d.provider || ''))
    .map((d) => ({ name: d.name || 'Dispositivo desconhecido', cls: CLASSES[d.cls] ?? 'Outros', error: d.error, maker: d.maker, provider: d.provider, version: d.version, date: d.date,
      marketing: /^PCI\\VEN_10DE/i.test(d.id) && d.cls === 'Display' ? nvidiaVersion(d.version) : null, ...recommend(d, ctx) }))
    .filter((d) => { const k = `${d.name}|${d.id}|${d.error}`; return seen.has(k) ? false : seen.add(k); })
    .sort((a, b) => (b.error ? 1 : 0) - (a.error ? 1 : 0) || a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
  return { ...ctx, boardLink: ctx.boardVendor ? { label: `Suporte ${NAMES[ctx.boardVendor]}`, url: LINKS[ctx.boardVendor] } : null, devices };
}

module.exports = { getDrivers, recommend, shortId, nvidiaVersion, boardVendor };
