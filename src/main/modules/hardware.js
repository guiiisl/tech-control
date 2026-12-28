'use strict';
const { runPs, asArray } = require('../ps');
const { deviceError } = require('./findings');

const SYSTEM = String.raw`
$os=Get-CimInstance Win32_OperatingSystem; $cs=Get-CimInstance Win32_ComputerSystem
$cv=Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$bb=Get-CimInstance Win32_BaseBoard | Select-Object -First 1; $bios=Get-CimInstance Win32_BIOS | Select-Object -First 1
Out-Data @{
 os=@{name=$os.Caption;version=$cv.DisplayVersion;build="$($cv.CurrentBuild).$($cv.UBR)";arch=$os.OSArchitecture;boot=(To-Iso $os.LastBootUpTime)}
 system=@{maker=$cs.Manufacturer;model=$cs.Model;slots=(Try-Get { (Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum).Sum })}
 board=@{maker=$bb.Manufacturer;model=$bb.Product;version=$bb.Version}
 bios=@{maker=$bios.Manufacturer;version=$bios.SMBIOSBIOSVersion;date=(To-Iso $bios.ReleaseDate)}
 cpu=@(Get-CimInstance Win32_Processor | ForEach-Object { @{name=$_.Name.Trim();maker=$_.Manufacturer;cores=$_.NumberOfCores;threads=$_.NumberOfLogicalProcessors;mhz=$_.MaxClockSpeed;socket=$_.SocketDesignation;l2=$_.L2CacheSize;l3=$_.L3CacheSize;virt=$_.VirtualizationFirmwareEnabled;desc=$_.Description} })
 ram=@(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{maker=$_.Manufacturer;part="$($_.PartNumber)".Trim();size=[double]$_.Capacity;speed=$_.Speed;clock=$_.ConfiguredClockSpeed;slot=$_.DeviceLocator;bank=$_.BankLabel;type=$_.SMBIOSMemoryType} })
}`;

// AdapterRAM do WMI satura em 4 GB; o valor real está na chave da classe de vídeo.
const DEVICES = String.raw`
$vr=@{}; Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -EA SilentlyContinue | ForEach-Object { $p=Try-Get { Get-ItemProperty $_.PSPath }; if($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize'){ $vr[$p.DriverDesc]=[double]$p.'HardwareInformation.qwMemorySize' } }
Out-Data @{
 gpu=@(Get-CimInstance Win32_VideoController | ForEach-Object { @{name=$_.Name;maker=$_.AdapterCompatibility;driver=$_.DriverVersion;date=(To-Iso $_.DriverDate);id=$_.PNPDeviceID;vram=$vr[$_.Name];w=$_.CurrentHorizontalResolution;h=$_.CurrentVerticalResolution;hz=$_.CurrentRefreshRate;error=$_.ConfigManagerErrorCode} })
 audio=@(Get-CimInstance Win32_SoundDevice | ForEach-Object { @{name=$_.Name;maker=$_.Manufacturer;id=$_.PNPDeviceID;error=$_.ConfigManagerErrorCode} })
 disks=@(Try-Get { Get-PhysicalDisk | ForEach-Object { @{name=$_.FriendlyName;media="$($_.MediaType)";bus="$($_.BusType)";size=[double]$_.Size;health="$($_.HealthStatus)";fw=$_.FirmwareVersion} } })
 net=@(Try-Get { Get-NetAdapter -Physical | ForEach-Object { @{name=$_.Name;model=$_.InterfaceDescription;mac=$_.MacAddress;status="$($_.Status)";speed=$_.LinkSpeed;media="$($_.PhysicalMediaType)";driver=$_.DriverVersion;maker=$_.DriverProvider;id=$_.PnPDeviceID} } })
}`;

const PNP = String.raw`Out-Data @(Get-CimInstance Win32_PnPEntity | ForEach-Object { @{name=$_.Name;maker=$_.Manufacturer;cls=$_.PNPClass;id=$_.DeviceID;hw=@($_.HardwareID)[0];error=[int]$_.ConfigManagerErrorCode} })`;

const RAM_TYPES = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 34: 'DDR5', 27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 35: 'LPDDR5' };
const PERIPHERALS = { Keyboard: 'Teclado', Mouse: 'Mouse', Monitor: 'Monitor', Camera: 'Câmera', Image: 'Câmera ou scanner', PrintQueue: 'Impressora', Printer: 'Impressora' };
const VIRTUAL_PRINTERS = /Microsoft Print to PDF|XPS|OneNote|Fila de Impress|Root Print Queue|^Fax$/i;

function classify(pnp) {
  const usb = pnp.filter((d) => /^USB\\VID_/i.test(d.id) && !/&MI_/i.test(d.id));
  return {
    usb,
    bluetooth: pnp.filter((d) => d.cls === 'Bluetooth' && /^(USB|PCI)\\/i.test(d.id)),
    bluetoothPaired: pnp.filter((d) => d.cls === 'Bluetooth' && /^BTHENUM\\DEV_|^BTHLE\\DEV_/i.test(d.id)),
    peripherals: pnp.filter((d) => PERIPHERALS[d.cls] && !VIRTUAL_PRINTERS.test(d.name || '')).map((d) => ({ ...d, kind: PERIPHERALS[d.cls] })),
    problems: pnp.filter((d) => d.error).map((d) => { const [why, fix] = deviceError(d.error); return { ...d, why, fix }; }),
  };
}

let cache = null;
async function getHardware(refresh) {
  if (cache && !refresh) return cache;
  const [sys, dev, pnpRaw] = await Promise.all([runPs(SYSTEM), runPs(DEVICES), runPs(PNP)]);
  const net = asArray(dev.net);
  const wifi = net.filter((n) => /802\.11|wireless|wi-?fi/i.test(`${n.media} ${n.model}`));
  cache = {
    ...sys, cpu: asArray(sys.cpu),
    ram: asArray(sys.ram).map((m) => ({ ...m, type: RAM_TYPES[m.type] ?? null })),
    gpu: asArray(dev.gpu), audio: asArray(dev.audio), disks: asArray(dev.disks),
    net: net.filter((n) => !wifi.includes(n)), wifi,
    ...classify(asArray(pnpRaw)), at: Date.now(),
  };
  return cache;
}

module.exports = { getHardware, classify };
