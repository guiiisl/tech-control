'use strict';
// Abre o aplicativo real com dados isolados e percorre a interface pelo protocolo de depuração.
// Uso: node test/e2e.js <grupo> <porta> <pasta-de-saida> [executavel]
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const [group, port, outDir, exe] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const data = fs.mkdtempSync(path.join(outDir, `perfil-${group}-`));
const temp = path.join(data, 'temp');
fs.mkdirSync(temp);
const env = { ...process.env, TEMP: temp, TMP: temp };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
let pass = 0;
const check = (ok, name) => { if (ok) pass++; else problems.push(name); console.log(`${ok ? 'ok  ' : 'FALHOU'} ${name}`); };

async function launch() {
  const args = [`--remote-debugging-port=${port}`, `--user-data-dir=${data}`];
  const child = exe ? spawn(exe, args, { stdio: 'ignore', env }) : spawn(require('electron'), [root, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env });
  child.stderr?.on('data', (d) => { const s = String(d); if (/Error|Exception/i.test(s) && !/DevTools|ssl|gpu|cache/i.test(s)) problems.push(`stderr: ${s.trim()}`); });
  child.done = new Promise((r) => child.on('exit', r));
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(200);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page' && t.url.startsWith('app://')); } catch { /* ainda abrindo */ }
  }
  if (!target) throw new Error('O aplicativo não abriu.');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const wait = new Map();
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (wait.has(d.id)) {
      const resolve = wait.get(d.id);
      wait.delete(d.id);
      if (typeof resolve === 'function') resolve(d);
    }
    if (d.method === 'Runtime.exceptionThrown') problems.push(`exceção: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`);
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') problems.push(`console: ${d.params.entry.text}`);
  });
  const cdp = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  await cdp('Page.enable');
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  const until = async (expr, name, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await js(`!!(${expr})`)) return true; await sleep(120); } check(false, `tempo esgotado: ${name}`); return false; };
  const VK = { Escape: 27, F1: 112, ',': 188 };
  const key = async (k, mod = 0, code) => { const p = { key: k, code: code ?? (/\d/.test(k) && k.length === 1 ? `Digit${k}` : undefined), modifiers: mod, windowsVirtualKeyCode: VK[k] ?? k.toUpperCase().charCodeAt(0) }; await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...p }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); await sleep(250); };
  const shot = async (name, full = true) => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(r.result.data, 'base64')); return full; };
  // O texto vai como argumento, nunca dentro do código executado.
  const CLICK = `function (text) {
    const b = [...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button')].find((x) => x.textContent.trim() === text);
    if (!b) return false;
    b.click();
    return true;
  }`;
  const click = async (text) => {
    const page = await cdp('Runtime.evaluate', { expression: 'globalThis' });
    const r = await cdp('Runtime.callFunctionOn', { objectId: page.result.result.objectId, functionDeclaration: CLICK, arguments: [{ value: text }], returnByValue: true });
    if (r.error || r.result.exceptionDetails) throw new Error(r.error?.message ?? r.result.exceptionDetails.exception?.description);
    return r.result.result.value;
  };
  const h1 = () => js(`document.querySelector('h1')?.textContent`);
  await until(`document.querySelector('h1')`, 'primeira tela');
  return { child, js, until, key, shot, click, h1, cdp, ws };
}

