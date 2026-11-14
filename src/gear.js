// ============================================================================
// gear.js — involute spur gear geometry (ISO 21771 / DIN 3960 conventions)
// ============================================================================
import { PI, TAU, inv, invInverse, wrap, rad, samplePolar, simplifyClosed } from './geom.js';

export const STD_MODULES = [0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1.0, 1.25, 1.5, 2.0];

/** Minimum profile shift to avoid undercut (rack cutter, ha* = 1). */
export const xMinUndercut = (z, alpha = rad(20), ha = 1) => ha - z * Math.sin(alpha) ** 2 / 2;
/** Theoretical minimum tooth count without undercut. */
export const zMinUndercut = (alpha = rad(20), ha = 1) => 2 * ha / Math.sin(alpha) ** 2;

/** Lewis form factor Y (σ = Ft / (b·m·Y)), 20° full-depth teeth — Shigley Table 14-2. */
const LEWIS = [[10, 0.201], [11, 0.226], [12, 0.245], [13, 0.261], [14, 0.277], [15, 0.290], [16, 0.296], [17, 0.303], [18, 0.309], [19, 0.314], [20, 0.322], [21, 0.328], [22, 0.331], [24, 0.337], [26, 0.346], [28, 0.353], [30, 0.359], [34, 0.371], [38, 0.384], [43, 0.397], [50, 0.409], [60, 0.422], [75, 0.435], [100, 0.447], [150, 0.460], [300, 0.472], [400, 0.480], [1e9, 0.485]];
export function lewisY(z, x = 0) {
  let y = LEWIS[0][1];
  if (z <= LEWIS[0][0]) y = LEWIS[0][1] * z / LEWIS[0][0];
  else for (let i = 1; i < LEWIS.length; i++) if (z <= LEWIS[i][0]) {
    const [z0, y0] = LEWIS[i - 1], [z1, y1] = LEWIS[i]; y = y0 + (y1 - y0) * (z - z0) / (z1 - z0); break;
  }
  // positive profile shift thickens the root: first-order correction
  return y * (1 + 0.6 * x);
}

/**
 * Create an involute gear.
 * opts: m, z, alpha(rad), x (profile shift), k (tip reduction coeff), phase (angle of tooth 0),
 *       mask (array: 1 = full tooth, 0 = removed, number>1 = clip radius for that tooth),
 *       rootOverride, tipOverride, internalHub (radius for removed-tooth floor)
 */
