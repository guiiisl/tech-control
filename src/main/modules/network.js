'use strict';
const { runPs, asArray } = require('../ps');

const CONFIG = String.raw`
$prof=@{}; Get-NetConnectionProfile -EA SilentlyContinue | ForEach-Object { $prof[[string]$_.InterfaceIndex]=$_ }
Out-Data @(Get-NetAdapter | Where-Object { $_.HardwareInterface -or $_.Status -eq 'Up' } | ForEach-Object { $i=$_.InterfaceIndex; $p=$prof[[string]$i]
 $ip=@(Get-NetIPAddress -InterfaceIndex $i -EA SilentlyContinue); $if4=Get-NetIPInterface -InterfaceIndex $i -AddressFamily IPv4 -EA SilentlyContinue
 @{index=$i;name=$_.Name;model=$_.InterfaceDescription;status="$($_.Status)";mac=$_.MacAddress;speed=$_.LinkSpeed;physical=[bool]$_.HardwareInterface
  v4=@($ip | Where-Object { "$($_.AddressFamily)" -eq 'IPv4' } | ForEach-Object { "$($_.IPAddress)/$($_.PrefixLength)" });v6=@($ip | Where-Object { "$($_.AddressFamily)" -eq 'IPv6' } | ForEach-Object { $_.IPAddress })
  gateway=@(Get-NetRoute -InterfaceIndex $i -DestinationPrefix '0.0.0.0/0' -EA SilentlyContinue | ForEach-Object { $_.NextHop })
  dns=@(Get-DnsClientServerAddress -InterfaceIndex $i -EA SilentlyContinue | ForEach-Object { $_.ServerAddresses })
  dhcp=("$($if4.Dhcp)" -eq 'Enabled');profile=$p.Name;internet=("$($p.IPv4Connectivity)" -eq 'Internet' -or "$($p.IPv6Connectivity)" -eq 'Internet')} })`;

const PING = String.raw`
$p=New-Object Net.NetworkInformation.Ping
$target=$A.host; $ipx=$null
if(-not [Net.IPAddress]::TryParse($target,[ref]$ipx)){ try { $list=[Net.Dns]::GetHostAddresses($target) } catch { throw "Não foi possível encontrar o endereço de $target." }; $ipx=@($list | Sort-Object { "$($_.AddressFamily)" -ne 'InterNetwork' })[0] }
for($n=1;$n -le $A.count;$n++){
 $r=Try-Get { $p.Send($ipx,2000) }
 Out-Data @{n=$n;ip="$ipx";ok=("$($r.Status)" -eq 'Success');ms=$(if("$($r.Status)" -eq 'Success'){$r.RoundtripTime}else{$null});status="$($r.Status)"}
 [Console]::Out.Flush(); if($n -lt $A.count){ Start-Sleep -Milliseconds 500 }
}`;

const STEP = String.raw`
$p=New-Object Net.NetworkInformation.Ping
function Ping3($h){ $ok=0;$ms=@(); 1..3 | ForEach-Object { $r=Try-Get { $p.Send($h,1500) }; if("$($r.Status)" -eq 'Success'){ $ok++; $ms+=$r.RoundtripTime } }; @{sent=3;ok=$ok;ms=$(if($ms){($ms | Measure-Object -Average).Average}else{$null})} }
$up=@(Get-NetAdapter | Where-Object Status -eq 'Up'); $gw=(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -EA SilentlyContinue | Sort-Object { $_.RouteMetric+$_.InterfaceMetric } | Select-Object -First 1).NextHop
$dns=Try-Get { $s=[Diagnostics.Stopwatch]::StartNew(); $a=[Net.Dns]::GetHostAddresses('www.msftconnecttest.com'); @{ok=($a.Count -gt 0);ms=$s.ElapsedMilliseconds} }
$web=Try-Get { $w=[Net.WebRequest]::Create('http://www.msftconnecttest.com/connecttest.txt'); $w.Timeout=6000; $r=$w.GetResponse(); $t=(New-Object IO.StreamReader($r.GetResponseStream())).ReadToEnd(); $r.Close(); $t -eq 'Microsoft Connect Test' }
Out-Data @{adapters=$up.Count;gateway=$gw;gw=$(if($gw){Ping3 $gw});inet=(Ping3 '1.1.1.1');dns=$dns;web=$web}`;

