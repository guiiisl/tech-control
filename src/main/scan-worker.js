'use strict';
// Percorre pastas em uma thread separada, somente leitura. Não segue atalhos nem junções.
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');

function scan({ root, topFiles = 100, topFolders = 40, depth = 3 }, onProgress = () => {}) {
  const totals = new Map([[root, { path: root, size: 0, files: 0, parent: null }]]);
  const stack = [{ dir: root, level: 0, owner: root }];
  let files = 0;
  let bytes = 0;
  let denied = 0;
  let top = [];
  let floor = 0;
  let last = Date.now();
  const trim = () => { top.sort((a, b) => b.size - a.size); top = top.slice(0, topFiles); floor = top.length === topFiles ? top.at(-1).size : 0; };
  while (stack.length) {
    const { dir, level, owner } = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { denied++; continue; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        let next = owner;
        if (level < depth) { next = full; totals.set(full, { path: full, size: 0, files: 0, parent: owner }); }
        stack.push({ dir: full, level: level + 1, owner: next });
      } else if (e.isFile()) {
        let st;
        try { st = fs.lstatSync(full); } catch { denied++; continue; }
        files++;
        bytes += st.size;
        const t = totals.get(owner);
        t.size += st.size;
        t.files++;
        if (st.size > floor) {
          top.push({ path: full, size: st.size, modified: st.mtimeMs });
          if (top.length > topFiles * 4) trim();
        }
      }
    }
    if (Date.now() - last > 400) { last = Date.now(); onProgress({ files, bytes, current: dir }); }
  }
  trim();
  // Soma os filhos nos pais, do mais profundo para o mais raso.
  const list = [...totals.values()].reverse().sort((a, b) => b.path.split(path.sep).filter(Boolean).length - a.path.split(path.sep).filter(Boolean).length);
  for (const t of list) if (t.parent) { const p = totals.get(t.parent); p.size += t.size; p.files += t.files; }
  const folders = list.filter((t) => t.parent).sort((a, b) => b.size - a.size).slice(0, topFolders).map(({ path: p, size, files: n }) => ({ path: p, size, files: n }));
  return { root, files, bytes, denied, top, folders };
}

// Lista cada item de uma pasta temporária com tamanho e data mais recente, para o usuário escolher.
function planFolder({ root, level = 1 }, onProgress = () => {}) {
  let denied = false;
  let last = Date.now();
  let files = 0;
  const tops = [];
  const collect = (dir, n) => {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { if (dir === root) denied = true; return; }
    for (const e of list) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name);
      if (n > 1 && e.isDirectory()) collect(p, n - 1); else tops.push(p);
    }
  };
  collect(root, level);
  const entries = tops.map((top) => {
    const r = { path: top, size: 0, files: 0, newest: 0, incomplete: false };
    const stack = [top];
    while (stack.length) {
      const p = stack.pop();
      try {
        const st = fs.lstatSync(p);
        if (st.isSymbolicLink()) continue;
        r.newest = Math.max(r.newest, st.mtimeMs, st.birthtimeMs);
        if (st.isDirectory()) for (const n of fs.readdirSync(p)) stack.push(path.join(p, n));
        else { r.size += st.size; r.files++; files++; }
      } catch { r.incomplete = true; }
      if (Date.now() - last > 400) { last = Date.now(); onProgress({ files }); }
    }
    return r;
  });
  return { root, denied, entries };
}

if (parentPort) {
  const results = workerData.map((job) => {
    if (!fs.existsSync(job.root)) return { root: job.root, missing: true, files: 0, bytes: 0, denied: 0, top: [], folders: [], entries: [] };
    return (job.plan ? planFolder : scan)(job, (p) => parentPort.postMessage({ progress: p }));
  });
  parentPort.postMessage({ result: results });
}

module.exports = { scan, planFolder };
