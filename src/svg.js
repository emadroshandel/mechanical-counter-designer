// Render drawing entities to SVG (y axis flipped so drawings read like CAD).
import { entsBBox } from './drawing.js';
const STYLE = {
  OUTLINE: 'stroke:var(--d-outline,#1b2733);stroke-width:var(--w1,0.22)',
  HIDDEN: 'stroke:var(--d-hidden,#6b7785);stroke-width:var(--w2,0.13);stroke-dasharray:var(--dash1,1.2 0.6)',
  CENTER: 'stroke:var(--d-center,#c0392b);stroke-width:var(--w2,0.12);stroke-dasharray:var(--dash2,3 0.6 0.6 0.6)',
  DIM: 'stroke:var(--d-dim,#1f7a4d);stroke-width:var(--w2,0.12)',
  TEXT: 'stroke:none', ARTWORK: 'stroke:var(--d-art,#1f5fa8);stroke-width:var(--w2,0.14)', TITLE: 'stroke:var(--d-title,#7a8590);stroke-width:var(--w2,0.16)',
};
const FILL = { TEXT: 'var(--d-text,#1b2733)', DIM: 'var(--d-dim,#1f7a4d)', ARTWORK: 'var(--d-art,#1f5fa8)', TITLE: 'var(--d-text,#1b2733)' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function toSVG(ents, opts = {}) {
  const b = entsBBox(ents), m = opts.margin ?? 2;
  const vb = [b.x0 - m, -(b.y1 + m), b.w + 2 * m, b.h + 2 * m];
  const sw = Math.max(b.w, b.h) / 600;                 // keep hairlines visible on big sheets
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(v => v.toFixed(3)).join(' ')}" style="--w1:${Math.max(0.22, sw * 1.6).toFixed(3)};--w2:${Math.max(0.12, sw).toFixed(3)};--dash1:${(Math.max(1.2, sw * 8)).toFixed(2)} ${(Math.max(0.6, sw * 4)).toFixed(2)};--dash2:${(Math.max(3, sw * 20)).toFixed(2)} ${(Math.max(0.6, sw * 4)).toFixed(2)} ${(Math.max(0.6, sw * 4)).toFixed(2)} ${(Math.max(0.6, sw * 4)).toFixed(2)}" ${opts.attrs ?? ''}>`];
  out.push('<g fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke">');
  for (const e of ents) {
    const st = STYLE[e.layer] ?? STYLE.OUTLINE;
    if (e.t === 'line') out.push(`<line x1="${e.a[0].toFixed(4)}" y1="${(-e.a[1]).toFixed(4)}" x2="${e.b[0].toFixed(4)}" y2="${(-e.b[1]).toFixed(4)}" style="${st}"/>`);
    else if (e.t === 'circle') out.push(`<circle cx="${e.c[0].toFixed(4)}" cy="${(-e.c[1]).toFixed(4)}" r="${e.r.toFixed(4)}" style="${st}"/>`);
    else if (e.t === 'poly') out.push(`<${e.closed ? 'polygon' : 'polyline'} points="${e.pts.map(p => p[0].toFixed(4) + ',' + (-p[1]).toFixed(4)).join(' ')}" style="${st}"/>`);
    else if (e.t === 'text') {
      const a = e.align ?? 'ml';
      const anchor = { l: 'start', c: 'middle', r: 'end' }[a[1]] ?? 'start', base = { b: 'auto', m: 'central', t: 'hanging' }[a[0]] ?? 'central';
      out.push(`<text x="${e.p[0].toFixed(4)}" y="${(-e.p[1]).toFixed(4)}" font-size="${e.h.toFixed(3)}" text-anchor="${anchor}" dominant-baseline="${base}" fill="${FILL[e.layer] ?? FILL.TEXT}" font-family="Inter,Segoe UI,Arial,sans-serif"${e.rot ? ` transform="rotate(${(-e.rot).toFixed(2)} ${e.p[0].toFixed(4)} ${(-e.p[1]).toFixed(4)})"` : ''}>${esc(e.s)}</text>`);
    }
  }
  out.push('</g></svg>');
  return out.join('');
}
