'use strict';
// Leituras reais neste Windows. Nenhuma altera o sistema.
const test = require('node:test');
const assert = require('node:assert/strict');
const { runPs } = require('../src/main/ps');

const opts = { concurrency: 4 };
test('leituras do Windows', opts, async (t) => {
  const run = (name, fn) => t.test(name, async (c) => { const r = await fn(); c.diagnostic(JSON.stringify(r).slice(0, 700)); });
  await Promise.all([
    run('parâmetro com aspas não vira comando', async () => {
      const v = `'; Write-Output 1; $(1+1) " &`;
      const r = await runPs('Out-Data @{v=$A.v}', { args: { v } });
      assert.equal(r.v, v);
      return r;
    }),
    run('erro do PowerShell chega legível', async () => {
      await assert.rejects(runPs("throw 'falhou aqui'"), /falhou aqui/);
      return 'ok';
    }),
    run('hardware', async () => { const r = await require('../src/main/modules/hardware').getHardware(true); assert.ok(r.cpu[0].name && r.ram.length && r.disks.length); return { gpu: r.gpu, usb: r.usb.length, per: r.peripherals.map((p) => [p.kind, p.name]), bt: r.bluetooth, prob: r.problems }; }),
    run('drivers', async () => { const r = await require('../src/main/modules/drivers').getDrivers(); assert.ok(r.devices.length); return r.devices.map((x) => [x.cls, x.name, x.id, x.version, x.marketing, x.provider]); }),
    run('discos', async () => { const r = await require('../src/main/modules/storage').getDisks(); assert.ok(r[0].partitions.length); return r; }),
    run('rede', async () => { const r = await require('../src/main/modules/network').getConfig(); assert.ok(r.length); return r.map((a) => [a.name, a.v4.length, a.gateway.length, a.dns.length, a.internet]); }),
    run('mouse', async () => (await require('../src/main/modules/gaming').getGaming()).tweaks.map((x) => [x.id, x.current])),
    run('programas', async () => { const r = await require('../src/main/modules/uninstaller').listApps(); assert.ok(r.length); return [r.length, r.slice(0, 3)]; }),
    run('inicialização', async () => (await require('../src/main/modules/optimization').getStartup()).map((s) => [s.name, s.enabled, s.scope])),
    run('estado geral', async () => { const r = await require('../src/main/modules/diagnostics').overview(); assert.ok(r.volumes.length); return r; }),
    ...['services', 'scheduled', 'power'].map((k) => run(k, async () => { const r = await require('../src/main/modules/advanced').getAdvanced(k); assert.ok(k === 'power' ? r.plans.some((p) => p.active) : r.length); return k === 'power' ? r : [r.length, r[0]]; })),
  ]);
});
