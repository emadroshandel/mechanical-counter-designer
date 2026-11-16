// ============================================================================
// mechanisms.js — profile generators for Geneva drives, ratchets/pawls,
// heart-shaped reset cams, levers and frame plates.
// ============================================================================
import {
  PI, TAU, rad, wrap, polarCircle, polarMin, polarMax, polarCutCircle, polarCutSlot,
  samplePolar, simplifyClosed, circlePts, xform, rot
} from './geom.js';

// ------------------------------------------------------------------ GENEVA
/**
 * External Geneva drive geometry (Uicker, Pennock & Shigley, §9.14).
 * n slots, centre distance C, roller radius rr, running clearance cl.
 */
export function genevaGeometry(n, C, rr, cl = 0.1) {
  const beta = PI / n;                       // half the angle between adjacent slots
  const r2 = C * Math.sin(beta);             // crank (pin-circle) radius,  r2 = c·sinβ
  const lam = r2 / C;                        // λ = sin β
  const Rw0 = C * Math.cos(beta);            // wheel radius for a zero-diameter roller
  const Rw = Math.hypot(Rw0, rr);            // actual wheel radius (roller of finite size)
  const slotW = 2 * rr + cl;                 // slot width
  const slotBottom = C - r2 - cl;            // radius of the slot's bottom-arc centre
  const Rlock = Math.max(r2 - 1.3 * rr - cl, 0.35 * r2); // locking-disc radius on the driver
  const driveAngle = PI - 2 * beta;          // crank rotation while the pin is in a slot
  return { n, C, rr, cl, beta, r2, lam, Rw0, Rw, slotW, slotBottom, Rlock, driveAngle, indexAngle: 2 * beta };
}
/** Geneva wheel outline; slot k on direction phase + k·2β, locking arcs on the bisectors. */
export function genevaWheelProfile(g, phase = 0) {
  const cuts = [];
  for (let k = 0; k < g.n; k++) {
    cuts.push(polarCutSlot(phase + k * 2 * g.beta, g.slotW, g.slotBottom));
    cuts.push(polarCutCircle(g.C, phase + (2 * k + 1) * g.beta, g.Rlock + g.cl));
  }
  return polarMin(polarCircle(g.Rw), ...cuts);
}
/** Geneva driver locking disc with the crescent relief that lets the wheel tips swing through. */
export function genevaDriverProfile(g, pinAngle = 0) {
  return polarMin(polarCircle(g.Rlock), polarCutCircle(g.C, pinAngle, g.Rw + g.cl));
}
/** Geneva kinematics: wheel angle, velocity and acceleration ratios for crank angle θ measured from the line of centres. */
export function genevaKinematics(g, theta) {
  const l = g.lam, c = Math.cos(theta), s = Math.sin(theta), D = 1 + l * l - 2 * l * c;
  return {
    angle: Math.atan2(l * s, 1 - l * c),       // wheel angle (rad), tan θ3 = sinθ / (c/r2 − cosθ)
    vel: (l * c - l * l) / D,                 // ω3/ω2  (Uicker Eq. 9.28)
    acc: -l * (1 - l * l) * s / (D * D)       // α3/ω2²
  };
}
export function genevaPeaks(g) {
  const a0 = PI / 2 - g.beta; let vMax = 0, aMax = 0, thA = 0;
  for (let i = 0; i <= 2000; i++) {
    const th = -a0 + 2 * a0 * i / 2000, k = genevaKinematics(g, th);
    if (Math.abs(k.vel) > vMax) vMax = Math.abs(k.vel);
    if (Math.abs(k.acc) > aMax) { aMax = Math.abs(k.acc); thA = th; }
  }
  return { vMax, aMax, thA, aEntry: Math.tan(g.beta) };
}

// ----------------------------------------------------------------- RATCHET
/**
 * Ratchet wheel with N teeth. Drive direction is −θ (CW): the steep face of each tooth
 * looks toward +θ, and the tooth space (root, then the long sloping back up to the next
 * tip) lies on its +θ side. A pawl seated in that space pushes the wheel CW.
 * γ is the undercut (hook) of the face: for γ > 0 the root lies behind the tip, so the
 * tip overhangs the space. γ = 0 gives radial faces (the default used by the stroke drive,
 * where the pawl pivot position provides the self-engaging angle).
 */