const HOST = /^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.:-]*[a-zA-Z0-9])?$/;

const getConfig = async () => asArray(await runPs(CONFIG)).map((a) => {
  for (const k of ['v4', 'v6', 'gateway', 'dns']) a[k] = [...new Set(asArray(a[k]))];
  return a;
}).sort((a, b) => (b.internet - a.internet) || (b.physical - a.physical));

// Do mais próximo ao mais distante: o primeiro passo que falha indica onde procurar.
function interpretTest(r) {
  const steps = [];
  const add = (title, ok, detail, fix) => steps.push({ title, ok, detail, fix: ok === true ? null : fix });
  add('Adaptador de rede', r.adapters > 0, r.adapters > 0 ? `${r.adapters} adaptador(es) conectado(s).` : 'Nenhum adaptador conectado.', 'Confira o cabo ou ligue o Wi-Fi.');
  if (!r.gateway) add('Roteador', false, 'Nenhum gateway configurado.', 'Reinicie o roteador e confira se o IP é obtido automaticamente.');
  else if (r.gw?.ok) add('Roteador', true, `${r.gateway} respondeu em ${Math.round(r.gw.ms)} ms.`);
  // Muitos roteadores ignoram ping: se a internet funciona, isso não é falha.
  else if (r.web || r.inet?.ok) add('Roteador', null, `${r.gateway} não responde a ping, mas o tráfego passa por ele.`, 'Nenhuma ação necessária.');
  else add('Roteador', false, `${r.gateway} não respondeu.`, 'Reinicie o roteador e confira o cabo ou o sinal Wi-Fi.');
  if (r.inet?.ok) add('Internet (1.1.1.1)', true, `${r.inet.ok} de ${r.inet.sent} respostas, média de ${Math.round(r.inet.ms)} ms.`);
  else if (r.web) add('Internet (1.1.1.1)', null, 'O ping foi bloqueado, mas a navegação funciona.', 'Nenhuma ação necessária.');
  else add('Internet (1.1.1.1)', false, 'Sem resposta.', 'Se o roteador respondeu, a falha está no provedor. Entre em contato com ele.');
  add('Resolução de nomes (DNS)', !!r.dns?.ok, r.dns?.ok ? `Nome resolvido em ${Math.round(r.dns.ms)} ms.` : 'O nome não foi resolvido.', 'Confira os servidores DNS do adaptador ou reinicie o roteador.');
  add('Navegação', !!r.web, r.web ? 'A página de teste da Microsoft respondeu corretamente.' : 'A página de teste não respondeu como esperado.', 'Verifique proxy, VPN, firewall ou uma página de login da rede.');
  const bad = steps.find((s) => s.ok === false);
  return { steps, ok: !bad, summary: bad ? `A falha começa em: ${bad.title}.` : 'A conexão está funcionando de ponta a ponta.' };
}

const testConnection = async ({ signal }) => interpretTest(await runPs(STEP, { signal, timeout: 60000 }));

function pingStats(replies) {
  const ok = replies.filter((r) => r.ok);
  const ms = ok.map((r) => r.ms);
  const jitter = ms.length > 1 ? ms.slice(1).reduce((a, v, i) => a + Math.abs(v - ms[i]), 0) / (ms.length - 1) : null;
  return { sent: replies.length, received: ok.length, loss: replies.length ? 100 * (1 - ok.length / replies.length) : 0,
    min: ms.length ? Math.min(...ms) : null, max: ms.length ? Math.max(...ms) : null, avg: ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null, jitter };
}

async function ping({ host, count }, { signal, report }) {
  const replies = [];
  await runPs(PING, { args: { host, count }, signal, timeout: 20000 + count * 3000, onLine: (r) => { replies.push(r); report({ replies: [...replies] }); } });
  return { host, ip: replies[0]?.ip, replies, stats: pingStats(replies) };
}

module.exports = { getConfig, testConnection, interpretTest, ping, pingStats, HOST };
