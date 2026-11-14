// Small SVG figure + chart helpers for the calculation report.
import { bbox, TAU } from './geom.js';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** items: poly{pts,closed,stroke,fill,w,dash} circle{c,r,...} line{a,b,...} text{p,s,size,color,anchor} */
export function figure(items, opts = {}) {
  const pts = [];
  for (const it of items) {
    if (it.t === 'poly') pts.push(...it.pts); else if (it.t === 'text') pts.push(it.p); else if (it.t === 'circle') pts.push([it.c[0] - it.r, it.c[1] - it.r], [it.c[0] + it.r, it.c[1] + it.r]); else if (it.t === 'line') pts.push(it.a, it.b);
  }
  const b = bbox(pts), pad = Math.max(b.w, b.h) * 0.06;
  const vb = [b.x0 - pad, -(b.y1 + pad) - (opts.titleSpace ?? 0) * Math.max(b.w, b.h), b.w + 2 * pad, b.h + 2 * pad + (opts.titleSpace ?? 0) * Math.max(b.w, b.h)];
  const fs = Math.max(b.w, b.h) * (opts.fontScale ?? 0.045);
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(opts.label ?? 'Mechanism figure')}" viewBox="${vb.map(v => v.toFixed(3)).join(' ')}" style="width:100%;max-height:${opts.maxH ?? 340}px;background:#fbfcfd;border:1px solid #e3e8ee;border-radius:8px">`];
  for (const it of items) {
    const st = `stroke="${it.stroke ?? '#1b2733'}" stroke-width="${it.w ?? 1.2}" fill="${it.fill ?? 'none'}" ${it.dash ? `stroke-dasharray="${it.dash}"` : ''} vector-effect="non-scaling-stroke" ${it.opacity ? `fill-opacity="${it.opacity}"` : ''}`;
    if (it.t === 'poly') s.push(`<${it.closed ? 'polygon' : 'polyline'} points="${it.pts.map(p => p[0].toFixed(3) + ',' + (-p[1]).toFixed(3)).join(' ')}" ${st} stroke-linejoin="round"/>`);
    else if (it.t === 'circle') s.push(`<circle cx="${it.c[0].toFixed(3)}" cy="${(-it.c[1]).toFixed(3)}" r="${it.r.toFixed(3)}" ${st}/>`);
    else if (it.t === 'line') s.push(`<line x1="${it.a[0].toFixed(3)}" y1="${(-it.a[1]).toFixed(3)}" x2="${it.b[0].toFixed(3)}" y2="${(-it.b[1]).toFixed(3)}" ${st}/>`);
    else if (it.t === 'text') s.push(`<text x="${it.p[0].toFixed(3)}" y="${(-it.p[1]).toFixed(3)}" font-size="${(fs * (it.size ?? 1)).toFixed(3)}" fill="${it.color ?? '#33424f'}" text-anchor="${it.anchor ?? 'middle'}" font-family="Inter,Arial,sans-serif" font-weight="${it.bold ? 700 : 400}">${esc(it.s)}</text>`);
  }
  s.push('</svg>'); return s.join('');
}
export const P = (pts, o = {}) => ({ t: 'poly', pts, closed: true, ...o });
export const C = (c, r, o = {}) => ({ t: 'circle', c, r, ...o });
export const Ln = (a, b, o = {}) => ({ t: 'line', a, b, ...o });
export const Tx = (p, s, o = {}) => ({ t: 'text', p, s, ...o });