export function ratchetGeometry(N, Ro, opts = {}) {
  const h = opts.h ?? Math.min(0.32 * TAU * Ro / N, 0.25 * Ro);  // tooth depth
  const gamma = opts.gamma ?? rad(12);
  const Rr = Ro - h;
  return { N, Ro, Rr, h, gamma, pitch: TAU * Ro / N, pitchAng: TAU / N };
}
export function ratchetOutline(r, phase = 0) {
  const pts = [];
  for (let i = 0; i < r.N; i++) {
    const a = phase + i * r.pitchAng;
    // tip at angle a, face drops to the root; with an undercut γ the root lies behind the tip (tip overhangs)
    const tip = [r.Ro * Math.cos(a), r.Ro * Math.sin(a)];
    const off = Math.atan2(r.h * Math.tan(r.gamma), r.Rr);
    const ar = a - off;
    const root = [r.Rr * Math.cos(ar), r.Rr * Math.sin(ar)];
    // back of tooth: straight line from root to the next tip (sampled for smoothness)
    pts.push(tip, root);
    const a2 = phase + (i + 1) * r.pitchAng, nt = [r.Ro * Math.cos(a2), r.Ro * Math.sin(a2)];
    for (let k = 1; k < 6; k++) { const t = k / 6; pts.push([root[0] + (nt[0] - root[0]) * t, root[1] + (nt[1] - root[1]) * t]); }
  }
  return pts.reverse(); // CCW orientation
}
/**
 * Wedge-nosed pawl for a ratchet with radial faces, built for a tooth face at angle 0 (root at (Rr, 0)).
 * The nose is a corner seated in the root: its end face lies flat on the tooth face, its lower edge rises
 * away from the tooth back so the body never touches the back or the next tip.
 * The pivot P sits on the circle pivR at the angle δ for which the line contact → pivot makes the angle
 * gTarget with the face normal: the tooth force then has a moment about P that pulls the nose into the
 * root, and the pawl stays engaged while tan γe > μ.
 * Returns { piv, nose, outline (relative to the pivot), delta, lp, kr, gEff, psi, ride(φ) }.
 */
