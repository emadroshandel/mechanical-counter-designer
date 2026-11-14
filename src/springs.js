// ============================================================================
// springs.js — helical compression and torsion spring design (music wire,
// ASTM A228 / EN 10270-1 SH).  References: Shigley's Mechanical Engineering
// Design (10th ed.) ch. 10; Associated Spring "Design Handbook"; EN 13906-1.
//   Units: mm, N, N·mm, MPa.
// ============================================================================
import { PI, fmt } from './geom.js';

export const WIRE = { name: 'Music wire ASTM A228 / EN 10270-1 SH', G: 81700, E: 203400, A: 2211, m: 0.145, rho: 7850 };
export const WIRE_D = [0.15, 0.18, 0.2, 0.22, 0.25, 0.28, 0.3, 0.32, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2];
export const Sut = d => WIRE.A / d ** WIRE.m;                      // MPa, Shigley Eq. 10-14, Table 10-4
export const wahl = C => (4 * C - 1) / (4 * C - 4) + 0.615 / C;      // curvature + direct shear
export const kiTorsion = C => (4 * C * C - C - 1) / (4 * C * (C - 1)); // inner-fibre bending factor

/** Zimmerli (unpeened) shear fatigue data and the Gerber factor of safety (Shigley Eq. 10-29). */
export function gerberShear(ta, tm, SutV) {
  const Ssa = 241, Ssm = 379, Ssu = 0.67 * SutV;
  const Sse = Ssa / (1 - (Ssm / Ssu) ** 2);
  const nf = tm < 1e-9 ? Sse / ta : 0.5 * (Ssu / tm) ** 2 * (ta / Sse) * (-1 + Math.sqrt(1 + (2 * tm * Sse / (Ssu * ta)) ** 2));
  return { Ssa, Ssm, Ssu, Sse, nf };
}

/**
 * Compression spring with closed & ground ends.
 * req: { F1 (preload at installed length), F2t (target force at full travel), T (travel),
 *        Dimin (min inner Ø, clears the stem), Domax (max outer Ø), fop (operating Hz), alpha (end constant) }
 */
export function designCompression(req, relax = 0) {
  const { F1, F2t, T, Dimin, Domax, fop = 5, alpha = 0.5 } = req;
  const kt = (F2t - F1) / T;
  let best = null;
  for (const d of WIRE_D) {
    for (let C = 4; C <= 12.001; C += 0.25) {
      const D = C * d;
      if (D - d < Dimin || D + d > Domax + (relax ?? 0)) continue;
      let na = Math.max(3, Math.round(WIRE.G * d ** 4 / (8 * D ** 3 * kt) * 2) / 2);
      if (na > 40) continue;
      const k = WIRE.G * d ** 4 / (8 * D ** 3 * na);
      const F2 = F1 + k * T;
      const Nt = na + 2, Ls = Nt * d;
      const Fs = 1.15 * F2;                                  // 15 % clash allowance at solid
      const L0 = Ls + Fs / k, L1 = L0 - F1 / k, L2 = L0 - F2 / k;
      const Kw = wahl(C), tau = F => Kw * 8 * F * D / (PI * d ** 3);
      const SutV = Sut(d), Ssy = 0.45 * SutV;
      const ts = tau(Fs), t2 = tau(F2), ta = tau((F2 - F1) / 2), tm = tau((F2 + F1) / 2);
      const fat = gerberShear(ta, tm, SutV);
      const mass = WIRE.rho * 1e-9 * (PI * d * d / 4) * PI * D * Nt;   // kg
      const fn = 0.5 * Math.sqrt(k * 1000 / (mass * (na / Nt)));       // both ends fixed, active mass
      const Lcrit = 2.63 * D / alpha;
      const ok = ts <= Ssy && fat.nf >= 1.5 && C >= 4 && C <= 12;
      const score = L0 + 0.4 * Math.abs(C - 8) + (ok ? 0 : 1000) + (L0 > Lcrit ? 2 : 0) + Math.abs(F2 - F2t) / F2t * 3;
      const cand = { d, D, C, na, Nt, k, F1, F2, Fs, Ls, L0, L1, L2, Kw, SutV, Ssy, ts, t2, ta, tm, fat, mass, fn, Lcrit, ok, Do: D + d, Di: D - d, T, fop };
      if (!best || score < best.score) best = { ...cand, score };
    }
  }
  if ((!best || !best.ok) && relax < 6) { const b2 = designCompression(req, relax + 2); if (b2 && (!best || b2.ok)) return b2; }
  return best;
}

/**
 * Torsion spring (round wire, straight legs) around a pivot pin.
 * req: { M1 (preload torque), lift (extra rotation in service, rad), theta1 (pre-wind, rad), pinD }
 */