/** Line chart. series: [{name, pts:[[x,y]], color, dash}] */
export function chart({ series, xlabel, ylabel, w = 640, h = 250, xr, yr, yr2, series2 = [], ylabel2, summary = '' }) {
  const all = series.flatMap(s => s.pts), x0 = xr?.[0] ?? Math.min(...all.map(p => p[0])), x1 = xr?.[1] ?? Math.max(...all.map(p => p[0]));
  const y0 = yr?.[0] ?? Math.min(...all.map(p => p[1])), y1 = yr?.[1] ?? Math.max(...all.map(p => p[1]));
  const L = 56, R = series2.length ? 56 : 16, T = 14, B = 40, W = w - L - R, H = h - T - B;
  const X = x => L + (x - x0) / (x1 - x0 || 1) * W, Y = y => T + H - (y - y0) / (y1 - y0 || 1) * H;
  const label = `Line chart: ${[...series, ...series2].map(q => q.name).join(', ')} versus ${xlabel}. ${summary}`;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(label)}" viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;background:#fbfcfd;border:1px solid #e3e8ee;border-radius:8px;font-family:Inter,Arial,sans-serif"><title>${esc(label)}</title>`];
  const nt = 5;
  for (let i = 0; i <= nt; i++) {
    const xv = x0 + (x1 - x0) * i / nt, yv = y0 + (y1 - y0) * i / nt;
    s.push(`<line x1="${X(xv)}" y1="${T}" x2="${X(xv)}" y2="${T + H}" stroke="#e6eaef"/><text x="${X(xv)}" y="${T + H + 15}" font-size="11.5" text-anchor="middle" fill="#5b6774">${+xv.toFixed(2)}</text>`);
    s.push(`<line x1="${L}" y1="${Y(yv)}" x2="${L + W}" y2="${Y(yv)}" stroke="#e6eaef"/><text x="${L - 6}" y="${Y(yv) + 3.5}" font-size="11.5" text-anchor="end" fill="#5b6774">${+yv.toFixed(2)}</text>`);
  }
  s.push(`<rect x="${L}" y="${T}" width="${W}" height="${H}" fill="none" stroke="#9aa6b2"/>`);
  s.push(`<text x="${L + W / 2}" y="${h - 6}" font-size="12" text-anchor="middle" fill="#33424f">${esc(xlabel)}</text><text transform="translate(14 ${T + H / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="#33424f">${esc(ylabel)}</text>`);
  const draw = (ser, Yf) => ser.forEach(se => s.push(`<polyline points="${se.pts.map(p => X(p[0]).toFixed(1) + ',' + Yf(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${se.color}" stroke-width="2" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/>`));
  draw(series, Y);
  if (series2.length) {
    const a2 = series2.flatMap(s2 => s2.pts), z0 = yr2?.[0] ?? Math.min(...a2.map(p => p[1])), z1 = yr2?.[1] ?? Math.max(...a2.map(p => p[1]));
    const Y2 = y => T + H - (y - z0) / (z1 - z0 || 1) * H;
    for (let i = 0; i <= nt; i++) { const zv = z0 + (z1 - z0) * i / nt; s.push(`<text x="${L + W + 6}" y="${Y2(zv) + 3.5}" font-size="11.5" fill="#5b6774">${+zv.toFixed(2)}</text>`); }
    s.push(`<text transform="translate(${w - 10} ${T + H / 2}) rotate(90)" font-size="12" text-anchor="middle" fill="#33424f">${esc(ylabel2)}</text>`);
    draw(series2, Y2);
  }
  let lx = L + 10; [...series, ...series2].forEach(se => { s.push(`<rect x="${lx - 4}" y="${T + 3}" width="${38 + se.name.length * 6.2}" height="17" fill="#fbfcfd" opacity="0.9"/><line x1="${lx}" y1="${T + 12}" x2="${lx + 22}" y2="${T + 12}" stroke="${se.color}" stroke-width="2.5" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/><text x="${lx + 27}" y="${T + 16}" font-size="12" fill="#33424f">${esc(se.name)}</text>`); lx += 44 + se.name.length * 6.2; });
  s.push('</svg>');
  // text alternative: sampled data table (WCAG 1.1.1)
  const all2 = [...series, ...series2], n = all2[0].pts.length, step = Math.max(1, Math.round(n / 12));
  const rows = []; for (let i = 0; i < n; i += step) rows.push(`<tr><td>${+all2[0].pts[i][0].toFixed(3)}</td>${all2.map(q => `<td>${q.pts[i] ? +q.pts[i][1].toFixed(4) : ''}</td>`).join('')}</tr>`);
  s.push(`<details class="data"><summary>Show data as a table</summary><table><tr><th>${esc(xlabel)}</th>${all2.map(q => `<th>${esc(q.name)}</th>`).join('')}</tr>${rows.join('')}</table></details>`);
  return s.join('');
}