export function wedgePawl(r, pivR, W, bossR, gTarget) {
  const nose = [r.Rr + 0.05, 0.03], Lf0 = 0.8 * r.h, C = [nose[0] + Lf0 / 2, nose[1]];
  const gOf = d => Math.atan2(pivR * Math.cos(d) - C[0], pivR * Math.sin(d) - C[1]);
  const dMin = Math.asin(Math.min(0.95, (bossR + 0.8 * W) / pivR));
  let lo = dMin, hi = rad(80);
  if (gOf(lo) <= gTarget) hi = lo; else for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; gOf(mid) > gTarget ? lo = mid : hi = mid; }
  const delta = hi, P = [pivR * Math.cos(delta), pivR * Math.sin(delta)];
  const dx = P[0] - nose[0], dy = P[1] - nose[1], Lp = Math.hypot(dx, dy);
  const e = rot([dx / Lp, dy / Lp], Math.asin(Math.min(0.9, W / 2 / Lp)));   // lower edge: through the nose, W/2 from the pivot
  const nUp = [e[1], -e[0]];                                                  // outward normal of the lower edge
  const Lf = Math.min(Lf0, W / Math.max(0.2, nUp[0]));
  const F1 = [nose[0] + Lf, nose[1]];
  const pts = [], phi = Math.acos(Math.min(1, W / 2 / bossR)), a0 = Math.atan2(nUp[1], nUp[0]);
  for (let i = 0; i <= 28; i++) { const t = a0 - phi + (PI + 2 * phi) * i / 28; pts.push([P[0] + bossR * Math.cos(t), P[1] + bossR * Math.sin(t)]); }
  pts.push(nose, F1);
  const rest = W - Lf * nUp[0];                                               // chamfer from the end face up to the top edge
  if (rest > 1e-6) { const s = Lf * e[0] + rest; pts.push([nose[0] + nUp[0] * W + e[0] * s, nose[1] + nUp[1] * W + e[1] * s]); }
  // engagement: force on the pawl = N·(n + μ·f), n = face normal (+θ), f = along the face (outwards, friction opposing seating)
  // about P the normal force has the pull-in arm (Px − Cx) and friction the opposing arm (Py − Cy): tan γe = their ratio
  const gEff = gOf(delta);
  const dn = [nose[0] - P[0], nose[1] - P[1]], kr = Math.abs(-dn[1] * nose[0] + dn[0] * nose[1]) / Math.hypot(nose[0], nose[1]);
  // Ride height: the smallest outward rotation about the pivot at which the pawl clears the ratchet when its nose
  // is φ past a root (first the nose corner, then the underside, slides on the tooth back and tip). Found by
  // testing the real outlines against each other, tabulated over one pitch.
  const local = pts.map(p => [p[0] - P[0], p[1] - P[1]]), dense = [];
  for (let i = 0; i < local.length; i++) { const p = local[i], q = local[(i + 1) % local.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.2)); for (let k = 0; k < n; k++) dense.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); }
  const rat0 = ratchetOutline(r, 0), tol = 0.004;
  const hits = (al, ph) => {
    const rat = xform(rat0, -ph), pw = xform(dense, al, P[0], P[1]);
    for (const p of pw) if (Math.hypot(p[0], p[1]) < r.Ro && polyDist(p, rat) < -tol) return true;
    for (const p of rat) if (Math.hypot(p[0] - P[0], p[1] - P[1]) < Lp + W && polyDist(p, pw) < -tol) return true;
    return false;
  };
  const NT = 96, tab = new Float64Array(NT + 1);
  for (let i = 1; i < NT; i++) {
    const ph = r.pitchAng * i / NT; if (!hits(0, ph)) continue;
    let lo = 0, hi = rad(70); for (let k = 0; k < 16; k++) { const mid = (lo + hi) / 2; hits(mid, ph) ? lo = mid : hi = mid; }
    tab[i] = hi;
  }
  const ride = ph => { const u = (((ph % r.pitchAng) + r.pitchAng) % r.pitchAng) / r.pitchAng * NT, i = Math.min(NT - 1, Math.floor(u)); return tab[i] + (tab[i + 1] - tab[i]) * (u - i); };
  return { piv: P, nose, outline: local, delta, lp: Math.hypot(dn[0], dn[1]), kr, gEff, psi: Math.atan2(e[0], e[1]), ride, lift: Math.max(...tab), seated: !hits(0, 0), Lf };
}
/** Pawl: a straight lever from pivot P to nose N with a rounded boss at P. */
export function pawlOutline(P, N, width, bossR) {
  const dx = N[0] - P[0], dy = N[1] - P[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const w = width / 2, pts = [];
  // boss arc on the far side of the pivot
  const a0 = Math.atan2(ny, nx);
  for (let i = 0; i <= 24; i++) { const a = a0 + PI * i / 24; pts.push([P[0] + bossR * Math.cos(a), P[1] + bossR * Math.sin(a)]); }
  // arm to nose: chisel point
  pts.push([N[0] - ux * w * 1.4 - nx * w, N[1] - uy * w * 1.4 - ny * w]);
  pts.push([N[0], N[1]]);
  pts.push([N[0] - ux * w * 0.6 + nx * w, N[1] - uy * w * 0.6 + ny * w]);
  return pts;
}

// --------------------------------------------------------------- HEART CAM
/**
 * Heart-shaped reset cam: two Archimedean spirals r = r0 + (r1−r0)|θ|/π.
 * θ = 0 is the notch (minimum radius), θ = π the point. A flat reset bar
 * pressed against it always turns the cam until the bar rests on the two lobes
 * beside the notch, which is the "zero" position.
 */
export function heartCamProfile(r0, r1, notchRound = 0.06) {
  return {
    r: t => {
      const u = Math.abs(wrap(t));
      let r = r0 + (r1 - r0) * u / PI;
      // round the point a little (prevents a knife edge and a dead-centre stall)
      const tipZone = PI - notchRound * PI;
      if (u > tipZone) r -= (r1 - r0) * 0.08 * ((u - tipZone) / (PI - tipZone)) ** 2;
      return r;
    }
  };
}
/** Smallest moment arm of the bar force about the cam axis (worst-case reset lever arm). */
export function heartCamMinArm(r0, r1) {
  const k = (r1 - r0) / PI; let arm = Infinity;
  for (let i = 1; i < 179; i++) { const u = PI * i / 180, r = r0 + k * u; arm = Math.min(arm, r * k / Math.hypot(r, k)); }
  return { arm, k, pressureAngleMax: Math.atan(k / r0) };
}

// ------------------------------------------------------------------- PLATES
/** Rounded rectangle centred on (cx, cy). */
export function roundedRect(cx, cy, w, h, r = 0.8) {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3); const pts = [];
  const corners = [[cx + w / 2 - r, cy + h / 2 - r, 0], [cx - w / 2 + r, cy + h / 2 - r, PI / 2], [cx - w / 2 + r, cy - h / 2 + r, PI], [cx + w / 2 - r, cy - h / 2 + r, 1.5 * PI]];
  for (const [x, y, a] of corners) for (let i = 0; i <= 6; i++) { const t = a + PI / 2 * i / 6; pts.push([x + r * Math.cos(t), y + r * Math.sin(t)]); }
  return pts;
}
export const rectPts = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Lever arm (for ratchet stroke input) — hub at origin, arm toward angle a, length L. */
export function leverOutline(hubR, L, w, a, pinR) {
  const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux, pts = [];
  const tipC = [L * ux, L * uy];
  // hub arc (most of a circle) then the arm
  const a0 = a + Math.asin(Math.min(0.99, w / 2 / hubR)), a1 = a + TAU - Math.asin(Math.min(0.99, w / 2 / hubR));
  for (let i = 0; i <= 40; i++) { const t = a0 + (a1 - a0) * i / 40; pts.push([hubR * Math.cos(t), hubR * Math.sin(t)]); }
  for (let i = 0; i <= 16; i++) { const t = a - PI / 2 + PI * i / 16; pts.push([tipC[0] + w / 2 * Math.cos(t), tipC[1] + w / 2 * Math.sin(t)]); }
  return pts.reverse().reverse();
}
export { samplePolar, simplifyClosed, circlePts, xform, rot };

