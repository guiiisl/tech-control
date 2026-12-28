'use strict';
// Banco local. Usa o SQLite embutido no Node do Electron: nenhum módulo nativo para compilar.
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS operations (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, module TEXT NOT NULL,
  action TEXT NOT NULL, status TEXT NOT NULL, detail TEXT);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, level TEXT NOT NULL, source TEXT NOT NULL, message TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS backups (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, operation_id INTEGER REFERENCES operations(id),
  kind TEXT NOT NULL, target TEXT NOT NULL, payload TEXT, file_path TEXT, restored_at INTEGER);
CREATE TABLE IF NOT EXISTS uninstalls (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, app_name TEXT NOT NULL, publisher TEXT, version TEXT,
  status TEXT NOT NULL, leftovers TEXT);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, summary TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS metrics (ts INTEGER PRIMARY KEY, cpu REAL, gpu REAL, ram REAL, disk REAL);
CREATE TABLE IF NOT EXISTS temperatures (ts INTEGER NOT NULL, sensor TEXT NOT NULL, value REAL NOT NULL, PRIMARY KEY (ts, sensor));
`;

function openDatabase(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  const q = {
    getSettings: db.prepare('SELECT key, value FROM settings'),
    setSetting: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    delSetting: db.prepare('DELETE FROM settings WHERE key = ?'),
    addOp: db.prepare('INSERT INTO operations (ts, module, action, status, detail) VALUES (?, ?, ?, ?, ?)'),
    ops: db.prepare('SELECT * FROM operations ORDER BY id DESC LIMIT ?'),
    addLog: db.prepare('INSERT INTO logs (ts, level, source, message) VALUES (?, ?, ?, ?)'),
    logs: db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?'),
    addReport: db.prepare('INSERT INTO reports (ts, summary, data) VALUES (?, ?, ?)'),
    reports: db.prepare('SELECT id, ts, summary FROM reports ORDER BY id DESC LIMIT 50'),
    report: db.prepare('SELECT * FROM reports WHERE id = ?'),
    addMetric: db.prepare('INSERT OR REPLACE INTO metrics (ts, cpu, gpu, ram, disk) VALUES (?, ?, ?, ?, ?)'),
    addTemp: db.prepare('INSERT OR REPLACE INTO temperatures (ts, sensor, value) VALUES (?, ?, ?)'),
    metrics: db.prepare(`SELECT (ts / ?) * ? AS t, avg(cpu) cpu, avg(gpu) gpu, avg(ram) ram, avg(disk) disk
      FROM metrics WHERE ts >= ? GROUP BY 1 ORDER BY 1`),
    temps: db.prepare('SELECT (ts / ?) * ? AS t, sensor, avg(value) value FROM temperatures WHERE ts >= ? GROUP BY 1, 2 ORDER BY 1'),
    addBackup: db.prepare('INSERT INTO backups (ts, kind, target, payload, file_path) VALUES (?, ?, ?, ?, ?)'),
    delBackup: db.prepare('DELETE FROM backups WHERE id = ?'),
    backup: db.prepare('SELECT * FROM backups WHERE id = ?'),
    backups: db.prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 300'),
    restored: db.prepare('UPDATE backups SET restored_at = ? WHERE id = ?'),
    addUninstall: db.prepare('INSERT INTO uninstalls (ts, app_name, publisher, version, status, leftovers) VALUES (?, ?, ?, ?, ?, ?)'),
    setUninstall: db.prepare('UPDATE uninstalls SET status = ?, leftovers = ? WHERE id = ?'),
    uninstalls: db.prepare('SELECT * FROM uninstalls ORDER BY id DESC LIMIT 200'),
    pruneM: db.prepare('DELETE FROM metrics WHERE ts < ?'),
    pruneT: db.prepare('DELETE FROM temperatures WHERE ts < ?'),
    pruneL: db.prepare('DELETE FROM logs WHERE id <= (SELECT max(id) FROM logs) - 5000'),
  };
  const now = () => Date.now();
  const parsed = (b) => (b ? { ...b, payload: b.payload ? JSON.parse(b.payload) : null } : null);
  return {
    getSettings: () => q.getSettings.all(),
    setSetting: (k, v) => q.setSetting.run(k, JSON.stringify(v)),
    deleteSetting: (k) => q.delSetting.run(k),
    addOperation: (module, action, status, detail = null) =>
      Number(q.addOp.run(now(), module, action, status, detail && JSON.stringify(detail)).lastInsertRowid),
    operations: (limit = 200) => q.ops.all(limit),
    log: (level, source, message) => q.addLog.run(now(), level, source, String(message).slice(0, 4000)),
    logs: (limit = 300) => q.logs.all(limit),
    addReport: (summary, data) => Number(q.addReport.run(now(), summary, JSON.stringify(data)).lastInsertRowid),
    reports: () => q.reports.all(),
    report: (id) => { const r = q.report.get(id); return r ? { ...r, data: JSON.parse(r.data) } : null; },
    addBackup: (kind, target, payload, file = null) => Number(q.addBackup.run(now(), kind, target, JSON.stringify(payload), file).lastInsertRowid),
    deleteBackup: (id) => q.delBackup.run(id),
    backup: (id) => parsed(q.backup.get(id)),
    backups: () => q.backups.all().map(parsed),
    markRestored: (id) => q.restored.run(now(), id),
    addUninstall: (a, status) => Number(q.addUninstall.run(now(), a.name, a.publisher || null, a.version || null, status, null).lastInsertRowid),
    setUninstall: (id, status, items) => q.setUninstall.run(status, JSON.stringify(items), id),
    uninstalls: () => q.uninstalls.all().map((u) => ({ ...u, leftovers: u.leftovers ? JSON.parse(u.leftovers) : [] })),
    addMetric: (ts, m) => q.addMetric.run(ts, m.cpu, m.gpu, m.ram, m.disk),
    addTemperature: (ts, sensor, value) => q.addTemp.run(ts, sensor, value),
    history: (since, bucket) => ({ metrics: q.metrics.all(bucket, bucket, since), temps: q.temps.all(bucket, bucket, since) }),
    prune: (before) => { q.pruneM.run(before); q.pruneT.run(before); q.pruneL.run(); },
    close: () => db.close(),
  };
}

module.exports = { openDatabase };
