'use strict';
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { runPs, runElevated, asArray, abortError } = require('../ps');

const DISKS = String.raw`
$lg=@{}; Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { $lg[$_.DeviceID.TrimEnd(':')]=$_ }
$bl=@{}; Get-CimInstance Win32_DiskDrive | ForEach-Object { $bl[[string]$_.Index]=$_.Status }
$parts=@(Get-Partition)
Out-Data @(Get-PhysicalDisk | Sort-Object { [int]$_.DeviceId } | ForEach-Object { $d=$_
 @{number=[int]$d.DeviceId;name=$d.FriendlyName;media="$($d.MediaType)";bus="$($d.BusType)";size=[double]$d.Size;health="$($d.HealthStatus)";status=$bl[[string]$d.DeviceId];serial="$($d.SerialNumber)".Trim();fw=$d.FirmwareVersion
  partitions=@($parts | Where-Object { [string]$_.DiskNumber -eq [string]$d.DeviceId } | ForEach-Object { $l=if([int][char]$_.DriveLetter){[string]$_.DriveLetter}else{$null}; $v=if($l){$lg[$l]}; @{number=$_.PartitionNumber;letter=$l;type="$($_.Type)";size=[double]$_.Size;fs=$v.FileSystem;label=$v.VolumeName;free=if($v){[double]$v.FreeSpace}else{$null};total=if($v){[double]$v.Size}else{$null}} }) }
})`;

const SMART = String.raw`
$pf=@(try { Get-CimInstance -Namespace root/wmi MSStorageDriver_FailurePredictStatus | ForEach-Object { @{id=$_.InstanceName;fail=[bool]$_.PredictFailure} } } catch { })
@{ predict=$pf
 disks=@(Get-PhysicalDisk | ForEach-Object { $r=Try-Get { $_ | Get-StorageReliabilityCounter }; @{number=[int]$_.DeviceId;name=$_.FriendlyName;temp=$r.Temperature;tempMax=$r.TemperatureMax;wear=$r.Wear;hours=$r.PowerOnHours;readErr=$r.ReadErrorsUncorrected;writeErr=$r.WriteErrorsUncorrected;cycles=$r.StartStopCycleCount} }) }`;

const getDisks = async () => asArray(await runPs(DISKS)).map((d) => ({ ...d, partitions: asArray(d.partitions) }));

async function getSmart(dir) {
  const r = await runElevated(SMART, dir, { timeout: 120000 });
  // Vários controladores devolvem temperatura 0 quando não informam o sensor.
  return { predict: asArray(r.predict), disks: asArray(r.disks).map((d) => ({ ...d, temp: d.temp > 0 ? d.temp : null, tempMax: d.tempMax > 0 ? d.tempMax : null })) };
}

function scanFolders(jobs, { signal, report }) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, '..', 'scan-worker.js'), { workerData: jobs });
    let done = false;
    const end = (fn) => { if (done) return; done = true; signal.removeEventListener('abort', abort); w.terminate(); fn(); };
    const abort = () => end(() => reject(abortError()));
    signal.addEventListener('abort', abort, { once: true });
    w.on('message', (m) => (m.progress ? report(m.progress) : end(() => resolve(m.result))));
    w.on('error', (e) => end(() => reject(e)));
    w.on('exit', () => end(() => reject(new Error('A análise terminou antes do esperado.'))));
  });
}

module.exports = { getDisks, getSmart, scanFolders };