// --------------------------------------------------------------- THICK PATH
/** Closed outline of a polyline of width w with round end caps (miter joints). */
export function thickPath(P, w) {
  const h = w / 2, n = P.length, dirs = [];
  for (let i = 0; i < n - 1; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy) || 1; dirs.push([dx / l, dy / l]); }
  const off = (i, s) => {
    if (i === 0 || i === n - 1) { const d = dirs[i === 0 ? 0 : n - 2]; return [P[i][0] - s * d[1] * h, P[i][1] + s * d[0] * h]; }
    const a = dirs[i - 1], b = dirs[i], nx = -(a[1] + b[1]), ny = a[0] + b[0], l = Math.hypot(nx, ny) || 1, mx = nx / l, my = ny / l;
    const c = mx * -a[1] + my * a[0], m = h / Math.max(0.35, c);
    return [P[i][0] + s * mx * m, P[i][1] + s * my * m];
  };
  const left = [], right = [];
  for (let i = 0; i < n; i++) { left.push(off(i, 1)); right.push(off(i, -1)); }
  const out = [...left];
  const ae = Math.atan2(dirs[n - 2][1], dirs[n - 2][0]);
  for (let k = 1; k < 16; k++) { const t = ae + PI / 2 - PI * k / 16; out.push([P[n - 1][0] + h * Math.cos(t), P[n - 1][1] + h * Math.sin(t)]); }
  out.push(...right.reverse());
  const as = Math.atan2(dirs[0][1], dirs[0][0]);
  for (let k = 1; k < 16; k++) { const t = as - PI / 2 - PI * k / 16; out.push([P[0][0] + h * Math.cos(t), P[0][1] + h * Math.sin(t)]); }
  return out;
}
/**
 * Remove self-crossing loops from a closed outline: wherever two edges cross, the outline is cut at the crossing
 * point and the smaller of the two loops is dropped.  Returns a simple (non-self-intersecting) polygon.
 */
export function removeLoops(pts) {
  const A = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a / 2); };
  let P = pts.slice();
  for (let pass = 0; pass < 40; pass++) {
    const n = P.length; let hit = null;
    for (let i = 0; i < n && !hit; i++) {
      const p = P[i], q = P[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const r = P[j], s = P[(j + 1) % n], d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
        if (Math.abs(d) < 1e-12) continue;
        const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
        if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) { hit = { i, j, x: [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])] }; break; }
      }
    }
    if (!hit) break;
    const outer = [...P.slice(0, hit.i + 1), hit.x, ...P.slice(hit.j + 1)], inner = [hit.x, ...P.slice(hit.i + 1, hit.j + 1)];
    P = A(outer) >= A(inner) ? outer : inner;
  }
  return P;
}
/** Straight slot (stadium) centred at c, axis angle a, centre-to-centre length l, width w. */
export function slotOutline(c, l, w, a = 0, n = 16) {
  const ux = Math.cos(a), uy = Math.sin(a), r = w / 2, pts = [];
  const e1 = [c[0] + ux * l / 2, c[1] + uy * l / 2], e0 = [c[0] - ux * l / 2, c[1] - uy * l / 2];
  for (let i = 0; i <= n; i++) { const t = a - PI / 2 + PI * i / n; pts.push([e1[0] + r * Math.cos(t), e1[1] + r * Math.sin(t)]); }
  for (let i = 0; i <= n; i++) { const t = a + PI / 2 + PI * i / n; pts.push([e0[0] + r * Math.cos(t), e0[1] + r * Math.sin(t)]); }
  return pts;
}
/** Signed distance from point p to polygon (negative inside). */
export function polyDist(p, poly) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l2));
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey));
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * ex / (ey || 1e-12)) inside = !inside;
  }
  return inside ? -d : d;
}