// Equivale ao clique no X da janela.
const pressX = (pid) => new Promise((r) => spawn('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).CloseMainWindow()`], { stdio: 'ignore' }).on('exit', r));

const settled = `!document.querySelector('#main .state .spin') && !document.querySelector('#main [aria-busy]')`;
const NOERR = `!document.querySelector('#main .state.error')`;
const overflow = `document.querySelector('#main').scrollWidth <= document.querySelector('#main').clientWidth + 1`;

const groups = {
  async paginas(a) {
    const pages = [['1', 'overview'], ['2', 'monitoring'], ['3', 'hardware'], ['4', 'diagnostics'], ['5', 'optimization'], ['6', 'network'], ['7', 'storage'], ['8', 'drivers'], ['9', 'personalization'], [',', 'settings']];
    await sleep(6000);
    for (const [k, id] of pages) {
      await a.key(k, 2);
      await a.until(`document.querySelector('.nav-item[aria-current]')`, id);
      await a.until(settled, `${id} carregou`);
      check(await a.js(NOERR), `${id} sem erro (Ctrl+${k})`);
      check(await a.js(overflow), `${id} sem rolagem horizontal`);
      await sleep(300);
      await a.shot(id);
    }
    for (const name of ['Otimização para jogos', 'Desinstalador de aplicativos']) {
      await a.js(`document.querySelector('.nav-item[title="${name}"]').click()`);
      await a.until(`document.querySelector('h1').textContent===${JSON.stringify(name)}`, name);
      await a.until(settled, name);
      check(await a.js(NOERR), name);
      await a.shot(name.split(' ')[0] + name.length);
    }
    await a.key('F1');
    check(await a.h1() === 'Central de ajuda', 'F1 abre a ajuda');
    await a.shot('help');
  },
  async funcoes(a) {
    // Isolamento
    check(await a.js(`typeof require==='undefined' && typeof process==='undefined'`), 'interface sem Node');
    check((await a.js(`tc.links.open('https://evil.example/')`)).ok === false, 'link não permitido é recusado');
    check((await a.js(`tc.tools.open('cmd')`)).ok === false, 'ferramenta desconhecida é recusada');
    check((await a.js(`tc.settings.set({key:'theme',value:'x'})`)).ok === false, 'preferência inválida é recusada');
    check((await a.js(`tc.storage.reveal('C:\\\\Windows')`)).ok === false, 'caminho não analisado é recusado');
    // Avançado com aviso
    await a.key('A', 10, 'KeyA');
    check(await a.js(`document.querySelector('dialog[open] h2')?.textContent.includes('Avançado')`), 'Avançado avisa antes');
    await a.key('Escape');
    check(await a.h1() !== 'Avançado', 'Esc no aviso não entra');
    await a.key('A', 10, 'KeyA');
    await a.until(`[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent==='Entendi, entrar')`, 'aviso do Avançado');
    await a.click('Entendi, entrar');
    await a.until(`document.querySelector('h1').textContent==='Avançado'`, 'Avançado');
    for (const t of ['Serviços', 'Tarefas agendadas', 'Energia e GPU', 'Alterações e backups', 'Reparo e ferramentas']) { await a.click(t); await a.until(settled, t); check(await a.js(NOERR), `Avançado: ${t}`); if (t !== 'Tarefas agendadas') await a.shot(`avancado-${t.split(' ')[0]}`); }
    await a.click('Executar');
    check(await a.js(`document.querySelector('dialog[open]')?.textContent.includes('sfc /scannow')`), 'reparo explica o comando antes');
    await a.shot('avancado-confirmacao');
    await a.key('Escape');
    await sleep(300);
    check((await a.js('tc.tasks.list()')).data.length === 0, 'Esc na confirmação não executa');
    // Busca
    await a.key('k', 2, 'KeyK');
    await a.js(`(()=>{const i=document.querySelector('dialog.search input'); i.value='atalho'; i.dispatchEvent(new Event('input'))})()`);
    await a.shot('busca');
    await a.key('Enter');
    await sleep(400);
    check(await a.js(`document.querySelector('.tabs [aria-selected="true"]')?.textContent==='Atalhos'`), 'busca leva à aba certa');
    // Edição de atalho
    await a.js(`document.querySelector('button[title="Alterar atalho de Rede"]').click()`);
    await a.key('1', 2);
    check(await a.js(`document.querySelector('.toast.error')?.textContent.includes('já abre')`), 'conflito de atalho é avisado');
    await a.key('j', 2, 'KeyJ');
    await a.key('j', 2, 'KeyJ');
    await a.until(`document.querySelector('h1').textContent==='Rede'`, 'novo atalho abre Rede');
  },
  // Telas das alterações. Confirma só a limpeza de um arquivo criado aqui; nas demais, abre e volta.
  async alteracoes(a) {
    const old = path.join(temp, 'tc-e2e-descartavel.txt');
    const fresh = path.join(temp, 'tc-e2e-recente.txt');
    fs.writeFileSync(old, 'teste do TECH CONTROL');
    fs.writeFileSync(fresh, 'recente');
    await new Promise((r) => spawn('powershell.exe', ['-NoProfile', '-Command', "$i=Get-Item -LiteralPath $env:TC_FILE; $i.CreationTime=(Get-Date).AddDays(-5); $i.LastWriteTime=(Get-Date).AddDays(-5)"], { env: { ...process.env, TC_FILE: old }, stdio: 'ignore' }).on('exit', r));
    for (const [e, n] of [["tc.advanced.run('format')", 'operação desconhecida'], ["tc.optimization.clean(['C:\\\\'])", 'limpeza por caminho'], ["tc.optimization.cleanPlan(['x'])", 'grupo desconhecido'], ["tc.uninstaller.remove([0])", 'resíduo sem análise'], ["tc.gaming.set({id:'MouseDataQueueSize',action:'apply'})", 'ajuste não comprovado'], ["tc.advanced.service({name:'RpcSs',state:'Stopped',mode:null})", 'serviço essencial']]) check((await a.js(e)).ok === false, `recusa ${n}`);
    const open = `document.querySelector('dialog[open]')`;
    await a.key('5', 2);
    await a.until(settled, 'otimização');
    await a.click('Analisar temporários');
    await sleep(200);
    await a.until(settled, 'temporários', 60000);
    check(await a.js(`![...document.querySelectorAll('#main input[type=checkbox]')].some(x=>x.checked)`), 'nenhum grupo pré-selecionado');
    await a.js(`document.querySelector('input[aria-label="Temporários do seu usuário"]').click()`);
    await a.click('Ver itens e limpar');
    await a.until(open, 'lista de itens');
    check(await a.js(`${open}.textContent.includes('tc-e2e-descartavel.txt') && !${open}.textContent.includes('tc-e2e-recente.txt')`), 'lista o antigo e omite o recente');
    check(await a.js(`![...${open}.querySelectorAll('input')].some(x=>x.checked)`), 'nenhum item pré-selecionado');
    await a.shot('limpeza-itens');
    await a.js(`[...${open}.querySelectorAll('label.pick')].find(l=>l.textContent.includes('tc-e2e-descartavel.txt')).click()`);
    await a.click('Limpar selecionados');
    await a.until(`${open}?.textContent.includes('para a Lixeira. O espaço')`, 'confirmação da limpeza');
    await a.click('Limpar');
    await a.until(`${open}?.textContent.includes('Limpeza concluída')`, 'resultado da limpeza');
    await a.shot('limpeza-resultado');
    check(!fs.existsSync(old) && fs.existsSync(fresh), 'só o item marcado saiu da pasta');
    await a.click('Entendi');
    await a.until(settled, 'nova análise', 60000);
    // Inicialização: abre a confirmação e volta.
    const row = `[...document.querySelectorAll('#main tbody button')].find(b=>b.textContent==='Desativar'||b.textContent==='Ativar')`;
    if (await a.js(`!!${row}`)) { await a.js(`${row}.click()`); check(await a.js(`!!${open} && ${open}.querySelector('.row .btn').textContent==='Voltar'`), 'inicialização pede confirmação'); await a.shot('inicializacao'); await a.key('Escape'); }
    // Jogos
    await a.js(`document.querySelector('.nav-item[title="Otimização para jogos"]').click()`);
    await a.until(`document.querySelector('h1').textContent==='Otimização para jogos'`, 'jogos');
    await a.until(settled, 'jogos');
    await a.js(`[...document.querySelectorAll('#main button')].find(b=>(b.textContent==='Aplicar'||b.textContent==='Restaurar padrão')&&!b.disabled)?.click()`);
    check(await a.js(`${open}?.textContent.includes('Novo valor')`), 'ajuste de mouse mostra valor atual e novo');
    await a.shot('mouse-confirmacao');
    await a.key('Escape');
    // Desinstalador
    await a.js(`document.querySelector('.nav-item[title="Desinstalador de aplicativos"]').click()`);
    await a.until(`document.querySelector('h1').textContent==='Desinstalador de aplicativos'`, 'desinstalador');
    await a.until(settled, 'desinstalador');
    await a.js(`[...document.querySelectorAll('#main tbody button')].find(b=>b.textContent==='Desinstalar').click()`);
    check(await a.js(`${open}?.textContent.includes('desinstalador original')`), 'desinstalação pede confirmação');
    await a.shot('desinstalar-confirmacao');
    await a.key('Escape');
    // Serviço
    await a.key('A', 10, 'KeyA');
    await a.until(`[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent==='Entendi, entrar')`, 'aviso do Avançado');
    await a.click('Entendi, entrar');
    await a.until(`document.querySelector('h1').textContent==='Avançado'`, 'avançado');
    await a.click('Serviços');
    await a.until(`document.querySelectorAll('#main tbody tr').length>20`, 'serviços');
    await a.js(`[...document.querySelectorAll('#main tbody tr')].find(r=>r.querySelector('.muted.small')?.textContent==='Spooler').querySelector('button').click()`);
    await a.until(`${open}?.querySelectorAll('select').length===2`, 'edição de serviço');
    await a.shot('servico');
    await a.key('Escape');
    await sleep(300);
    check((await a.js('tc.changes.list()')).data.length === 0, 'nada foi alterado ao voltar das confirmações');
    check((await a.js('tc.history.operations()')).data.some((o) => o.action === 'Limpeza de temporários' && o.status === 'concluída'), 'limpeza registrada no histórico');
  },
  async testes(a) {
    await a.key('6', 2);
    await a.until(settled, 'rede');
    await a.click('Testar conexão');
    await sleep(300);
    await a.until(settled, 'teste de conectividade', 60000);
    check(await a.js(`document.querySelectorAll('.finding').length===5`), 'teste de conectividade mostra 5 etapas');
    await a.js(`document.querySelector('input[aria-label="Endereço ou site"]').value='127.0.0.1'`);
    await a.js(`document.querySelector('select[aria-label="Quantidade de pacotes"]').value='4'`);
    await a.click('Iniciar ping');
    await a.until(`document.querySelector('.stats')`, 'ping');
    check(await a.js(`document.querySelector('.stats .big').textContent==='0%'`), 'ping local sem perda');
    await a.shot('rede-testes');
    await a.js(`document.querySelector('input[aria-label="Endereço ou site"]').value='nome-que-nao-existe.invalid'`);
    await a.click('Iniciar ping');
    await a.until(`document.querySelector('#main').textContent.includes('Não foi possível encontrar o endereço')`, 'erro de DNS com acentos corretos');
    // Diagnóstico
    await a.key('4', 2);
    await a.click('Iniciar diagnóstico');
    await sleep(300);
    await a.until(settled, 'diagnóstico', 60000);
    check(await a.js(`document.querySelectorAll('#main .panel').length>=8`), 'diagnóstico mostra seções');
    await a.shot('diagnostico-resultado');
    const rep = (await a.js(`tc.reports.list()`)).data;
    check(rep.length === 1, 'relatório salvo no SQLite');
    // Temporários
    await a.key('5', 2);
    await a.click('Analisar temporários');
    await sleep(200);
    await a.until(settled, 'temporários', 60000);
    check(await a.js(`document.querySelector('#main').textContent.includes('Nada foi excluído')`), 'análise de temporários');
    await a.shot('temporarios');
    // Processos e histórico
    await a.key('2', 2);
    await a.click('Processos');
    await a.until(`document.querySelectorAll('tbody tr').length>20`, 'processos');
    await a.shot('processos');
    await a.click('Histórico');
    await a.until(settled, 'histórico');
    check(await a.js(NOERR), 'histórico sem erro');
    await a.shot('historico');
  },
  async confirmacoes(a) {
    const close = () => pressX(a.child.pid);
    await close();
    await a.until(`document.querySelector('dialog[open]')`, 'aviso de saída');
    check(await a.js(`[...document.querySelectorAll('dialog[open] button')].map(b=>b.textContent).join('|')==='Continuar usando|Sair do programa'`), 'botões de saída conforme pedido');
    await a.shot('saida');
    await sleep(3000);
    await a.click('Continuar usando');
    check(await a.js(`!document.querySelector('dialog[open]')`), 'continuar usando mantém aberto');
    // Análise longa, cancelamento e interrupção
    await a.key('7', 2);
    await a.until(settled, 'armazenamento');
    await a.js(`document.querySelector('select[aria-label="Unidade"]').value='C:\\\\'`);
    await a.click('Analisar unidade');
    await a.until(`document.querySelector('#taskbar .t')`, 'barra de operação');
    await sleep(1200);
    await a.key('Escape');
    check(await a.js(`[...document.querySelectorAll('dialog[open] button')].map(b=>b.textContent).join('|')==='Continuar operação|Cancelar operação'`), 'botões de cancelamento conforme pedido');
    await a.shot('cancelamento');
    await a.click('Continuar operação');
    check(await a.js(`!!document.querySelector('#taskbar .t')`), 'continuar mantém a operação');
    await a.js(`tc.settings.set({key:'confirm.exit',value:false})`);
    await close();
    await a.until(`document.querySelector('dialog[open]')`, 'interrupção avisa mesmo sem confirmação de saída');
    check(await a.js(`document.querySelector('dialog[open]').textContent.includes('operação em andamento')`), 'aviso cita a operação');
    await a.click('Continuar usando');
    await a.key('Escape');
    await a.click('Cancelar operação');
    await a.until(`!document.querySelector('#taskbar .t')`, 'operação cancelada');
    check((await a.js(`tc.history.operations()`)).data[0].status === 'cancelada', 'cancelamento no histórico');
  },
  async temas(a) {
    const close = () => pressX(a.child.pid);
    await a.js(`tc.settings.set({key:'confirm.exit',value:false})`);
    await a.key('9', 2);
    for (const t of ['escuro', 'noturno', 'petroleo', 'dourado']) {
      await a.js(`[...document.querySelectorAll('.theme')].find(b=>b.firstChild.dataset.theme==='${t}').click()`);
      await sleep(250);
      await a.key('1', 2);
      await a.until(settled, 'visão geral');
      await sleep(400);
      await a.shot(`tema-${t}`);
      await a.key('9', 2);
    }
    await a.cdp('Emulation.setDeviceMetricsOverride', { width: 900, height: 640, deviceScaleFactor: 1, mobile: false });
    for (const k of ['1', '7', '3']) { await a.key(k, 2); await a.until(settled, 'janela pequena'); check(await a.js(overflow), `janela pequena sem corte (Ctrl+${k})`); if (k === '1') await a.shot('janela-pequena'); }
    await a.cdp('Emulation.clearDeviceMetricsOverride');
    // Sem operação e com a confirmação de saída desativada, fecha direto.
    await close();
    check(await Promise.race([a.child.done.then(() => true), sleep(8000).then(() => false)]), 'sem confirmação, fecha direto');
    const b = await launch();
    check(await b.js(`document.documentElement.dataset.theme`) === 'dourado', 'tema mantido entre sessões');
    check((await b.js(`tc.settings.all()`)).data.values['confirm.exit'] === false, 'confirmação mantida entre sessões');
    check((await b.js(`tc.monitor.history(1)`)).data.metrics.length > 0, 'histórico gravado entre sessões');
    return b;
  },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  let a = await launch();
  const guard = setTimeout(() => { problems.push('limite de tempo'); a.child.kill(); process.exit(1); }, 100000);
  try { a = (await groups[group](a)) ?? a; } catch (e) { problems.push(`erro: ${e.message}`); }
  a.js('tc.app.quit()').catch(() => {});
  if (!await Promise.race([a.child.done.then(() => true), sleep(8000).then(() => false)])) { problems.push('não encerrou sozinho'); a.child.kill(); }
  clearTimeout(guard);
  console.log(`\n${group}: ${pass} ok, ${problems.length} problema(s)`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(problems.length ? 1 : 0);
})();
