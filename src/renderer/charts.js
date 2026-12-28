// Gráfico de linha em SVG com mira, dica e teclado. Um único eixo por gráfico.
import { h, fmt } from './ui.js';
import { prefs } from './state.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};

export class LineChart {
  // series: [{ key, name, color }], points: [{ t, [key]: número | null }]
  constructor({ series, max = 100, height = 180, axis = true, unit = '%', digits = 0, label, live = true, maxGap }) {
    Object.assign(this, { series, max, height, axis, unit, digits, live, maxGap });
    this.points = [];
    this.svg = s('svg', { height, role: 'img', 'aria-label': label, tabindex: 0 });
    this.tip = h('div.tip.hide');
    this.el = h('div.chart', null, this.svg, this.tip);
    this.hover = null;
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.el);
    this.svg.addEventListener('pointermove', (e) => this.pick(e.clientX - this.svg.getBoundingClientRect().left));
    this.svg.addEventListener('pointerleave', () => this.clear());
    this.svg.addEventListener('blur', () => this.clear());
    this.svg.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step || !this.points.length) return;
      e.preventDefault();
      const i = this.hover == null ? this.points.length - 1 : this.points.findIndex((p) => p.t === this.hover) + step;
      this.hover = this.points[Math.max(0, Math.min(this.points.length - 1, i))].t;
      this.draw();
    });
  }

  clear() { this.hover = null; this.draw(); }

  pick(x) {
    if (!this.points.length) return;
    const t = this.from + ((x - this.pl) / (this.w - this.pl - this.pr)) * (this.to - this.from);
    this.hover = this.points.reduce((a, p) => (Math.abs(p.t - t) < Math.abs(a.t - t) ? p : a)).t;
    this.draw();
  }

  set(points, from, to) { this.points = points; this.from = from; this.to = to; this.draw(); }

  draw() {
    const w = this.el.clientWidth;
    if (!w || this.from == null) return;
    this.w = w;
    const H = this.height;
    this.pl = this.axis ? 44 : 0;
    this.pr = this.axis ? 10 : 6;
    const pt = 8;
    const pb = this.axis ? 24 : 6;
    let max = this.max;
    if (max === 'auto') {
      const top = Math.max(1, ...this.points.flatMap((p) => this.series.map((q) => p[q.key] ?? 0)));
      const mag = 10 ** Math.floor(Math.log10(top));
      max = Math.ceil(top / mag / 0.5) * 0.5 * mag;
    }
    const X = (t) => this.pl + ((t - this.from) / (this.to - this.from)) * (w - this.pl - this.pr);
    const Y = (v) => pt + (1 - Math.min(v, max) / max) * (H - pt - pb);
    const out = [];
    if (prefs['chart.grid']) for (const f of [0, 0.5, 1]) out.push(s('line', { class: 'grid', x1: this.pl, x2: w - this.pr, y1: Y(max * f), y2: Y(max * f) }));
    if (this.axis) {
      for (const f of [0, 0.5, 1]) out.push(s('text', { x: this.pl - 8, y: Y(max * f) + 4, 'text-anchor': 'end' }, `${fmt.n(max * f, max < 5 ? 1 : 0)}${this.unit}`));
      const span = this.to - this.from;
      const lab = (t) => (this.live ? (t === this.to ? 'agora' : `há ${fmt.n((this.to - t) / 1000)} s`) : new Date(t).toLocaleString('pt-BR', span > 90000000 ? { day: '2-digit', month: '2-digit' } : { hour: '2-digit', minute: '2-digit' }));
      for (const [f, a] of [[0, 'start'], [0.5, 'middle'], [1, 'end']]) out.push(s('text', { x: X(this.from + span * f), y: H - 5, 'text-anchor': a }, lab(this.from + span * f)));
    }
    for (const q of this.series) {
      // Leitura ausente ou intervalo sem coleta interrompe a linha em vez de ligar os pontos.
      const runs = [];
      let run = [];
      let prev = null;
      for (const p of this.points) {
        if (p.t < this.from) continue;
        const v = p[q.key];
        if (v == null || (this.maxGap && prev && p.t - prev > this.maxGap)) { if (run.length) runs.push(run); run = []; }
        if (v != null) { run.push([X(p.t), Y(v)]); prev = p.t; }
      }
      if (run.length) runs.push(run);
      for (const r of runs) {
        const line = r.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
        if (r.length === 1) { out.push(s('circle', { class: `dot c-${q.color}`, cx: r[0][0], cy: r[0][1], r: 4 })); continue; }
        if (prefs['chart.fill'] && this.series.length === 1) out.push(s('path', { class: `ar c-${q.color}`, d: `${line}L${r.at(-1)[0]} ${Y(0)}L${r[0][0]} ${Y(0)}Z` }));
        out.push(s('path', { class: `ln c-${q.color}`, d: line }));
      }
    }
    const p = this.hover == null ? null : this.points.find((x) => x.t === this.hover);
    if (p && p.t >= this.from) {
      const x = X(p.t);
      out.push(s('line', { class: 'cross', x1: x, x2: x, y1: pt, y2: H - pb }));
      for (const q of this.series) if (p[q.key] != null) out.push(s('circle', { class: `dot c-${q.color}`, cx: x, cy: Y(p[q.key]), r: 4.5 }));
      this.tip.replaceChildren(h('div.muted', null, new Date(p.t).toLocaleString('pt-BR', this.live ? { timeStyle: 'medium' } : { dateStyle: 'short', timeStyle: 'short' })),
        ...this.series.map((q) => h('div', null, h('span.key', { class: `c-${q.color}` }), h('b', null, p[q.key] == null ? 'sem leitura' : `${fmt.n(p[q.key], this.digits)}${this.unit}`), ` ${q.name}`)));
      this.tip.classList.remove('hide');
      const tw = this.tip.offsetWidth;
      this.tip.style.left = `${x + tw + 16 > w ? x - tw - 12 : x + 12}px`;
    } else this.tip.classList.add('hide');
    this.svg.setAttribute('viewBox', `0 0 ${w} ${H}`);
    this.svg.replaceChildren(...out);
  }

  destroy() { this.ro.disconnect(); }
}

export const legend = (series) => h('div.legend', null, series.map((q) => h('span', null, h('span.key', { class: `c-${q.color}` }), q.name)));
