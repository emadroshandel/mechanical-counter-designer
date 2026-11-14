// ============================================================================
// geom.js — 2D geometry kernel used by every mechanism generator.
//
// Most counter parts (gears, carry rings, Geneva wheels, cams) are
// "star-shaped" about their own axis: every ray from the axis crosses the
// outline exactly once.  Such a profile is fully described by a polar
// function r(θ).  Boolean operations then become trivial:
//    union        → r = max(r1, r2)
//    subtraction  → r = min(r1, entry distance of the removed shape)
// The polar function is finally sampled into a closed polyline for drawing,
// DXF export and 3D extrusion.
// ============================================================================

export const PI = Math.PI, TAU = 2 * Math.PI;
export const deg = r => r * 180 / PI;
export const rad = d => d * PI / 180;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = a => Math.tan(a) - a;                 // involute function
export function invInverse(y) {                           // solve tan a − a = y
  let a = Math.cbrt(3 * y);                               // good initial guess
  for (let i = 0; i < 30; i++) {
    const f = Math.tan(a) - a - y, d = Math.tan(a) ** 2;
    const da = f / d; a -= da;
    if (Math.abs(da) < 1e-14) break;
  }
  return a;
}
/** wrap angle to (−π, π] */
export const wrap = a => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; };
export const round = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

// ---------------------------------------------------------------- polylines
export const rot = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
export const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
export function xform(pts, ang = 0, dx = 0, dy = 0) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return pts.map(([x, y]) => [x * c - y * s + dx, x * s + y * c + dy]);
}
export function circlePts(cx, cy, r, n = 96, a0 = 0, a1 = TAU) {
  const out = [], full = Math.abs(a1 - a0 - TAU) < 1e-9;
  const m = full ? n : n + 1;
  for (let i = 0; i < m; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
export function area(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
/** Douglas–Peucker simplification of a closed polyline (keeps shape within tol). */
export function simplifyClosed(pts, tol) {
  if (pts.length < 8) return pts;
  // split at two far-apart vertices so the closed loop becomes two open chains
  const n = pts.length, k = Math.floor(n / 2);
  const a = dp(pts.slice(0, k + 1), tol), b = dp(pts.slice(k).concat([pts[0]]), tol);
  return a.slice(0, -1).concat(b.slice(0, -1));
}
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [x1, y1] = pts[i], [x2, y2] = pts[j];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1e-12;
    let dmax = 0, idx = -1;
    for (let m = i + 1; m < j; m++) {
      const d = Math.abs(dy * pts[m][0] - dx * pts[m][1] + x2 * y1 - y2 * x1) / L;
      if (d > dmax) { dmax = d; idx = m; }
    }
    if (dmax > tol && idx > 0) { keep[idx] = 1; stack.push([i, idx], [idx, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// ---------------------------------------------------------- polar profiles
/**
 * A PolarProfile is an object { r(θ) → radius, label } describing a star-shaped
 * outline about the origin.  Helpers below build and combine them.
 */
export const polarCircle = R => ({ r: () => R });
export const polarMax = (...ps) => ({ r: t => Math.max(...ps.map(p => p.r(t))) });
export const polarMin = (...ps) => ({ r: t => Math.min(...ps.map(p => p.r(t))) });
/**
 * Removing a circular region (centre at polar (Rc, φc), radius ρ) whose far
 * side lies outside the part: the ray stops at its first intersection.
 */
export function polarCutCircle(Rc, phic, rho) {
  return {
    r: t => {
      const d = wrap(t - phic), b = Rc * Math.cos(d), c2 = Rc * Rc - rho * rho;
      const disc = b * b - c2;
      if (disc < 0 || b < 0) return Infinity;
      return b - Math.sqrt(disc);
    }
  };
}
/**
 * Removing a radial slot of width w along direction φs, open to the outside,
 * with a semicircular bottom whose centre is at radius rb.
 */
export function polarCutSlot(phis, w, rb) {
  const h = w / 2;
  return {
    r: t => {
      const d = wrap(t - phis);
      if (Math.abs(d) >= PI / 2) return Infinity;
      const s = Math.abs(Math.sin(d)), c = Math.cos(d);
      // ray meets the bottom semicircle (centre rb on slot axis)
      const b = rb * c, disc = b * b - (rb * rb - h * h);
      let rBottom = Infinity;
      if (disc >= 0) rBottom = b - Math.sqrt(disc);
      // ray meets the side wall (line at distance h from slot axis) beyond rb
      const rWall = s > 1e-12 ? h / s : Infinity;
      if (rWall * c >= rb) return Math.min(rWall, rBottom);
      return rBottom;
    }
  };
}
/** Sample a polar profile into a closed polyline. */
export function samplePolar(p, n = 2048, phase = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = phase + TAU * i / n, r = p.r(t);
    out.push([r * Math.cos(t), r * Math.sin(t)]);
  }
  return out;
}
/** Build a lookup table of a polar profile for fast point-inside tests. */
export function polarLUT(p, n = 8192) {
  const tab = new Float64Array(n);
  for (let i = 0; i < n; i++) tab[i] = p.r(TAU * i / n);
  return {
    n, tab,
    r(t) { let u = ((t % TAU) + TAU) % TAU * n / TAU; const i = Math.floor(u) % n, f = u - Math.floor(u); return tab[i] * (1 - f) + tab[(i + 1) % n] * f; },
    inside(x, y) { return Math.hypot(x, y) < this.r(Math.atan2(y, x)); },
    depth(x, y) { return this.r(Math.atan2(y, x)) - Math.hypot(x, y); }   // >0 → inside
  };
}

// ------------------------------------------------------------ misc helpers
export function fmt(v, n = 3) {
  if (v === undefined || v === null || Number.isNaN(v)) return '—';
  if (typeof v !== 'number') return String(v);
  if (!isFinite(v)) return '∞';
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e6)) return v.toExponential(2);
  return (+v.toFixed(n)).toString();
}
