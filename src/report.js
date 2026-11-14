// Report builder: a design module writes its calculations section by section.
// Every section carries a plain-language explanation of the theory, the
// governing equations, the numerical results and pass/warn/fail checks.
export class Report {
  constructor() { this.sections = []; this.cur = null; this.checks = []; }
  sec(id, title, icon = '') { this.cur = { id, title, icon, blocks: [] }; this.sections.push(this.cur); return this; }
  p(html) { this.cur.blocks.push({ t: 'p', html }); return this; }
  eq(html, note = '') { this.cur.blocks.push({ t: 'eq', html, note }); return this; }
  note(html) { this.cur.blocks.push({ t: 'note', html }); return this; }
  ref(html) { this.cur.blocks.push({ t: 'ref', html }); return this; }
  /** rows: [label, symbol, value, unit, note] */
  table(rows, head) { this.cur.blocks.push({ t: 'table', rows, head }); return this; }
  fig(svg, caption = '') { const alt = caption.replace(/<[^>]+>/g, '').replace(/"/g, "'"); this.cur.blocks.push({ t: 'fig', svg: svg.replace('aria-label="Mechanism figure"', `aria-label="${alt}"`), caption }); return this; }
  check(level, text) {
    const c = { level, text, section: this.cur?.title };
    this.cur.blocks.push({ t: 'check', ...c }); this.checks.push(c); return this;
  }
  ok(cond, okText, badText, badLevel = 'fail') { return cond ? this.check('ok', okText) : this.check(badLevel, badText); }
}
// tiny helpers for writing equations as HTML
export const v = s => `<var>${s}</var>`;
export const sub = (a, b) => `<var>${a}</var><sub>${b}</sub>`;
export const frac = (n, d) => `<span class="frac"><span>${n}</span><span>${d}</span></span>`;
export const sqrt = s => `√<span class="ovl">${s}</span>`;