export function makeGear(opts) {
  const { m, z } = opts;
  const alpha = opts.alpha ?? rad(20), x = opts.x ?? 0, k = opts.k ?? 0;
  const ha = opts.ha ?? 1, hf = opts.hf ?? 1.25;
  const rp = m * z / 2, rb = rp * Math.cos(alpha);
  let ra = opts.tipOverride ?? rp + (ha + x - k) * m;
  const rf = opts.rootOverride ?? rp - (hf - x) * m;
  const pitchAng = TAU / z, phase = opts.phase ?? 0;
  const psiP = (PI / 2 + 2 * x * Math.tan(alpha)) / z - (opts.backlash ?? 0) / (2 * rp);   // half-thickness angle at pitch circle (minus backlash allowance)
  const psi = r => r <= rb ? psiP + inv(alpha) : psiP + inv(alpha) - inv(Math.acos(rb / r));
  // pointed-tooth limit
  if (psi(ra) <= 0) { let lo = rp, hi = ra; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; psi(mid) > 0 ? lo = mid : hi = mid; } ra = lo; }
  const psiA = psi(ra), psiB = psiP + inv(alpha);
  const rEdge = Math.max(rb, rf), psiE = psi(rEdge);
  // root fillet (concave, tangent to flank line and root circle)
  const halfGap = pitchAng / 2 - psiE;
  let rho = 0.38 * m;
  const sMax = Math.sin(Math.max(halfGap, 1e-4));
  rho = Math.min(rho, rf * sMax / (1 - sMax) * 0.95);
  const Rc = rf + rho, dPhi = Math.asin(Math.min(0.999, rho / Rc));
  const mask = opts.mask;
  const floor = opts.internalHub ?? rf;

  function toothR(delta, clip) {
    const d = Math.abs(delta);
    let r;
    if (d <= psiA) r = ra;
    else if (d <= psiE) {
      const v = psiP + inv(alpha) - d;                 // inv(αr) = v
      r = rb / Math.cos(invInverse(Math.max(v, 1e-12)));
    } else if (d <= psiE + dPhi && rho > 0) {
      const u = d - (psiE + dPhi), b = Rc * Math.cos(u), disc = rho * rho - (Rc * Math.sin(u)) ** 2;
      r = disc >= 0 ? Math.max(rf, b - Math.sqrt(disc)) : rf;
      if (r > rEdge) r = rEdge;
    } else r = -1;
    if (clip !== undefined && r > clip) r = clip;
    return r;
  }
  const profile = {
    r: t => {
      const u = wrap(t - phase), i0 = Math.round(u / pitchAng);
      let r = mask ? floor : rf;
      for (let di = -1; di <= 1; di++) {
        const idx = ((i0 + di) % z + z) % z;
        let clip;
        if (mask) { const mv = mask[idx]; if (mv === 0) continue; if (mv !== 1) clip = mv; }
        const tr = toothR(u - (i0 + di) * pitchAng, clip);
        if (tr > r) r = tr;
      }
      return Math.max(r, mask ? floor : rf);
    }
  };
  const tipThickness = 2 * ra * psiA;
  return {
    m, z, alpha, x, k, rp, rb, ra, rf, phase, pitchAng, psi, profile, tipThickness, rho,
    dp: 2 * rp, db: 2 * rb, da: 2 * ra, df: 2 * rf,
    toothThicknessPitch: 2 * rp * psiP,
    outline(n) { const N = n ?? Math.max(1800, z * 140); return simplifyClosed(samplePolar(profile, N), m * 0.0015); }
  };
}

/**
 * Gear pair with profile shifts x1, x2 (V-gearing).  Returns operating
 * centre distance, operating pressure angle, tip reduction and contact ratio.
 */
export function gearPair(z1, z2, m, alpha = rad(20), x1 = 0, x2 = 0) {
  const a0 = m * (z1 + z2) / 2;
  const invAw = inv(alpha) + 2 * (x1 + x2) * Math.tan(alpha) / (z1 + z2);
  const aw = invInverse(invAw);
  const a = a0 * Math.cos(alpha) / Math.cos(aw);
  const y = (a - a0) / m;               // centre distance modification coefficient
  const k = Math.max(0, x1 + x2 - y);   // tip-reduction coefficient keeps standard clearance
  const g1 = makeGear({ m, z: z1, alpha, x: x1, k }), g2 = makeGear({ m, z: z2, alpha, x: x2, k });
  const pb = PI * m * Math.cos(alpha);
  const ga = Math.sqrt(g1.ra ** 2 - g1.rb ** 2) + Math.sqrt(g2.ra ** 2 - g2.rb ** 2) - a * Math.sin(aw);
  const eps = ga / pb;
  return { a0, a, alphaW: aw, y, k, eps, g1, g2, ratio: z2 / z1, pb, ga };
}

/** Top (truncate) the pinion of a pair so its tip land is ≥ minLand·m, then recompute the contact ratio. */
export function topPair(P, minLand = 0.25) {
  const g = P.g1; if (g.tipThickness >= minLand * g.m) return P;
  let lo = g.rp, hi = g.ra;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; const t = makeGear({ m: g.m, z: g.z, alpha: g.alpha, x: g.x, tipOverride: mid }); t.tipThickness >= minLand * g.m ? lo = mid : hi = mid; }
  const g1 = makeGear({ m: g.m, z: g.z, alpha: g.alpha, x: g.x, tipOverride: lo });
  const ga = Math.sqrt(g1.ra ** 2 - g1.rb ** 2) + Math.sqrt(P.g2.ra ** 2 - P.g2.rb ** 2) - P.a * Math.sin(P.alphaW);
  return { ...P, g1, ga, eps: ga / P.pb, topped: { from: g.ra, to: lo } };
}
