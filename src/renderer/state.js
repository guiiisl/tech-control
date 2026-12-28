// Estado compartilhado: preferências, amostras ao vivo e operações em andamento.
export const prefs = {};
export const meta = { defaults: {}, reserved: [] };
export const live = { samples: [], tasks: [] };
const listeners = { sample: new Set(), tasks: new Set(), prefs: new Set() };

export const subscribe = (kind, fn) => { listeners[kind].add(fn); return () => listeners[kind].delete(fn); };
const notify = (kind, v) => { for (const fn of listeners[kind]) fn(v); };

export function applyPrefs(values) {
  Object.assign(prefs, values);
  const r = document.documentElement.dataset;
  r.theme = prefs.theme;
  r.accent = prefs.accent;
  r.font = prefs.fontSize;
  r.density = prefs.density;
  notify('prefs', prefs);
}

export async function setPref(key, value) {
  const r = await tc.settings.set({ key, value });
  if (!r.ok) throw new Error(r.error);
  applyPrefs(r.data);
}

export async function init() {
  const s = await tc.settings.all();
  if (!s.ok) throw new Error(s.error);
  meta.defaults = s.data.defaults;
  meta.reserved = s.data.reserved;
  applyPrefs(s.data.values);
  live.samples = (await tc.monitor.buffer()).data ?? [];
  live.tasks = (await tc.tasks.list()).data ?? [];
  tc.monitor.onSample((x) => { live.samples.push(x); if (live.samples.length > 400) live.samples.shift(); notify('sample', x); });
  tc.tasks.onChange((l) => { live.tasks = l; notify('tasks', l); });
}