export function designTorsion(req) {
  const { M1, lift, theta1 = PI / 6, pinD } = req;
  let best = null;
  for (const d of WIRE_D.filter(x => x <= 0.5)) {
    const Di = pinD + 0.15 + 0.05 * pinD, D = Di + d, C = D / d;
    if (C < 4 || C > 16) continue;
    const kRadT = M1 / theta1;                                   // N·mm/rad target
    const legs = 2 * 2.5 * D;
    // Shigley Eq. 10-51: k' = d⁴E / (10.8·D·Na) per turn → per radian divide by 2π
    let Na = WIRE.E * d ** 4 / (10.8 * D * kRadT * 2 * PI);
    const Nb = Math.max(2, Math.round((Na - legs / (3 * PI * D)) * 4) / 4);
    Na = Nb + legs / (3 * PI * D);
    const k = WIRE.E * d ** 4 / (10.8 * D * Na) / (2 * PI);
    const th1 = M1 / k, th2 = th1 + lift, M2 = k * th2;
    const Ki = kiTorsion(C), sig = M => Ki * 32 * M / (PI * d ** 3);
    const SutV = Sut(d), Sy = 0.78 * SutV, Sr = 0.50 * SutV;     // Shigley Tables 10-6, 10-10 (10⁶ cycles, unpeened)
    const s1 = sig(M1), s2 = sig(M2), sa = (s2 - s1) / 2, sm = (s2 + s1) / 2;
    const Se = (Sr / 2) / (1 - (Sr / 2 / SutV) ** 2);
    const nf = 0.5 * (SutV / sm) ** 2 * (sa / Se) * (-1 + Math.sqrt(1 + (2 * sm * Se / (SutV * sa)) ** 2));
    const Dwound = D * Nb / (Nb + th2 / (2 * PI));               // coil closes as it is wound (Eq. 10-49)
    const DiWound = Dwound - d, pinClr = DiWound - pinD;
    const ok = s2 <= Sy && nf >= 1.2 && pinClr > 0.05;
    const score = Math.abs(Nb - 4) + (ok ? 0 : 1000) + d;
    const cand = { d, D, Di, C, Nb, Na, k, th1, th2, M1, M2, Ki, s1, s2, SutV, Sy, Sr, Se, nf, Dwound, DiWound, pinClr, legL: 2.5 * D, ok, lift, pinD };
    if (!best || score < best.score) best = { ...cand, score };
  }
  return best;
}

/** 2D drawing entities for a compression spring (side view), origin at the lower end. */
export function compressionSpringView(s, h) {
  const ents = [], Do = s.Do, L0 = s.L0, r = s.D / 2;
  const L = (a, b, layer = 'OUTLINE') => ({ t: 'line', a, b, layer });
  ents.push({ t: 'poly', pts: [[-Do / 2, 0], [Do / 2, 0], [Do / 2, L0], [-Do / 2, L0]], closed: true, layer: 'HIDDEN' });
  const turns = s.Nt, pts = [];
  for (let i = 0; i <= turns * 2; i++) {
    const z = i <= 2 ? i * s.d / 2 : i >= turns * 2 - 2 ? L0 - (turns * 2 - i) * s.d / 2 : s.d + (L0 - 2 * s.d) * (i - 2) / (turns * 2 - 4);
    pts.push([i % 2 ? r : -r, Math.min(L0, Math.max(0, z))]);
  }
  for (let i = 0; i < pts.length - 1; i++) ents.push(L(pts[i], pts[i + 1]));
  ents.push(L([0, -h], [0, L0 + h], 'CENTER'));
  return ents;
}
/** End view + legs for a torsion spring. */
export function torsionSpringView(s, h) {
  const ents = [], r = s.D / 2;
  ents.push({ t: 'circle', c: [0, 0], r: r + s.d / 2, layer: 'OUTLINE' }, { t: 'circle', c: [0, 0], r: r - s.d / 2, layer: 'OUTLINE' });
  const a1 = PI / 2 + s.th1 / 2, a2 = PI / 2 - s.th1 / 2;
  for (const a of [a1, a2]) ents.push({ t: 'line', a: [r * Math.cos(a), r * Math.sin(a)], b: [(r + s.legL) * Math.cos(a), (r + s.legL) * Math.sin(a)], layer: 'OUTLINE' });
  ents.push({ t: 'line', a: [-r - h, 0], b: [r + h, 0], layer: 'CENTER' }, { t: 'line', a: [0, -r - h], b: [0, r + h], layer: 'CENTER' });
  return ents;
}
export { fmt };
