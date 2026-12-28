'use strict';
// Reparos e redefinições do Windows. Sem reversão automática: a saída do comando fica visível o tempo todo.
const fs = require('node:fs');
const path = require('node:path');
const { runPs } = require('../ps');

const run = (exe, args, encoding = '') => `${encoding}& "$env:SystemRoot\\System32\\${exe}" ${args} | ForEach-Object { $x="$_".Trim(); if($x){ Write-Text $x } }; @{code=$LASTEXITCODE}`;
const COMMANDS = {
  sfc: { script: run('sfc.exe', '/scannow', '[Console]::OutputEncoding=[Text.Encoding]::Unicode; ') },
  dism: { script: run('Dism.exe', '/Online /Cleanup-Image /RestoreHealth'), timeout: 3 * 3600000 },
  dns: { script: run('ipconfig.exe', '/flushdns') },
  winsock: { script: run('netsh.exe', 'winsock reset'), network: true, reboot: true },
  tcpip: { script: run('netsh.exe', 'int ip reset'), network: true, reboot: true },
};

async function saveNetwork({ db, backupDir, getConfig }) {
  const config = await getConfig();
  const text = await runPs('Out-Data @{text=((& "$env:SystemRoot\\System32\\ipconfig.exe" /all) -join [Environment]::NewLine)}');
  fs.mkdirSync(backupDir, { recursive: true });
  const file = path.join(backupDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-rede.txt`);
  const lines = config.map((a) => [`Adaptador: ${a.name} (${a.model})`, `  IP: ${a.v4.join(', ')}`, `  Gateway: ${a.gateway.join(', ')}`, `  DNS: ${a.dns.join(', ')}`, `  Automático (DHCP): ${a.dhcp ? 'sim' : 'não'}`].join('\r\n'));
  fs.writeFileSync(file, `\ufeffTECH CONTROL - configuração de rede em ${new Date().toLocaleString('pt-BR')}\r\n\r\n${lines.join('\r\n\r\n')}\r\n\r\n${text.text}`, 'utf8');
  db.addBackup('network', 'Configuração de rede', { adapters: config.map((a) => ({ name: a.name, v4: a.v4, gateway: a.gateway, dns: a.dns, dhcp: a.dhcp })) }, file);
  return file;
}

// O código de saída não basta: netsh e SFC podem concluir em parte. A mensagem manda ler a saída nesses casos.
function interpret(id, code, output) {
  if (code === 0) return { ok: true, reboot: !!COMMANDS[id].reboot, text: COMMANDS[id].reboot ? 'Concluído. Reinicie o Windows para a mudança valer.' : id === 'dns' ? 'O cache de DNS foi limpo.' : 'O comando terminou sem erro. Leia o resultado abaixo.', output };
  if (id === 'dism' && code === 3010) return { ok: true, reboot: true, text: 'Concluído. O Windows pede uma reinicialização.', output };
  return { ok: false, reboot: !!COMMANDS[id].reboot, text: `O comando terminou com o código ${code}. Parte da operação pode ter sido aplicada. Leia a saída abaixo.`, output };
}

async function execute(id, { elevated, report, saveNet }) {
  const c = COMMANDS[id];
  const file = c.network ? await saveNet() : null;
  const r = await elevated(c.script, null, { timeout: c.timeout, onText: (output) => report({ output }) });
  return { ...interpret(id, r.code, r.output), file };
}

module.exports = { COMMANDS, execute, saveNetwork, interpret };
