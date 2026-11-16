// ============================================================================
// common.js — building blocks shared by all counter topologies:
//   part/instance helpers, gear-pair reporting, tooth strength and carry-impact
//   checks, digit legibility, input (drive) stage design, life & bearings.
// ============================================================================
import { PI, TAU, rad, deg, fmt, clamp, circlePts, samplePolar, simplifyClosed, xform, wrap, area as polyArea } from './geom.js';
import { designCompression, designTorsion, WIRE } from './springs.js';
import { makeGear, gearPair, xMinUndercut, zMinUndercut, lewisY, STD_MODULES } from './gear.js';
import { ratchetGeometry, ratchetOutline, wedgePawl, leverOutline, roundedRect, thickPath, removeLoops, slotOutline, polyDist } from './mechanisms.js';
import { MATERIALS, pickPin } from './materials.js';
import { v, sub, frac } from './report.js';
import { figure, P as FP, C as FC, Ln, Tx } from './figs.js';

export const G = 9.81;
// --------------------------------------------------------------- basis maps
// A basis is [ex, ey, ez]: the global directions of the part's local x, y, z.
export const BASIS = {
  X: [[0, 1, 0], [0, 0, 1], [1, 0, 0]],      // local z → global +X (drum axis)
  Z: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]],     // local z → global +Z (dial arbors), local x up
  I: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
};
export const mulMV = (M, p) => [0, 1, 2].map(i => M[0][i] * p[0] + M[1][i] * p[1] + M[2][i] * p[2]);
export const mulMM = (A, B) => B.map(col => mulMV(A, col));     // A·B (columns)
export const basisAbout = (axis) => {                            // local z along an arbitrary global axis
  const z = axis; const t = Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = norm(cross(t, z)), y = cross(z, x); return [x, y, z];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };

// --------------------------------------------------------------- parts
export const circ = (r, c = [0, 0]) => ({ c, r });
export function feat(name, outer, z0, z1, holes = [], extra = {}) { return { name, outer, z0, z1, holes, ...extra }; }
export function part(id, name, qty, mat, features, opts = {}) {
  return { ...opts, id, name, qty, mat, features, table: opts.table ?? [], notes: opts.notes ?? [], kind: opts.kind ?? 'extruded', group: opts.group ?? 'Mechanism', std: opts.std ?? false };
}
export function shaftPart(id, name, qty, d, L, mat = 'SS303', notes = []) {
  return part(id, name, qty, mat, [feat('Shaft', circlePts(0, 0, d / 2, 48), 0, L)], { kind: 'shaft', shaft: { d, L }, group: 'Shafts & pins', table: [['Diameter', `Ø${fmt(d)} h8`], ['Length', `${fmt(L, 2)} mm`]], notes });
}
export const inst = (part, key, pos, basis, opts = {}) => ({ part, key, pos, basis, rot0: opts.rot0 ?? 0, spin: opts.spin ?? null, explode: opts.explode ?? [0, 0, 0], hideInExplode: false, ...opts });

/** Gear outline for a part feature: outline + bore */
export function gearOutline(g) { return g.outline(); }

// ---------------------------------------------------------- gear reporting
export function reportGearPair(rep, title, P, names, b, extraNote = '') {
  const { g1, g2 } = P;
  rep.table([
    ['Module', v('m'), P.g1.m, 'mm', 'ISO 54 series (fine-pitch instrument range)'],
    ['Pressure angle', 'α', deg(g1.alpha), '°', 'standard 20° rack'],
    [`Teeth ${names[0]} / ${names[1]}`, `${sub('z', 1)} / ${sub('z', 2)}`, `${g1.z} / ${g2.z}`, '', `ratio ${fmt(P.ratio, 4)}`],
    [`Profile shift ${names[0]} / ${names[1]}`, `${sub('x', 1)} / ${sub('x', 2)}`, `${fmt(g1.x, 3)} / ${fmt(g2.x, 3)}`, '', 'x·m = radial offset of the generating rack'],
    ['Pitch diameters', `${sub('d', 1)} / ${sub('d', 2)}`, `${fmt(g1.dp)} / ${fmt(g2.dp)}`, 'mm', 'd = m·z'],
    ['Base diameters', `${sub('d', 'b1')} / ${sub('d', 'b2')}`, `${fmt(g1.db)} / ${fmt(g2.db)}`, 'mm', 'd_b = d·cos α'],
    ['Tip diameters', `${sub('d', 'a1')} / ${sub('d', 'a2')}`, `${fmt(g1.da)} / ${fmt(g2.da)}`, 'mm', 'd_a = d + 2m(1 + x − k)'],
    ['Root diameters', `${sub('d', 'f1')} / ${sub('d', 'f2')}`, `${fmt(g1.df)} / ${fmt(g2.df)}`, 'mm', 'd_f = d − 2m(1.25 − x)'],
    ['Operating pressure angle', sub('α', 'w'), deg(P.alphaW), '°', 'from inv α_w (below)'],
    ['Centre distance', sub('a', 'w'), P.a, 'mm', `standard a₀ = ${fmt(P.a0)} mm`],
    ['Tip reduction coefficient', v('k'), P.k, '', 'keeps the standard 0.25·m tip clearance'],
    ['Contact ratio', 'ε<sub>α</sub>', P.eps, '', 'must exceed ≈1.1 for continuous drive'],
    ['Tip thickness (smaller gear)', sub('s', 'a1'), g1.tipThickness, 'mm', `= ${fmt(g1.tipThickness / g1.m, 2)}·m (≥ 0.25·m recommended)`],
    ['Face width', v('b'), b, 'mm', ''],
  ]);
  rep.ok(P.eps >= 1.1, `Contact ratio ε = ${fmt(P.eps, 2)} ≥ 1.1: at least one tooth pair is always in contact.`, `Contact ratio ε = ${fmt(P.eps, 2)} is below 1.1: motion transfer may be rough; increase tooth count or reduce profile shift.`, 'warn');
  rep.ok(g1.tipThickness >= 0.2 * g1.m, `Pinion tip thickness ${fmt(g1.tipThickness, 3)} mm ≥ 0.2·m (teeth are not pointed).`, `Pinion tip thickness ${fmt(g1.tipThickness, 3)} mm < 0.2·m: tooth tips are nearly pointed; the tool truncates the tip (topping) — accepted for instrument gearing but check moulding/hobbing capability.`, 'warn');
  if (extraNote) rep.note(extraNote);
}

export function explainInvolute(rep) {
  rep.p(`Every gear in this program uses the <b>involute</b> tooth form. An involute is the curve traced by the end of a taut string unwound from a circle (the <i>base circle</i>, ${sub('d', 'b')} = ${v('d')}·cos α). Two involute flanks in contact always touch on one straight line (the <i>line of action</i>) that is tangent to both base circles, so the angular-velocity ratio is exactly constant (${sub('ω', 1)}/${sub('ω', 2)} = ${sub('z', 2)}/${sub('z', 1)}) even if the centre distance is slightly wrong. That tolerance to assembly error is why involute gears are the default choice, even for tiny counter gears.`);
  rep.p(`<b>Undercut and profile shift.</b> When a pinion with few teeth is generated by a rack cutter, the cutter tip removes material below the base circle and weakens the root. With a 20° rack this happens below ${sub('z', 'min')} = 2/sin²α ≈ ${fmt(zMinUndercut(), 1)} teeth. Counter pinions (6–12 teeth) avoid it by shifting the cutter outwards by ${v('x')}·${v('m')}:`);
  rep.eq(`${sub('x', 'min')} = 1 − ${frac(`${v('z')}·sin²α`, '2')}`, 'minimum profile-shift coefficient to avoid undercut');
  rep.p(`A positive shift makes the teeth thicker at the root and thinner at the tip, and pushes the gears apart. The new working centre distance follows from the involute function inv α = tan α − α:`);
  rep.eq(`inv ${sub('α', 'w')} = inv α + 2 tan α ${frac(`${sub('x', 1)} + ${sub('x', 2)}`, `${sub('z', 1)} + ${sub('z', 2)}`)} ,&nbsp;&nbsp; ${sub('a', 'w')} = ${sub('a', 0)} ${frac('cos α', `cos ${sub('α', 'w')}`)}`);
  rep.p(`The <b>contact ratio</b> is the average number of tooth pairs in contact: the length of the path of contact divided by the base pitch ${sub('p', 'b')} = π·m·cos α.`);
  rep.eq(`ε<sub>α</sub> = ${frac(`${'√'}(${sub('r', 'a1')}² − ${sub('r', 'b1')}²) + √(${sub('r', 'a2')}² − ${sub('r', 'b2')}²) − ${sub('a', 'w')} sin ${sub('α', 'w')}`, 'π m cos α')}`);
}

/** Choose a pinion shift: enough to avoid undercut, limited to keep the tip ≥ 0.25 m where possible. */
export function pinionShift(z, alpha = rad(20)) { return Math.max(0, xMinUndercut(z, alpha)); }

// --------------------------------------------------- tooth strength & impact
/**
 * Lewis bending + dynamic factor + carry-impact estimate.
 *  Ft    static tangential force [N]
 *  v     pitch-line velocity [m/s]
 *  Jeq   inertia reflected to the driven gear [kg·mm²]
 *  r     pitch radius of the driven member [mm]
 *  b, m, z, x, mat
 */
export function toothStrength({ Ft, vel, b, m, z, x, mat, impactVel = 0, Jeq = 0, r = 1 }) {
  const M = MATERIALS[mat], Y = lewisY(z, x);
  const Kv = (3.05 + vel) / 3.05;                      // Barth dynamic factor (Shigley Eq. 14-4a)
  const sigma = Kv * Ft / (b * m * Y);
  // carry impact: velocity step Δv against tooth stiffness k (ISO 6336 single-pair stiffness c' scaled by E)
  const cprime = 14 * M.E / 206000;                     // N/(mm·µm)
  const k = cprime * b * 1000;                          // N/mm
  const meq = Jeq / (r * r);                            // kg·mm² / mm² → effective mass [kg]
  // F = Δv·√(k·m): Δv [mm/s], k [N/mm], m [kg] → convert: N/mm = 1000 N/m
  const Fimp = impactVel > 0 ? (impactVel / 1000) * Math.sqrt(k * 1000 * meq) : 0;
  const sigImp = Fimp / (b * m * Y);
  const sf = M.sb / Math.max(1e-9, sigma + sigImp);
  return { Y, Kv, sigma, Fimp, sigImp, sf, sb: M.sb, k, cprime };
}

// ------------------------------------------------------------ legibility
export function reportLegibility(rep, h, opts = {}) {
  const arcmin = rad(1 / 60);
  const dMin = h / Math.tan(16 * arcmin), dPref = h / Math.tan(24 * arcmin);
  rep.p(`Legibility follows the human-engineering rule that a character should subtend a visual angle of at least about 16 arc-minutes, with 20–24′ preferred (MIL-STD-1472 / human-factors practice). Stroke width is taken as ≈1/7 of the height and the width ≈0.6 of the height for a clear numeric font.`);
  rep.eq(`${sub('d', 'max')} = ${frac(sub('h', 'c'), 'tan 16′')} &nbsp;&nbsp; (comfortable: ${frac(sub('h', 'c'), 'tan 24′')})`);
  rep.table([
    ['Character height', sub('h', 'c'), h, 'mm', opts.hNote ?? ''],
    ['Character width', sub('w', 'c'), 0.6 * h, 'mm', '≈ 0.6·h'],
    ['Stroke width', sub('t', 's'), h / 7, 'mm', '≈ h/7'],
    ['Max. reading distance', sub('d', 'max'), dMin / 1000, 'm', '16′ visual angle'],
    ['Comfortable reading distance', sub('d', 'pref'), dPref / 1000, 'm', '24′ visual angle'],
  ]);
  return { dMin, dPref };
}

// ------------------------------------------------------------ input stage
/**
 * Design the drive stage that turns the units wheel / arbor.
 * ctx: { type, countsPerRev, rpmIn, mat, matShaft, Tout [N·mm], Rspace [mm radius available
 *        on the free side], tZone [mm axial], dShaft, rep, lever (mm) }
 * Returns parts and instances in the DRIVE frame (local z = driven axis, free side = −x).
 */
export function designInput(ctx) {
  const { rep, mat } = ctx; const M = MATERIALS[mat];
  const k = ctx.countsPerRev, i = 10 / k;               // required reduction input → units member
  let type = ctx.type;
  const out = { parts: [], inst: [], featuresOnDriven: [], width: 0, below: 0, type, ratio: i, eta: 1, Tin: 0, kin: () => ({}) };
  rep.sec('input', 'Input / drive stage', '⚙');
  rep.p(`The units member must turn one revolution per 10 counts. With the requested <b>${fmt(k)} count(s) per input ${type === 'ratchet' ? 'stroke' : 'revolution'}</b> the drive must provide the reduction:`);
  rep.eq(`${v('i')} = ${frac(`${sub('n', 'in')}`, `${sub('n', 'units')}`)} = ${frac('10', `${sub('k', 'c')}`)} = ${fmt(i, 4)}`, 'k<sub>c</sub> = counts per input revolution');

  if (type === 'auto') type = Math.abs(i - 1) < 1e-9 ? 'direct' : (i <= 6 && i >= 1 / 6 ? 'spur' : 'worm');
  out.type = type;
  const zoneZ = 0.4; // clearance from the driven member's side face
  if (type === 'direct') {
    if (Math.abs(i - 1) > 1e-9) rep.check('fail', `Direct drive needs 10 counts per revolution; you asked for ${fmt(k)}. Choose spur, worm or "auto".`);
    rep.p(`<b>Direct coupling.</b> The input shaft is the units member's own shaft; the units member is keyed to it with a D-flat (other wheels run free on the shaft). One input revolution = 10 counts.`);
    out.featuresOnDriven.push({ dflat: true });
    out.width = 0; out.Tin = ctx.Tout; out.eta = 1;
    out.kin = (unitsAngle) => ({ input: unitsAngle });
    rep.table([['Input torque (worst-case carry)', sub('T', 'in'), out.Tin, 'N·mm', 'equals the units-member torque']]);
    return out;
  }
  if (type === 'spur') {
    // find integer teeth with minimal ratio error
    let best = null;
    for (let z1 = 10; z1 <= 40; z1++) {
      const z2 = Math.round(z1 * i); if (z2 < 10 || z2 > 160) continue;
      const err = Math.abs(z2 / z1 - i) / i; const score = err * 1e3 + (z1 + z2) * 1e-3;
      if (!best || score < best.score) best = { z1, z2, err, score };
    }
    const { z1, z2 } = best;
    const x1 = Math.max(0, xMinUndercut(z1)), x2 = Math.max(0, xMinUndercut(z2));
    // module: driven gear must fit inside the available radius
    // driven gear must clear the transfer shaft (Rdriven); pinion must stay inside the envelope (Rspace)
    const fitsS = mm => { const Q = gearPair(z1, z2, mm, rad(20), x1, x2); return Q.g2.ra <= ctx.Rdriven && Q.a + Q.g1.ra <= ctx.Rspace; };
    const mFit = STD_MODULES.filter(fitsS).pop();
    let m = mFit ?? 0.2;
    const P = gearPair(z1, z2, m, rad(20), x1, x2);
    if (mFit === undefined) rep.check('fail', `A single spur stage of ${z2}:${z1} does not fit: even at module ${m} the driven gear is Ø${fmt(P.g2.da, 1)} mm, but only Ø${fmt(2 * ctx.Rdriven, 1)} mm is free beside the units member (and ${fmt(ctx.Rspace, 1)} mm radially for the pinion). Use the worm drive (or "auto") for this ratio, or change the counts per revolution.`);
    const b = Math.max(1.2, 3 * m);
    out.width = b + zoneZ; out.below = P.a + P.g1.ra;
    out.eta = 0.98; out.Tin = ctx.Tout / (P.ratio * out.eta);
    rep.p(`<b>Spur gear reduction.</b> An input pinion (${z1} T) on a parallel input shaft drives a ${z2} T gear fixed to the units member. The tooth counts are the integer pair closest to the required ratio.`);
    reportGearPair(rep, '', P, ['input pinion', 'driven gear'], b);
    rep.table([
      ['Actual ratio', v('i'), P.ratio, '', `error ${fmt(best.err * 100, 3)} %`],
      ['Mesh efficiency', 'η', out.eta, '', 'well-made spur mesh'],
      ['Input torque (worst-case carry)', sub('T', 'in'), out.Tin, 'N·mm', `T_in = T_units / (i·η)`],
    ]);
    if (best.err > 1e-9) rep.check('warn', `Spur ratio ${z2}/${z1} differs from ${fmt(i, 4)} by ${fmt(best.err * 100, 3)} % — the counter will drift; use the worm option for an exact ratio.`);
    const ph = PI / z2;
    const gDriven = makeGear({ m, z: z2, x: x2, k: P.k, phase: PI + ph });     // space at −x (toward pinion)
    const gPin = makeGear({ m, z: z1, x: x1, k: P.k, phase: 0 });              // tooth at +x (toward driven)
    const lig = gPin.rf - ctx.dShaftIn / 2, ligMin = Math.max(0.6, m), pinInt = lig < ligMin;
    if (pinInt) rep.note(`The ${z1}-tooth input pinion's root circle (r = ${fmt(gPin.rf, 2)} mm) leaves only ${fmt(lig, 2)} mm of wall round a Ø${ctx.dShaftIn} shaft (minimum max(0.6 mm, m) = ${fmt(ligMin, 2)}). So the pinion is cut integral with the input shaft: a one-piece pinion shaft, turned in brass or moulded.`);
    // (the shaft extents zs0…zs1 are set just below; a one-piece pinion shaft carries its journal as a feature)
    const so = ctx.shaftOut ?? { dir: 1, wall: 1.5, ext: 6 };
    const zs0 = so.dir > 0 ? zoneZ - 0.2 : -(so.wall + so.ext), zs1 = so.dir > 0 ? out.width + so.wall + so.ext : zoneZ + b + 0.3;
    out.parts.push(part('in_gear', pinInt ? `Input pinion shaft ${z1}T m${m} (one piece)` : `Input pinion ${z1}T m${m}`, 1, pinInt ? 'BRASS' : mat,
      [feat('Pinion', gPin.outline(), 0, b, pinInt ? [] : [circ(ctx.dShaftIn / 2)]),
        // journals on both sides of the teeth (never through them: the shaft may be larger than the root circle)
        ...(pinInt ? [[zs0 - zoneZ, 0], [b, zs1 - zoneZ]].filter(z => z[1] - z[0] > 0.05).map(z => feat('Shaft journal', circlePts(0, 0, ctx.dShaftIn / 2, 48), z[0], z[1])) : [])],
      { table: [...gearTable(gPin, b), ...(pinInt ? [['Shaft', `Ø${fmt(ctx.dShaftIn)} h8 × ${fmt(zs1 - zs0, 2)}`]] : [])], group: 'Input stage', color: MATERIALS[pinInt ? 'BRASS' : mat].color, notes: pinInt ? ['Teeth cut on the input shaft (pinion shaft); the shaft runs in the frame plate on the drive side.'] : [] }));
    // The input shaft starts at the pinion and leaves through the frame plate on the drive side (it must not cross the
    // units member).  shaftOut: dir +1 = plate beyond the drive zone, −1 = plate behind it; wall = gap + plate; ext = stub outside.
    out.shaftHole = { c: [-P.a, 0], r: (ctx.dShaftIn + 0.02) / 2, note: `Ø${fmt(ctx.dShaftIn + 0.02, 2)} hole: input-shaft bearing.` };
    if (!pinInt) out.parts.push(shaftPart('in_shaft', 'Input shaft', 1, ctx.dShaftIn, zs1 - zs0, 'SS303', ['Runs in the frame plate on the drive side; the pinion is overhung.']));
    out.featuresOnDriven.push({ gear: gDriven, b, z0: zoneZ, z1: zoneZ + b, name: `Driven gear ${z2}T` });
    out.inst.push(inst('in_gear', 'in_gear', [-P.a, 0, zoneZ], BASIS.I, { spin: 'input', explode: [-6, 0, 6] }));
    if (!pinInt) out.inst.push(inst('in_shaft', 'in_shaft', [-P.a, 0, zs0], BASIS.I, { spin: 'input', explode: [-6, 0, 12] }));
    out.kin = (unitsAngle) => ({ input: -unitsAngle * P.ratio });
    out.gearData = { z1, z2, m, a: P.a };
    return out;
  }
  if (type === 'worm') {
    let s = 1; while (i * s < 18 && s < 4) s++;
    const z2 = Math.round(i * s), err = Math.abs(z2 / s - i) / i;
    if (z2 < 17) rep.check('fail', `A worm needs at least ≈17–20 wheel teeth to avoid undercut and weak teeth; this ratio (${fmt(i, 3)}:1) only gives ${z2}. A worm is the wrong drive for so few counts per revolution: choose direct, spur or "auto".`);
    // diameter quotient q = d1/m: compact instrument worm (8), raised if needed so the worm root clears its shaft bore
    // (root ligament ≥ max(0.6 mm, m)); if even q = 20 is not enough the worm is cut integral with its shaft.
    // A register should not be back-driven by vibration, so prefer a self-locking lead angle (tan γ = z1/q < tan ρ′) when it fits.
    const phiL = Math.atan(M.mu / Math.cos(rad(20))), qLock = Math.ceil(s / Math.tan(0.95 * phiL));
    const qBase = mm => Math.min(20, Math.max(8, Math.ceil((ctx.dShaftIn + 2 * Math.max(0.6, mm)) / mm + 2.5)));
    const fitsQ = (mm, qq) => mm * (z2 + 2) / 2 <= ctx.Rdriven && mm * (z2 / 2 + qq + 1) <= ctx.Rspace;
    const mLock = qLock <= 16 ? STD_MODULES.filter(mm => fitsQ(mm, Math.max(qBase(mm), qLock))).pop() : undefined;
    const mFree0 = STD_MODULES.filter(mm => fitsQ(mm, qBase(mm))).pop(), mFree = mFree0 ?? 0.2;
    if (mFree0 === undefined) rep.check('fail', `The worm drive does not fit: a ${z2}-tooth worm wheel at the smallest module (0.2) is Ø${fmt(0.2 * (z2 + 2), 1)} mm, but only Ø${fmt(2 * ctx.Rdriven, 1)} mm is free beside the units member. Increase the counts per revolution or the envelope height.`);
    // keep self-locking unless it costs more than one module step
    const useLock = mLock !== undefined && mLock >= 0.8 * mFree;
    let m = useLock ? mLock : mFree;
    const q = useLock ? Math.max(qBase(m), qLock) : qBase(m);
    const wormIntegral = q * m - 2.5 * m - ctx.dShaftIn < 2 * Math.max(0.6, m) - 1e-9;
    const d1 = q * m, d2 = m * z2, a = (d1 + d2) / 2;
    const lam = Math.atan(s / q), mu = M.mu, an = rad(20);
    const phi = Math.atan(mu / Math.cos(an));
    const eta = Math.tan(lam) / Math.tan(lam + phi);
    const selfLock = lam < phi;
    const b2 = Math.max(1.5, 0.75 * d1);
    const Lw = Math.max((11 + 0.06 * z2) * m, 4 * m * Math.PI);
    const ra1 = d1 / 2 + m, cz = ra1 + Math.max(0.3, ctx.cl ?? 0.3);   // worm needs its full tip diameter of axial room
    out.width = 2 * cz; out.below = a + ra1;
    out.eta = eta; out.Tin = ctx.Tout / ((z2 / s) * eta);
    rep.p(`<b>Worm drive.</b> A ${s}-start worm (axis perpendicular to the counter axis) drives a ${z2}-tooth worm wheel fixed to the units member. A worm gives a large, exact ratio in one stage, which is why mechanical odometers and flow-meter registers use one. Geometry follows DIN 3975 with diameter quotient q = d₁/m.`);
    rep.eq(`${v('i')} = ${frac(sub('z', 2), sub('z', 1))}, &nbsp; tan γ = ${frac(sub('z', 1), v('q'))}, &nbsp; ${sub('a', '')} = ${frac(`${sub('d', 1)} + ${sub('d', 2)}`, '2')}, &nbsp; η = ${frac('tan γ', 'tan(γ + ρ′)')}, &nbsp; ρ′ = atan${frac('μ', `cos ${sub('α', 'n')}`)}`);
    rep.table([
      ['Worm starts', sub('z', 1), s, '', ''], ['Worm wheel teeth', sub('z', 2), z2, '', ''],
      ['Ratio', v('i'), z2 / s, '', err > 1e-9 ? `error ${fmt(err * 100, 3)} %` : 'exact'],
      ['Axial module', v('m'), m, 'mm', ''], ['Diameter quotient', v('q'), q, '', useLock && q >= qLock && q > 8 ? 'raised for self-locking' : q > 8 ? 'raised so the worm root clears its shaft' : 'DIN 3976 preferred'],
      ['Worm pitch diameter', sub('d', 1), d1, 'mm', 'd₁ = q·m'], ['Wheel pitch diameter', sub('d', 2), d2, 'mm', 'd₂ = z₂·m'],
      ['Centre distance', v('a'), a, 'mm', ''], ['Lead angle', 'γ', deg(lam), '°', ''],
      ['Friction angle', 'ρ′', deg(phi), '°', `μ = ${mu} (${M.name.split(' ')[0]} on steel)`],
      ['Efficiency (worm driving)', 'η', eta, '', ''], ['Worm length', sub('L', '1'), Lw, 'mm', 'L ≥ (11 + 0.06·z₂)·m'],
      ['Input torque (worst-case carry)', sub('T', 'in'), out.Tin, 'N·mm', 'T_in = T_units / (i·η)'],
    ]);
    rep.check(selfLock ? 'ok' : 'warn', selfLock ? `Worm is self-locking (γ = ${fmt(deg(lam), 2)}° < ρ′ = ${fmt(deg(phi), 2)}°): the counter cannot be back-driven from the wheels — good for tamper resistance.` : `Worm is not self-locking (γ > ρ′): vibration could back-drive the register. Acceptable if the input is always connected.`);
    const gW = makeGear({ m, z: z2, x: 0, phase: PI + PI / z2, backlash: 0.1 * m });   // circumferential backlash allowance j ≈ 0.1·m
    // wheel teeth helical at the lead angle so they follow the worm thread (throat not modelled)
    out.featuresOnDriven.push({ gear: gW, b: b2, z0: cz - b2 / 2, z1: cz + b2 / 2, twist: Math.tan(lam) / (d2 / 2), hubR: Math.max(ctx.dShaft / 2 + 1, 0.5 * d2 - 2 * m), name: `Worm wheel ${z2}T` });
    rep.p(`The worm is centred on the wheel's mid-plane, and the drive zone is given the worm's full tip diameter (${fmt(2 * ra1, 2)} mm) plus clearance, so the worm clears the drum and the side plate. The wheel teeth are cut helically at the lead angle γ (right-hand, matching the worm), thinned by a backlash allowance j = 0.1·m = ${fmt(0.1 * m, 3)} mm.`);
    if (wormIntegral) rep.note(`The worm root (Ø${fmt(d1 - 2.5 * m, 2)}) leaves less than ${fmt(Math.max(0.6, m), 2)} mm of wall round a Ø${ctx.dShaftIn} shaft, so the worm is cut integral with its shaft (a one-piece turned worm shaft).`);
    out.parts.push(part('worm', wormIntegral ? `Worm shaft ${s}-start m${m} (one piece)` : `Worm ${s}-start m${m}`, 1, 'BRASS', [feat('Worm', circlePts(0, 0, d1 / 2 + m, 48), 0, Lw, wormIntegral ? [] : [circ(ctx.dShaftIn / 2)])],
      { kind: 'worm', table: [['Type', `ZA worm, ${s} start(s), right-hand`], ['Axial module', `${m}`], ['d₁ / d_a1 / d_f1', `${fmt(d1)} / ${fmt(d1 + 2 * m)} / ${fmt(d1 - 2.5 * m)}`], ['Lead', `${fmt(PI * m * s)} mm`], ['Lead angle', `${fmt(deg(lam), 2)}°`], ['Length', `${fmt(Lw)} mm`]], group: 'Input stage', worm: { m, s, d1, L: Lw, rb: wormIntegral ? 0 : ctx.dShaftIn / 2 } }));
    out.parts.push(shaftPart('in_shaft', wormIntegral ? 'Worm shaft blank (the worm thread is cut on this shaft)' : 'Input (worm) shaft', 1, ctx.dShaftIn, Lw + 12, 'SS303', wormIntegral ? ['One piece with the worm: the part "worm" gives the thread geometry to cut at mid-length, it is not a separate piece.'] : []));
    // worm axis along local y, centre at (−a, 0, zoneZ + b2/2)
    const wb = [[1, 0, 0], [0, 0, 1], [0, -1, 0]]; // local z of worm → −y
    out.inst.push(inst('worm', 'worm', [-a, Lw / 2, cz], wb, { spin: 'input', explode: [-8, 0, 0] }));
    out.inst.push(inst('in_shaft', 'in_shaft', [-a, (Lw + 12) / 2, cz], wb, { spin: 'input', explode: [-8, 0, 0] }));
    out.kin = (unitsAngle) => ({ input: -unitsAngle * (z2 / s) });
    out.gearData = { z2, s, m, a, cz };
    return out;
  }
  if (type === 'ratchet') {
    const N = Math.round(10 / k);
    if (Math.abs(N - 10 / k) > 1e-9) rep.check('fail', `A ratchet needs an integer number of teeth per revolution (10 / counts-per-stroke); ${fmt(k)} counts per stroke gives ${fmt(10 / k, 3)}. Use 0.5, 1, 2 or 2.5.`);
    if (N < 4) rep.check('fail', `A stroke drive cannot add ${fmt(k)} counts per press: that needs a ${N}-tooth ratchet and a lever swing of ${fmt(360 / Math.max(1, N) + 6, 0)}°. Use at most 2.5 counts per stroke (4 teeth), or a geared drive.`);
    const obst = ctx.obstacles ?? [];
    let Ro = Math.min(ctx.Rdriven * 0.95, ctx.Rspace * 0.92);
    for (const o of obst) Ro = Math.min(Ro, Math.hypot(...o.c) - o.r - 0.5);
    const mu = Math.max(M.mu, MATERIALS.STEEL.mu);              // steel pawl on the ratchet material
    const gam = Math.max(rad(12), Math.atan(mu) + rad(6));       // engagement angle: tan γe must exceed μ with margin
    const r = ratchetGeometry(N, Ro, { gamma: 0 });               // radial tooth faces
    const b = Math.max(1.5, 0.12 * Ro);
    const over = rad(6), stroke = TAU / N + over;
    if (r.h < 0.5) rep.check('warn', `The ${N}-tooth ratchet has teeth only ${fmt(r.h, 2)} mm deep on a Ø${fmt(2 * Ro, 1)} mm wheel, too fine for a reliable pawl (≥ 0.5 mm). Use more counts per stroke or a larger counter.`);
    out.eta = 0.9; out.Tin = ctx.Tout / 0.9;
    // ---------------------------------------------------------- pawls
    const bossR = Math.max(1, r.h * 0.8);
    const pivR = Ro + bossR + 0.3;
    // drive-pawl position on the lever: nominally straight down (free side); turned away from any shaft its sweep would hit
    let leverAng = PI, bestC = -Infinity;
    for (let dA = 0; dA <= 60; dA += 5) for (const sg of dA ? [1, -1] : [1]) {
      const a0 = PI + sg * rad(dA); let c = Infinity;
      for (const o of obst) {
        const ro = Math.hypot(...o.c); if (ro - o.r > pivR + 2 * bossR + 1) continue;
        const ao = Math.atan2(o.c[1], o.c[0]), d1 = wrap(ao - a0), d2 = wrap(ao - (a0 - stroke));
        const inside = d1 <= 0 && d2 >= 0;                  // obstacle angle within [a0 − s, a0]
        const ang = inside ? 0 : Math.min(Math.abs(d1), Math.abs(d2));
        c = Math.min(c, ang * pivR - o.r - 2 * bossR - 0.5);
      }
      const score = Math.min(c, 5) - 0.02 * dA;
      if (score > bestC) { bestC = score; leverAng = a0; }
    }
    // wedge-nosed pawl seated in a tooth space; pivot placed for the engagement angle γe (see wedgePawl)
    const pawlW = Math.max(1, r.h * 0.9);
    const PW = wedgePawl(r, pivR, pawlW, bossR, gam);
    const delta = PW.delta, selfEngage = Math.tan(PW.gEff) > mu;
    const noseAng = leverAng - delta;
    // At rest the lever is retracted by the overtravel, so the drive pawl sits `over` behind the face it will push;
    // the wheel is held by the holding pawl, which is seated on a face.  Faces therefore lie at noseAng − over − k·pitch.
    const faceAng = noseAng - over;
    const tooth = xform(ratchetOutline(r, 0), faceAng);
    out.featuresOnDriven.push({ outline: tooth, b, z0: 0, z1: zoneZ + b, name: `Ratchet ${N}T` });
    const piv = [pivR * Math.cos(leverAng), pivR * Math.sin(leverAng)];
    const nose = xform([PW.nose], noseAng)[0];
    const pawl = xform(PW.outline, noseAng);
    const pinD = pickPin(Math.max(0.8, r.h * 0.6));
    const lift = PW.lift;                                          // largest swing while riding over a tooth
    // ---------------------------------------------------------- lever & plunger geometry (drive frame: x up, y front)
    // The button is pressed DOWN; counting is CW (−θ), so the lever tip must sit BEHIND the axis (−y):
    // rest angle θr = −90° + s/2, end of stroke −90° − s/2.  Pin travel (vertical) T = 2·L·sin(s/2).
    const thR = -PI / 2 + stroke / 2, sh = Math.sin(stroke / 2), ch = Math.cos(stroke / 2);
    const pinT = pickPin(Math.max(1.0, Math.min(2, 0.11 * (ctx.lever ?? 12))));
    const dStem = Math.max(2, Math.round(Math.min(3.5, 0.2 * (ctx.lever ?? 12)) * 2) / 2);
    const hy = pinT + 2.0, wall = 1.0;
    const wl = Math.max(ctx.dShaft + 2.2, pinD + 1.8, 2.4);
    const Tgoal = 6;                                         // typical tally / stroke-counter button travel
    // Lever length: aim for ≈6 mm travel. Behind the axis there may be another shaft (pinion/countershaft).
    // Prefer a short lever whose yoke stays IN FRONT of that shaft; otherwise reach BEHIND it with a cranked arm.
    const yokeHalf0 = (pinT + 0.3 + 2 * wall) / 2;
    const Lmin = (ctx.dShaft / 2 + 0.5 + yokeHalf0) / ch;
    const LT = Tgoal / (2 * sh);
    let Lfront = Infinity;
    for (const o of obst) if (o.c[1] < 0) Lfront = Math.min(Lfront, Math.hypot(...o.c) - o.r - Math.max(yokeHalf0 + 0.4, wl / 2 + 0.4));
    let L, reach = 'front';
    if (ctx.lever) L = ctx.lever;
    else if (LT <= Lfront) L = Math.max(LT, Lmin);
    else if (Lfront >= Math.max(Lmin, 3.5 / (2 * sh))) L = Lfront;
    else { reach = 'behind'; L = LT; for (const o of obst) if (o.c[1] < 0) L = Math.max(L, (Math.hypot(...o.c) + o.r + 0.6 + (L * (1 - ch) + pinT + 0.3) / 2 + wall) / ch); }
    if (ctx.lever && ctx.lever > Lfront) { reach = 'behind'; let Lb = ctx.lever; for (const o of obst) if (o.c[1] < 0) Lb = Math.max(Lb, (Math.hypot(...o.c) + o.r + 0.6 + (Lb * (1 - ch) + pinT + 0.3) / 2 + wall) / ch); if (Lb > ctx.lever + 1e-6) rep.check('warn', `Requested lever length ${fmt(ctx.lever, 1)} mm would put the plunger yoke on the shaft behind the counter; using ${fmt(Lb, 1)} mm (reaching behind it).`); L = Lb; }
    if (L < Lmin) { rep.check('warn', `Lever length ${fmt(L, 1)} mm is too short for the yoke to clear the main shaft; using ${fmt(Lmin, 1)} mm.`); L = Lmin; }
    const T = 2 * L * sh, slip = L * (1 - ch), yp = -L * (1 + ch) / 2;
    // does an obstacle sit inside the sector swept by a straight arm?  → hook the arm underneath it
    const inSweep = o => { const ao = Math.atan2(o.c[1], o.c[0]), ro = Math.hypot(...o.c); return ro < L + o.r + wl / 2 && wrap(ao - (thR - stroke)) > -((o.r + wl / 2 + 0.4) / ro) && wrap(ao - thR) < (o.r + wl / 2 + 0.4) / ro; };
    const blockers = obst.filter(inSweep);
    let psi = thR;
    for (const o of blockers) { const ro = Math.hypot(...o.c), ao = Math.atan2(o.c[1], o.c[0]); psi = Math.min(psi, ao - (o.r + wl / 2 + 0.5) / ro); }
    const path = [piv, [0, 0]];
    if (blockers.length && reach === 'behind') { const nA = 24; for (let i = 0; i <= nA; i++) { const t = psi + (thR - psi) * i / nA; path.push([L * Math.cos(t), L * Math.sin(t)]); } }
    else path.push([L * Math.cos(thR), L * Math.sin(thR)]);
    // sharp bends make the offset outline cross itself in small loops: cut them out; a large loss means the arm really folds
    const lever0 = thickPath(path, wl), lever = removeLoops(lever0), lost = 1 - Math.abs(polyArea(lever)) / Math.abs(polyArea(lever0));
    if (lost > 0.03) rep.check('fail', `The cranked stroke lever folds over itself: there is not enough room to pass the shaft behind the counter with a ${fmt(L, 1)} mm lever. Enter a longer lever length, or allow a larger envelope so the space round the shaft grows.`);
    const tipP = [L * Math.cos(thR), L * Math.sin(thR)];
    // holding pawl (frame-mounted): choose the tooth position farthest from the lever, pawl and obstacles
    const hCand = [];
    // the button cap and return spring stand above the bushing and are wide enough to cross the pawl plane:
    // keep the holding pawl (seated and swung out) clear of that column
    const colX0 = L * Math.cos(thR) + hy / 2 + 0.8 + Math.max(3, 1.5 * dStem) + 0.3, colHalf = (dStem + 6.8) / 2 + 0.3;
    for (let kk = 1; kk < N; kk++) {
      const hA = faceAng - kk * TAU / N, hP = [pivR * Math.cos(hA + delta), pivR * Math.sin(hA + delta)];
      const hN = xform([PW.nose], hA)[0];
      const poly = xform(xform(PW.outline, hA), 0, hP[0], hP[1]);
      let c = Infinity;
      for (const o of obst) c = Math.min(c, ...poly.map(p => Math.hypot(p[0] - o.c[0], p[1] - o.c[1]) - o.r));
      for (const p of [...poly, ...xform(xform(PW.outline, hA + lift), 0, hP[0], hP[1])]) c = Math.min(c, Math.max(colX0 - p[0], Math.abs(p[1] - yp) - colHalf));
      if (ctx.holdPinCrosses) for (let j = 0; j <= 8; j++) { const lv = xform(lever, -stroke * j / 8); c = Math.min(c, polyDist(hP, lv) - pinD / 2, Math.abs(hP[1] - yp) - dStem / 2 - pinD / 2 - 0.3 + (hP[0] < 0 ? 5 : 0)); }
      c = Math.min(c, Math.hypot(hP[0] - piv[0], hP[1] - piv[1]) - 2 * bossR - 1);
      hCand.push({ kk, hA, hP, hN, poly, c });
    }
    hCand.sort((p, q) => q.c - p.c);
    const H = hCand[0], hPiv = H.hP;
    const hold = xform(PW.outline, H.hA);
    // axial planes: A ratchet + pawls | B lever | C plunger yoke + stem
    const zA = zoneZ, zB = zoneZ + b + 0.2, bl = b, zC = zB + bl + 0.2, ty = dStem, zc = zC + ty / 2;
    const width = zC + ty + 1.0;
    // ---------------------------------------------------------- force at the button
    const Fdrive = ctx.Tout / (0.9 * L * ch);                 // worst-case carry torque at the stroke ends (arm L·cos(s/2))
    // pawl torsion springs
    const steel = 7.85e-6, g0 = 9.81, lp = Math.hypot(nose[0] - piv[0], nose[1] - piv[1]);
    const mPawl = Math.abs(polyArea(pawl)) * b * steel;
    const Mp1 = Math.max(0.25, 5 * mPawl * g0 * lp / 2);     // holds the pawl in against a 5 g shock
    const tsD = designTorsion({ M1: Mp1, lift, pinD });
    const tsH = designTorsion({ M1: Mp1, lift, pinD });
    const pitch = TAU * Ro / N, beta = Math.atan2(r.h, pitch);
    const Fp = tsD.M2 / lp, Fret = Fp * (Math.tan(beta) + mu) * Ro / (L * ch);
    const F1 = Math.max(1.5, 3 * Fret + 0.3);
    const fop = Math.max(0.5, (ctx.rpmIn ?? 60) / 60);
    const Dimin = dStem + 0.3;
    // try a few force ratios F2/F1 and keep the shortest spring that passes and stays under 8 N at the button
    let cs = null;
    for (const ratio of [1.8, 2.2, 2.6, 3.0]) {
      const c = designCompression({ F1, F2t: ratio * F1, T, Dimin, Domax: Dimin + 4.5, fop, alpha: 0.5 });
      if (!c) continue;
      const good = c.ok && c.F2 + Fdrive <= 8, cg = cs && cs.ok && cs.F2 + Fdrive <= 8;
      if (!cs || (good && !cg) || (good === cg && c.L0 < cs.L0)) cs = c;
    }
    const Fbtn1 = cs.F1, Fbtn2 = cs.F2 + Fdrive;
    // ---------------------------------------------------------- vertical layout of the push-button
    const xPin0 = L * Math.cos(thR);                         // = T/2
    const yokeTop = xPin0 + hy / 2, tc = 0.8, hb = Math.max(3, 1.5 * dStem);
    let leverTop = -Infinity; for (const p of lever) leverTop = Math.max(leverTop, p[0]);
    // the bushing top must also stand above the plate that carries the holding-pawl pin, or the plate would foul the spring
    const topReq = Math.max(yokeTop + tc + hb + 0.3, leverTop + hb + 0.3, ctx.holdPinCrosses ? hPiv[0] + pinD / 2 + 1.65 : -Infinity);
    const topE = Math.max(ctx.top ?? topReq, topReq);
    const xb0 = topE - hb;                                    // bushing underside = collar stop at rest
    const capBore = cs.Do + 0.4, capOD = capBore + 1.6, capTop = 1.5;
    const capInner = topE + cs.L1, skirtBot = topE + T + 0.3, stemTop = capInner;
    const By = Math.max(dStem + 3, capOD), Wy = slip + pinT + 0.3 + 2 * wall;
    // ---------------------------------------------------------- report
    rep.p(`<b>Ratchet & pawl stroke input with a spring-return push-button.</b> Each press of the button moves a plunger down by its full travel. A pin in the plunger's yoke drives a lever that pivots on the counter axis; the lever carries a spring-loaded <b>drive pawl</b> that pushes one tooth of a ${N}-tooth ratchet fixed to the units member (1/${N} rev = ${fmt(k)} count${k === 1 ? '' : 's'}). When the button is released, a helical <b>return spring</b> lifts the plunger and lever back; the drive pawl slides over the next tooth while a frame-mounted <b>holding pawl</b> stops the wheel running backwards (Norton, <i>Design of Machinery</i>, §2.18; Uicker §1.6).`);
    rep.p(`The tooth faces are radial and the pawl nose is a wedge that seats in the root of a tooth space, with its end face flat on the tooth face. The pawl is a two-force member in compression, so the tooth force acts along the line from the contact point to the pawl pivot. The pivot is placed so that this line makes the engagement angle γ<sub>e</sub> with the face normal. The normal force then has a moment about the pivot that pulls the nose into the root, and friction on the face cannot push it out as long as:`);
    rep.eq(`tan ${sub('γ', 'e')} &gt; μ &nbsp;&nbsp;→&nbsp;&nbsp; ${sub('γ', 'e')} = ${fmt(deg(PW.gEff), 1)}°, &nbsp;tan ${sub('γ', 'e')} = ${fmt(Math.tan(PW.gEff), 3)} &gt; μ = ${mu}`);
    rep.p(`Geometry: the pawl pivot sits outside the tip circle at R = ${fmt(pivR, 2)} mm, ${fmt(deg(delta), 1)}° round from the tooth face it works on. The pawl's lower edge rises at ${fmt(deg(PW.psi), 1)}° to the tangent, so the body stays clear of the sloping tooth back and of the next tip. When the lever returns, the nose slides up the tooth back and the pawl swings out by up to ${fmt(deg(lift), 1)}° before it drops into the next space. The holding pawl has the same shape and sits ${H.kk} teeth further round, the free position farthest from the lever and the other shafts. At rest the lever is drawn back ${fmt(deg(over), 0)}° beyond one tooth pitch (the overtravel), so the drive pawl always drops behind the next tooth; that first ${fmt(deg(over), 0)}° of each press is free travel.`);
    rep.p(`<b>Lever and plunger kinematics.</b> The button is pressed downwards and the counter turns clockwise (seen from the drive end), so the lever's pin lies <i>behind</i> the axis. The lever swings symmetrically about the horizontal, from θ = −90° + θ<sub>s</sub>/2 to −90° − θ<sub>s</sub>/2. The pin then moves straight down by the chord of its arc and slides sideways in the yoke slot by the small sagitta. Symmetric placement halves that sideways slip and gives the same lever arm at both ends of the stroke.${blockers.length && reach === 'behind' ? ` A shaft passes through the space a straight lever would sweep, so the lever is cranked: it leaves the hub below that shaft and reaches the pin along an arc of radius L. The interference scan below confirms the clearance.` : ''}`);
    rep.eq(`${sub('θ', 's')} = ${frac('360°', 'N')} + overtravel, &nbsp; ${v('T')} = 2·${v('L')}·sin${frac(sub('θ', 's'), '2')}, &nbsp; ${sub('s', 'slip')} = ${v('L')}(1 − cos${frac(sub('θ', 's'), '2')}), &nbsp; ${sub('F', 'drive')} = ${frac(sub('T', 'units'), `η·${v('L')}·cos(${sub('θ', 's')}/2)`)}`);
    rep.table([
      ['Ratchet teeth', v('N'), N, '', '1 tooth = 1 stroke'], ['Tip radius', sub('R', 'o'), Ro, 'mm', obst.length ? 'limited by the clearance to the neighbouring shaft' : ''],
      ['Tooth depth', v('h'), r.h, 'mm', 'radial faces'], ['Pawl engagement angle', sub('γ', 'e'), deg(PW.gEff), '°', 'contact → pivot line against the face normal'],
      ['Lever stroke', sub('θ', 's'), deg(stroke), '°', `${fmt(deg(TAU / N), 1)}° index + ${fmt(deg(over), 0)}° overtravel`],
      ['Lever length (axis → pin)', v('L'), L, 'mm', ctx.lever ? 'user value' : (L < LT - 1e-6 ? `limited by the shaft behind the axis (≈${Tgoal} mm travel wanted)` : `for ≈${Tgoal} mm button travel`)],
      ['Button travel', v('T'), T, 'mm', 'chord 2L·sin(θs/2)'],
      ['Slip of the pin in the yoke slot', sub('s', 'slip'), slip, 'mm', 'slot length = slip + pin Ø'],
      ['Drive force at the pin (worst carry)', sub('F', 'drive'), Fdrive, 'N', 'η = 0.9'],
    ]);
    rep.ok(selfEngage, `Pawl self-engaging: tan γe = ${fmt(Math.tan(PW.gEff), 3)} > μ = ${mu}.`, `Pawl may slip out: tan γe = ${fmt(Math.tan(PW.gEff), 3)} ≤ μ = ${mu}. The pawl pivot cannot be placed steeply enough in this space; use a lower-friction ratchet material or a larger ratchet.`);

    rep.p(`<b>Return spring.</b> A closed-and-ground helical compression spring sits around the plunger stem, between the top face of the guide bushing and the inside of the button cap, which is a cup that hides it. At rest the spring is preloaded to ${sub('F', '1')}, so the collar under the bushing holds the plunger against its stop and the button does not rattle. A press compresses it by the travel T to ${sub('F', '2')}. The preload must lift the plunger and lever and drag the drive pawl back over the next tooth with a safety factor of 3. A rate giving ${sub('F', '2')} ≈ ${fmt(cs.F2 / cs.F1, 1)}·${sub('F', '1')} was chosen as the shortest spring that passes every check while keeping the button under 8 N. The equations are from Shigley's <i>Mechanical Engineering Design</i>, ch. 10 (EN 13906-1 is equivalent):`);
    rep.eq(`${v('k')} = ${frac(`${v('G')}·${v('d')}<sup>4</sup>`, `8·${v('D')}<sup>3</sup>·${sub('n', 'a')}`)}, &nbsp; ${v('C')} = ${frac(v('D'), v('d'))}, &nbsp; ${sub('K', 'W')} = ${frac('4C − 1', '4C − 4')} + ${frac('0.615', 'C')}, &nbsp; τ = ${sub('K', 'W')}·${frac(`8·${v('F')}·${v('D')}`, `π·${v('d')}<sup>3</sup>`)}`);
    rep.eq(`${sub('S', 'ut')} = ${frac(`${WIRE.A} MPa·mm<sup>${WIRE.m}</sup>`, `${v('d')}<sup>${WIRE.m}</sup>`)}, &nbsp; ${sub('S', 'sy')} = 0.45·${sub('S', 'ut')}, &nbsp; ${sub('L', 's')} = (${sub('n', 'a')} + 2)·${v('d')}, &nbsp; ${sub('L', '0')} = ${sub('L', 's')} + ${frac(`1.15·${sub('F', '2')}`, v('k'))}`);
    rep.p(`The return force F<sub>ret</sub> = F<sub>pawl</sub>·(tan β + μ)·R<sub>o</sub>/(L·cos(θ<sub>s</sub>/2)) = ${fmt(Fret, 3)} N, where β = ${fmt(deg(beta), 1)}° is the slope of the tooth back. That sets ${sub('F', '1')} = ${fmt(cs.F1, 2)} N; 1 N is the minimum so dirt and grease cannot stall the return. The search runs through standard wire sizes and spring indices and picks the shortest spring that passes every check.`);
    rep.table([
      ['Wire', '', WIRE.name, '', `G = ${fmt(WIRE.G / 1000, 1)} GPa`], ['Wire diameter', v('d'), cs.d, 'mm', 'standard size'],
      ['Mean coil diameter', v('D'), cs.D, 'mm', `inner Ø ${fmt(cs.Di, 2)} clears the Ø${fmt(dStem)} stem`], ['Spring index', v('C'), cs.C, '', '4 … 12 (6 … 10 preferred)'],
      ['Active / total coils', `${sub('n', 'a')} / ${sub('n', 't')}`, `${fmt(cs.na, 1)} / ${fmt(cs.Nt, 1)}`, '', 'closed & ground ends'],
      ['Rate', v('k'), cs.k, 'N/mm', ''], ['Free length', sub('L', '0'), cs.L0, 'mm', ''],
      ['Installed length (rest)', sub('L', '1'), cs.L1, 'mm', `preload ${sub('F', '1')} = ${fmt(cs.F1, 2)} N`],
      ['Length pressed', sub('L', '2'), cs.L2, 'mm', `${sub('F', '2')} = ${fmt(cs.F2, 2)} N`], ['Solid length', sub('L', 's'), cs.Ls, 'mm', `clash margin ${fmt(cs.L2 - cs.Ls, 2)} mm`],
      ['Wahl factor', sub('K', 'W'), cs.Kw, '', ''], ['Shear stress pressed', sub('τ', '2'), cs.t2, 'MPa', ''],
      ['Shear stress at solid', sub('τ', 's'), cs.ts, 'MPa', `≤ ${sub('S', 'sy')} = ${fmt(cs.Ssy, 0)} MPa (no set)`],
      ['Fatigue (Gerber, Zimmerli)', sub('n', 'f'), cs.fat.nf, '', `τa = ${fmt(cs.ta, 0)}, τm = ${fmt(cs.tm, 0)} MPa → ≥ 1.5 for 10⁷+ presses`],
      ['Buckling limit', `${sub('L', '0')} &lt; 5.26·D`, cs.Lcrit, 'mm', 'both ends on flat parallel faces; also guided by the stem'],
      ['Natural frequency', sub('f', 'n'), cs.fn, 'Hz', `press rate ≈ ${fmt(fop, 1)} Hz → ≥ 15× (no surge)`],
    ]);
    rep.ok(cs.ts <= cs.Ssy, `Spring can be compressed solid without taking a set (τs = ${fmt(cs.ts, 0)} ≤ ${fmt(cs.Ssy, 0)} MPa).`, `Solid stress ${fmt(cs.ts, 0)} MPa exceeds Ssy — the spring would set. Use a larger wire.`);
    rep.ok(cs.fat.nf >= 1.5, `Return spring has infinite fatigue life (Gerber nf = ${fmt(cs.fat.nf, 2)} ≥ 1.5).`, `Return spring fatigue factor ${fmt(cs.fat.nf, 2)} < 1.5: expect failure before 10⁷ presses.`, 'warn');
    rep.ok(cs.L0 < cs.Lcrit, `No buckling: L0 = ${fmt(cs.L0, 2)} < ${fmt(cs.Lcrit, 2)} mm.`, `L0 exceeds the free buckling limit; the stem guides it, so this is acceptable.`, 'warn');
    rep.ok(cs.fn >= 15 * fop, `Surge-free: fn = ${fmt(cs.fn, 0)} Hz ≫ press rate.`, `fn = ${fmt(cs.fn, 0)} Hz is less than 15× the press rate: coils may surge.`, 'warn');
    rep.p(`<b>Button force.</b> At the start of the press the user only feels the preload. At the end of the stroke they feel the full spring force plus the worst-case force to drive the counter through a carry:`);
    rep.eq(`${sub('F', 'btn,start')} = ${sub('F', '1')} = ${fmt(Fbtn1, 2)} N, &nbsp;&nbsp; ${sub('F', 'btn,end')} = ${sub('F', '2')} + ${sub('F', 'drive')} = ${fmt(cs.F2, 2)} + ${fmt(Fdrive, 2)} = ${fmt(Fbtn2, 2)} N`);
    rep.ok(Fbtn2 <= 10, `Button force ${fmt(Fbtn2, 1)} N is a comfortable thumb force (hand tally counters ≈ 3–8 N).`, `Button force ${fmt(Fbtn2, 1)} N is heavy for repeated thumb presses (> 10 N). Lengthen the lever or reduce the drag.`, 'warn');
    // guide bushing anti-jamming ("drawer rule")
    const ecc = slip / 2 + pinT / 2, muG = 0.25, Lg = hb;
    rep.p(`<b>Guide bushing.</b> The pin pushes on the yoke up to e = ${fmt(ecc, 2)} mm off the stem axis. The resulting couple is taken by two edge contacts in the bushing. The stem cannot jam (the "drawer rule") if the guided length satisfies ${sub('L', 'g')} &gt; 2·μ·e. Here μ ≈ ${muG} (POM on brass, dry), so the requirement is ${fmt(Lg, 2)} &gt; ${fmt(2 * muG * ecc, 2)} mm. The bore is H9 / stem f8.`);
    {
      // pins: drive pin (lever → yoke) and pawl pivot pin (pawl → lever), both steel, pressed in, loaded as cantilevers
      const Fpin1 = Fbtn2, L1a = 0.2 + ty / 2, s1 = 32 * Fpin1 * L1a / (PI * pinT ** 3);
      const Fpaw = Fdrive * L * ch / r.Rr, L2a = 0.2 + b / 2, s2 = 32 * Fpaw * L2a / (PI * pinD ** 3);
      rep.p(`<b>Pins.</b> The drive pin carries the full button force into the yoke. The pawl pivot pin carries the tooth force F<sub>pawl</sub> = F<sub>drive</sub>·L·cos(θ<sub>s</sub>/2)/R<sub>root</sub>. Both are hardened steel dowels pressed into the lever and checked as short cantilevers, σ = 32·F·a/(π·d³), with an allowable of 500 MPa.`);
      rep.table([['Drive pin', `Ø${pinT}`, `${fmt(Fpin1, 2)} N / ${fmt(s1, 0)} MPa`, '', `a = ${fmt(L1a, 2)} mm`], ['Pawl pivot pin', `Ø${pinD}`, `${fmt(Fpaw, 2)} N / ${fmt(s2, 0)} MPa`, '', `a = ${fmt(L2a, 2)} mm`]]);
      rep.ok(Math.max(s1, s2) <= 500, `Drive and pawl pins are strong enough (σ ≤ ${fmt(Math.max(s1, s2), 0)} MPa).`, `A pin is over-stressed (σ = ${fmt(Math.max(s1, s2), 0)} MPa > 500 MPa): use a larger dowel.`, 'fail');
    }
    rep.ok(Lg > 2 * muG * ecc * 1.5, `Plunger cannot jam in its bushing (L_g = ${fmt(Lg, 1)} mm ≫ 2μe).`, `Guide length is marginal against jamming; lengthen the bushing.`, 'warn');
    // pawl springs
    rep.p(`<b>Pawl springs.</b> Each pawl is held against the ratchet by a small helical torsion spring wound round its pivot pin. The preload M<sub>1</sub> = ${fmt(Mp1, 2)} N·mm keeps the pawl seated against a 5 g shock (pawl mass ${fmt(mPawl * 1e6, 1)} mg), and the spring must stay elastic over the extra lift of ${fmt(deg(lift), 1)}° as the pawl rides over a tooth (Shigley §10-12):`);
    rep.eq(`${sub('k', 't')} = ${frac(`${v('d')}<sup>4</sup>·${v('E')}`, `10.8·${v('D')}·${sub('N', 'a')}`)} [N·mm/turn], &nbsp; σ = ${sub('K', 'i')}·${frac(`32·${v('M')}`, `π·${v('d')}<sup>3</sup>`)}, &nbsp; ${sub('K', 'i')} = ${frac('4C² − C − 1', '4C(C − 1)')}, &nbsp; ${sub('D', 'wound')} = ${frac(`${v('D')}·${sub('N', 'b')}`, `${sub('N', 'b')} + θ/2π`)}`);
    rep.table([
      ['Wire / mean Ø', `${v('d')} / ${v('D')}`, `${fmt(tsD.d)} / ${fmt(tsD.D, 2)}`, 'mm', `on Ø${pinD} pin`], ['Body turns', sub('N', 'b'), tsD.Nb, '', `legs ≈ ${fmt(tsD.legL, 1)} mm`],
      ['Rate', sub('k', 't'), tsD.k, 'N·mm/rad', ''], ['Pre-wind / max wind', `${sub('θ', '1')} / ${sub('θ', '2')}`, `${fmt(deg(tsD.th1), 0)}° / ${fmt(deg(tsD.th2), 0)}°`, '', ''],
      ['Torque at max lift', sub('M', '2'), tsD.M2, 'N·mm', `pawl force on the tooth ${fmt(Fp, 3)} N`],
      ['Bending stress', sub('σ', '2'), tsD.s2, 'MPa', `≤ ${sub('S', 'y')} = 0.78·Sut = ${fmt(tsD.Sy, 0)} MPa`],
      ['Fatigue (Gerber)', sub('n', 'f'), tsD.nf, '', `Sr = 0.50·Sut (10⁶ cycles, unpeened)`], ['Inner Ø when wound', '', tsD.DiWound, 'mm', `> pin Ø ${pinD} (clearance ${fmt(tsD.pinClr, 2)})`],
    ]);
    rep.ok(tsD.ok, `Pawl springs are within the static, fatigue and coil-closing limits.`, `Pawl spring check failed — increase the pin clearance or wire size.`, 'warn');
    // ---------------------------------------------------------- interference scan (lever plane & yoke plane vs fixed pins/shafts)
    let pen = 0;
    const fixed = [...obst.map(o => ({ c: o.c, r: o.r + 0.2 })), ...(ctx.holdPinCrosses ? [{ c: hPiv, r: pinD / 2 + 0.2 }] : [])];
    for (let j = 0; j <= 24; j++) {
      const sp = j / 24, lv = xform(lever, -stroke * sp), xp = L * Math.cos(thR - stroke * sp);
      const yoke = roundedRect(xp, yp, hy, Wy, 0.5);
      for (const f of fixed) { pen = Math.max(pen, f.r - polyDist(f.c, lv), f.r - polyDist(f.c, yoke)); }
      const pw = xform(xform(pawl, 0, piv[0], piv[1]), -stroke * sp), hw = xform(hold, 0, hPiv[0], hPiv[1]);
      for (const o of obst) pen = Math.max(pen, o.r + 0.2 - polyDist(o.c, pw), o.r + 0.2 - polyDist(o.c, hw));
      for (const q of pw) pen = Math.max(pen, 0.2 - polyDist(q, hw));
    }
    rep.ok(pen <= 0.0, `Lever, pawls and yoke clear every shaft, fixed pin and each other over the whole stroke (scan of 25 positions).`, `Lever or yoke comes within ${fmt(pen, 2)} mm of a fixed shaft/pin. Increase the lever length.`, 'warn');

    // ---------------------------------------------------------- figure (side view: horizontal = depth y, vertical = x)
    const S = pts => pts.map(p => [p[1], p[0]]), Sc = p => [p[1], p[0]];
    const leverEnd = xform(lever, -stroke);
    const stemRect = [[yp - dStem / 2, yokeTop], [yp + dStem / 2, yokeTop], [yp + dStem / 2, stemTop], [yp - dStem / 2, stemTop]];
    const bushRect = [[yp - By / 2, xb0], [yp + By / 2, xb0], [yp + By / 2, topE], [yp - By / 2, topE]];
    const capPoly = [[yp - capOD / 2, skirtBot], [yp - capOD / 2, capInner + capTop], [yp + capOD / 2, capInner + capTop], [yp + capOD / 2, skirtBot], [yp + capBore / 2, skirtBot], [yp + capBore / 2, capInner], [yp - capBore / 2, capInner], [yp - capBore / 2, skirtBot]];
    const coil = []; for (let i = 0; i <= cs.Nt * 2; i++) coil.push([yp + (i % 2 ? 1 : -1) * cs.D / 2, topE + cs.L1 * i / (cs.Nt * 2)]);
    const yokeR = roundedRect(xPin0, yp, hy, Wy, 0.5);
    const items = [FP(S(tooth), { fill: '#dfe8f3', stroke: '#1f5fa8' }), FP(S(xform(pawl, 0, piv[0], piv[1])), { fill: '#f7d7d1', stroke: '#c0392b' }), FP(S(xform(hold, 0, hPiv[0], hPiv[1])), { fill: '#e3d9f0', stroke: '#6b3fa0' }),
      FP(S(leverEnd), { stroke: '#8a96a3', dash: '3 2', w: 0.7 }), FP(S(lever), { fill: 'rgba(138,150,163,0.25)', stroke: '#5b6670' }),
      FP(S(yokeR), { fill: '#fdf0d2', stroke: '#b7791f' }), FP(S(slotOutline([xPin0, yp], slip + 0.2, pinT + 0.1, PI / 2)), { stroke: '#b7791f' }),
      FP(stemRect, { fill: '#fdf0d2', stroke: '#b7791f' }), FP(bushRect, { fill: '#e7e9ec', stroke: '#555' }), FP(capPoly, { fill: '#fdf0d2', stroke: '#b7791f' }),
      FC(Sc(tipP), pinT / 2, { fill: '#333' }), FC([0, 0], ctx.dShaft / 2, { stroke: '#555' }), FC(Sc(piv), pinD / 2, { fill: '#555' }), FC(Sc(hPiv), pinD / 2, { fill: '#555' }),
      ...obst.map(o => FC(Sc(o.c), o.r, { fill: '#9aa3ad' })),
      { t: 'poly', pts: coil, closed: false, stroke: '#2f855a', w: 0.9 },
      Ln([yp, topE + 0.01], [yp + By, topE + 0.01], { stroke: '#555', dash: '2 2' }),
      Tx([yp, capInner + capTop + 1.2], `button · travel ${fmt(T, 1)} mm`, { size: 0.9 }), Tx([0, -pivR - 2.2], `${N}-tooth ratchet`, { size: 0.9 })];
    rep.fig(figure(items, { fontScale: 0.03, maxH: 360, label: 'Push-button stroke drive, side view' }), `Side view of the stroke drive (button up, counter axis at the origin). Blue: the ratchet on the units member. Grey: the lever, solid at rest and dashed at the end of the press. Red: the drive pawl. Purple: the holding pawl. Amber: the plunger, with its slotted yoke, stem and button cap. Green: the return spring in the cap. The bushing (grey) guides the stem and is the rest stop for the stem collar.`);

    // ---------------------------------------------------------- parts
    const G_IN = 'Input stage', G_BTN = 'Push-button', G_SPR = 'Springs (purchased)';
    out.parts.push(part('lever', 'Stroke lever', 1, 'AL6061', [feat('Lever', lever, 0, bl, [circ(ctx.dShaft / 2 + 0.05), circ(pinD / 2, piv), circ(pinT / 2, tipP)]), feat('Drive pin', circlePts(tipP[0], tipP[1], pinT / 2, 32), 0, zC + ty + 0.3 - zB, [], { pin: true })], { group: G_IN, table: [['Stroke', `${fmt(deg(stroke), 1)}°`], ['Lever length (axis → pin)', `${fmt(L, 2)} mm`], ['Pawl pivot pin', `Ø${pinD} m6, pressed (hole H7)`], ['Drive pin', `Ø${pinT} m6, pressed (hole H7)`], ['Hub bore', `Ø${fmt(ctx.dShaft + 0.1, 2)} (turns on the shaft)`]], notes: [blockers.length ? 'Cranked arm passes below the shaft behind the counter.' : 'Straight arm.', 'Drive pin engages the plunger yoke slot.'] }));
    out.parts.push(part('pawl', 'Drive pawl', 1, 'STEEL', [feat('Pawl', pawl, 0, b, [circ(pinD / 2)])], { group: G_IN, table: [['Spring', `torsion spring TS-1, M₁ = ${fmt(Mp1, 2)} N·mm`]] }));
    out.parts.push(part('hold_pawl', 'Holding (anti-back) pawl', 1, 'STEEL', [feat('Pawl', hold, 0, b, [circ(pinD / 2)])], { group: G_IN, table: [['Spring', `torsion spring TS-1, M₁ = ${fmt(Mp1, 2)} N·mm`]], notes: ['Pivot pin fixed in the frame plate.'] }));
    const yokeOutline = roundedRect(0, yp, hy, Wy, 0.5);
    out.parts.push(part('plunger_yoke', 'Plunger yoke (slotted)', 1, 'POM', [feat('Yoke', yokeOutline, 0, ty, [{ pts: slotOutline([0, yp], slip + 0.2, pinT + 0.1, PI / 2) }])], { group: G_BTN, table: [['Slot', `${fmt(slip + 0.2 + pinT + 0.1, 2)} × ${fmt(pinT + 0.1, 2)} mm`], ['Stem seat', `Ø${fmt(dStem)} blind hole in the top edge`]], notes: ['Bonded or pinned to the plunger stem; can be moulded in one piece with the stem.'] }));
    const stemLen = stemTop - yokeTop;
    out.parts.push(part('plunger_stem', 'Plunger stem', 1, 'BRASS', [feat('Stem', circlePts(0, 0, dStem / 2, 40), 0, stemLen), feat('Collar', circlePts(0, 0, dStem / 2 + 0.8, 40), xb0 - tc - yokeTop, xb0 - yokeTop, [circ(dStem / 2)])], { group: G_BTN, table: [['Stem', `Ø${fmt(dStem)} f8 × ${fmt(stemLen, 2)}`], ['Collar (rest stop)', `Ø${fmt(dStem + 1.6)} × ${fmt(tc)}`], ['Stroke', `${fmt(T, 2)} mm`]], notes: ['Collar is the up-stop against the bushing underside.', 'Top end pressed into the button cap.'] }));
    out.parts.push(part('button_cap', 'Button cap (spring cup)', 1, 'POM', [feat('Skirt', circlePts(0, 0, capOD / 2, 64), 0, capInner - skirtBot, [circ(capBore / 2)]), feat('Top', circlePts(0, 0, capOD / 2, 64), capInner - skirtBot, capInner - skirtBot + capTop, [])], { group: G_BTN, table: [['Outside Ø', fmt(capOD, 2)], ['Spring bore', `Ø${fmt(capBore, 2)}`], ['Travel to bottom-out', `${fmt(T + 0.3, 2)} mm`]], notes: ['Stem pressed into the top; skirt hides the return spring.'] }));
    out.parts.push(part('guide_bushing', 'Plunger guide bushing', 1, 'BRASS', [feat('Bushing', roundedRect(0, (zB + width) / 2 - zc, By, width - zB, 0.6), 0, hb, [circ(dStem / 2 + 0.05)])], { group: G_BTN, table: [['Bore', `Ø${fmt(dStem)} H9`], ['Guide length', `${fmt(hb, 2)} mm`]], notes: [ctx.mountNote ?? 'Screwed to the frame plate next to the drive stage (2 × M1.6).', 'Top face is the lower seat of the return spring.'] }));
    out.parts.push(part('return_spring', 'Return spring (compression)', 1, 'SPRING', [feat('Envelope', circlePts(0, 0, cs.Do / 2, 48), 0, cs.L0, [circ(cs.Di / 2)])], { kind: 'spring', spring: cs, group: G_SPR, std: true, table: [['Wire', `Ø${fmt(cs.d)} ${WIRE.name}`], ['Mean coil Ø D', fmt(cs.D, 2)], ['Outside Ø', fmt(cs.Do, 2)], ['Active / total coils', `${fmt(cs.na, 1)} / ${fmt(cs.Nt, 1)}`], ['Free length L0', fmt(cs.L0, 2)], ['Rate k', `${fmt(cs.k, 3)} N/mm`], ['L1 / F1', `${fmt(cs.L1, 2)} mm / ${fmt(cs.F1, 2)} N`], ['L2 / F2', `${fmt(cs.L2, 2)} mm / ${fmt(cs.F2, 2)} N`], ['Solid length', fmt(cs.Ls, 2)], ['Ends', 'closed and ground'], ['Direction', 'right hand'], ['Tolerance', 'EN 15800 grade 2']], notes: ['Shot peening not required (Gerber nf ≥ 1.5 unpeened).', 'Stress-relieve after coiling; pre-set to solid once.'] }));
    out.parts.push(part('pawl_spring', 'Pawl torsion spring TS-1', 2, 'SPRING', [feat('Coil', circlePts(0, 0, tsD.D / 2 + tsD.d / 2, 40), 0, (tsD.Nb + 1) * tsD.d, [circ(tsD.D / 2 - tsD.d / 2)])], { kind: 'tspring', tspring: tsD, group: G_SPR, std: true, table: [['Wire', `Ø${fmt(tsD.d)} music wire`], ['Mean coil Ø', fmt(tsD.D, 2)], ['Body turns', fmt(tsD.Nb, 2)], ['Legs', `${fmt(tsD.legL, 1)} mm straight`], ['Rate', `${fmt(tsD.k, 3)} N·mm/rad`], ['Pre-wind / torque', `${fmt(deg(tsD.th1), 0)}° / ${fmt(tsD.M1, 2)} N·mm`], ['Max wind / torque', `${fmt(deg(tsD.th2), 0)}° / ${fmt(tsD.M2, 2)} N·mm`], ['Wind', 'load to close the coil']], notes: ['One for the drive pawl, one for the holding pawl.'] }));
    // ---------------------------------------------------------- instances (drive frame)
    const slide = { key: 'plunger', dir: [1, 0, 0] };
    out.inst.push(inst('lever', 'lever', [0, 0, zB], BASIS.I, { spin: 'lever', explode: [-4, 0, 10] }));
    out.inst.push(inst('pawl', 'pawl', [piv[0], piv[1], zA], BASIS.I, { spin: 'pawl', explode: [-4, 0, 6], orbit: { key: 'lever' } }));
    out.inst.push(inst('hold_pawl', 'hold_pawl', [hPiv[0], hPiv[1], zA], BASIS.I, { spin: 'hpawl', explode: [-4, 0, 6] }));
    out.inst.push(inst('plunger_yoke', 'plunger_yoke', [xPin0, 0, zC], BASIS.I, { slide, explode: [6, 8, 0] }));
    out.inst.push(inst('plunger_stem', 'plunger_stem', [yokeTop, yp, zc], BASIS.X, { slide, explode: [6, 14, 0] }));
    out.inst.push(inst('button_cap', 'button_cap', [skirtBot, yp, zc], BASIS.X, { slide, explode: [6, 26, 0] }));
    out.inst.push(inst('guide_bushing', 'guide_bushing', [xb0, yp, zc], BASIS.X, { explode: [6, 18, 0] }));
    out.inst.push(inst('return_spring', 'return_spring', [topE, yp, zc], BASIS.X, { squash: { key: 'springS' }, explode: [6, 22, 0] }));
    // ---------------------------------------------------------- extents for the frame (drive-frame units)
    // swept over the whole stroke, with the pawls both seated and swung fully out
    let minX = Infinity, minY = Infinity, maxY = -Infinity;
    const grow = p => { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); };
    for (let j = 0; j <= 12; j++) {
      xform(lever, -stroke * j / 12).forEach(grow);
      for (const al of [0, lift]) xform(xform(xform(pawl, al), 0, piv[0], piv[1]), -stroke * j / 12).forEach(grow);
    }
    for (const al of [0, lift]) xform(xform(hold, al), 0, hPiv[0], hPiv[1]).forEach(grow);
    out.front = maxY + 0.3;
    minX = Math.min(minX, -T / 2 - hy / 2);
    minY = Math.min(minY, yp - Math.max(Wy, By, capOD) / 2);
    out.below = Math.max(ctx.Rspace, -minX + 0.3);
    out.back = -minY + 0.3;
    out.topE = topE;
    out.holdPivot = { c: hPiv, r: pinD / 2, note: `Ø${pinD} H7 hole: holding-pawl pivot pin, pressed in (m6).` };
    out.above = capInner + capTop - topE;
    out.plunger = { T, L, yp, topE, capTop: capInner + capTop, capOD, F1: cs.F1, F2: cs.F2, Fbtn: Fbtn2, spring: cs };
    // f = fraction of the stroke cycle: 0–0.5 press (drive), 0.5–1 release (the drive pawl rides over the next tooth).
    // adv(sp) = fraction of one tooth pitch the wheel has turned at lever position sp (the first `over` is free travel).
    const pitchA = TAU / N, adv = sp => clamp((stroke * sp - over) / pitchA, 0, 1);
    out.kin = (unitsAngle, sp, f = 0) => {
      const dx = L * Math.cos(thR - stroke * sp) - xPin0, press = f < 0.5;
      // angular distance of each nose past the root it last left; the pawls ride on the tooth back at that position
      const phiD = press ? Math.max(0, over - stroke * sp) : stroke * (1 - sp);
      const phiH = press ? adv(sp) * pitchA : 0;
      return { lever: -stroke * sp, pawl: PW.ride(phiD), hpawl: PW.ride(phiH), plunger: dx, springS: (cs.L1 + dx) / cs.L1 };
    };
    out.ratchet = { N, stroke, T, over, k: 10 / N, adv };
    /** Position of the units member (in counts) and lever position for a display count, shared by every topology. */
    out.strokeKin = count => {
      const kc = 10 / N, c = count / kc, f = c - Math.floor(c), sp = f < 0.5 ? f / 0.5 : 1 - (f - 0.5) / 0.5;
      return { u: kc * (Math.floor(c) + (f < 0.5 ? adv(sp) : 1)), sp, f };
    };
    out.width = width;
    return out;
  }
  throw new Error('unknown input type ' + type);
}

/** Drive features on the units member, placed at their axial position from the drive-zone start z3. */
export function driveFeatures(drive, z3, bore, turn = 0) {
  // turn: angle of the drive frame's x axis in the member's own frame (0 for the drums, 90° for the dial arbor)
  const R = pts => (turn ? xform(pts, turn) : pts);
  const F = [];
  for (const d of drive.featuresOnDriven) {
    const z0 = z3 + (d.z0 ?? 0), z1 = z3 + (d.z1 ?? d.b + 0.4);
    if (z0 - z3 > 0.05) F.push(feat('Hub to drive gear', circlePts(0, 0, d.hubR ?? bore / 2 + 1, 64), z3, z0, [circ(bore / 2)]));
    if (d.gear) F.push(feat(d.name, R(d.gear.outline()), z0, z1, [circ(bore / 2)], d.twist ? { twist: d.twist } : {}));
    if (d.outline) F.push(feat(d.name, R(d.outline), z0, z1, [circ(bore / 2)]));
  }
  return F;
}
/** Outline of a D-flat bore of radius r (flat at 0.8·r from the centre, on the +x side). */
export function dFlatPts(r) {
  const a0 = Math.acos(0.8), pts = [];
  for (let i = 0; i <= 60; i++) { const t = a0 + (TAU - 2 * a0) * i / 60; pts.push([r * Math.cos(t), r * Math.sin(t)]); }
  return pts;
}
export function gearTable(g, b) {
  return [['Module m', fmt(g.m)], ['Teeth z', g.z], ['Pressure angle', '20°'], ['Profile shift x', fmt(g.x, 3)], ['Pitch Ø', fmt(g.dp)], ['Tip Ø', fmt(g.da)], ['Root Ø', fmt(g.df)], ['Face width', fmt(b)], ['Quality', 'ISO 1328 grade 9–10 (or VDI 2545 for plastics)']];
}

// ------------------------------------------------------------ life & bearings
export function reportLife(rep, nDigits, lifeCounts, rows) {
  rep.p(`Each component's load-cycle count follows from the decimal structure: the units member turns once per 10 counts and every higher stage ten times less often. The units-to-tens transfer therefore sees by far the most cycles and decides the life.`);
  rep.table(rows);
}
export function reportBearing(rep, { d, L, F, n, mat, label }) {
  const M = MATERIALS[mat];
  const p = F / (d * L), vel = PI * d / 1000 * n / 60, pv = p * vel;
  rep.table([
    [`${label}: bearing pressure`, v('p'), p, 'MPa', 'p = F / (d·L)'],
    [`${label}: sliding speed`, v('v'), vel, 'm/s', 'v = π·d·n / 60'],
    [`${label}: PV`, 'p·v', pv, 'MPa·m/s', `limit ≈ ${M.pv} for ${M.name.split(' (')[0]}`],
  ]);
  rep.ok(pv < M.pv, `${label}: PV = ${fmt(pv, 4)} MPa·m/s is below the ${M.pv} limit (plain bearing OK, no bushing needed).`, `${label}: PV ${fmt(pv, 4)} exceeds the material limit — add a brass/sintered bushing or reduce speed.`, 'warn');
  return { p, vel, pv };
}

/**
 * Shaft stiffness and strength between the side plates (simply supported, load at mid-span — the worst
 * position for a carry). Deflection must stay well inside the backlash/working depth of the meshes it carries.
 */
export function reportShafts(rep, { shafts, m, E = 193000, Sallow = 150 }) {
  rep.p(`Every carry pushes the meshing teeth apart. The reaction F<sub>r</sub> = F<sub>t</sub>/cos α goes into the shafts, which are supported only by the two side plates. The shaft is checked as a simply supported beam with the load at mid-span, which is the worst place for a carry. Its deflection must stay below ≈0.1·m, or the teeth would ride out of full depth and the locking surfaces would lose engagement. The stress is checked with the carry impact included. The shaft's own flexibility (k<sub>s</sub> = 48EI/L³) acts in series with the tooth stiffness, so only F<sub>imp</sub>·√(k<sub>eff</sub>/k<sub>tooth</sub>) reaches it (shaft: ${E === 193000 ? 'stainless steel 303' : 'steel'}, E = ${fmt(E / 1000, 0)} GPa).`);
  rep.eq(`δ = ${frac(`${sub('F', 'r')}·${v('L')}<sup>3</sup>`, `48·${v('E')}·${v('I')}`)}, &nbsp; ${v('I')} = ${frac(`π·${v('d')}<sup>4</sup>`, '64')}, &nbsp; σ = ${frac(`${sub('F', 'r,imp')}·${v('L')}`, `4·${v('Z')}`)}, &nbsp; ${v('Z')} = ${frac(`π·${v('d')}<sup>3</sup>`, '32')}`);
  const rows = [], res = [];
  for (const sh of shafts) {
    const I = PI * sh.d ** 4 / 64, Z = PI * sh.d ** 3 / 32, Fr = sh.F / Math.cos(rad(20));
    // the carry impact reaches the shaft through the tooth and shaft springs in series: F_imp scales with √(k_eff / k_tooth)
    const ks = 48 * E * I / sh.L ** 3, kt = sh.kTooth ?? Infinity, keff = 1 / (1 / kt + 1 / ks), FimpS = (sh.Fimp ?? 0) * Math.sqrt(keff / kt);
    const Fri = (sh.F + FimpS) / Math.cos(rad(20));
    const dl = Fr * sh.L ** 3 / (48 * E * I), sig = Fri * sh.L / (4 * Z), dAllow = 0.1 * m;
    const dReq = Math.pow(64 * Fr * sh.L ** 3 / (48 * E * PI * dAllow), 0.25);
    rows.push([`${sh.label}: Ø${fmt(sh.d)} × span ${fmt(sh.L, 1)}`, 'δ / σ', `${fmt(dl * 1000, 1)} µm / ${fmt(sig, 0)} MPa`, '', `δ ≤ ${fmt(dAllow * 1000, 0)} µm, σ ≤ ${Sallow} MPa`]);
    res.push({ ...sh, dl, sig, dAllow, dReq });
  }
  rep.table(rows);
  for (const r of res) {
    rep.ok(r.dl <= r.dAllow, `${r.label}: deflection ${fmt(r.dl * 1000, 1)} µm ≤ ${fmt(r.dAllow * 1000, 0)} µm. The meshes stay at full depth during a carry.`,
      `${r.label}: deflects ${fmt(r.dl * 1000, 0)} µm at mid-span during a carry (limit ${fmt(r.dAllow * 1000, 0)} µm). Use Ø${fmt(Math.ceil(r.dReq * 2) / 2, 1)} mm or more, or add a centre support bracket.`, r.dl <= 2 * r.dAllow ? 'warn' : 'fail');
    rep.ok(r.sig <= Sallow, `${r.label}: bending stress ${fmt(r.sig, 0)} MPa is within the ${Sallow} MPa fatigue allowance.`, `${r.label}: bending stress ${fmt(r.sig, 0)} MPa exceeds ${Sallow} MPa. Use a thicker shaft.`, 'fail');
  }
  return res;
}

/** Digit strip artwork for a drum: unrolled band with numerals. */
export function digitStripEntities(Rd, w, hChar) {
  const C = TAU * Rd, pitch = C / 10, ents = [];
  ents.push({ t: 'poly', pts: [[0, 0], [C, 0], [C, w], [0, w]], closed: true, layer: 'OUTLINE' });
  for (let d = 0; d < 10; d++) {
    const x = (d + 0.5) * pitch;
    ents.push({ t: 'line', a: [d * pitch, 0], b: [d * pitch, w], layer: 'CENTER' });
    ents.push({ t: 'text', p: [x, w / 2], h: hChar, s: String(d), layer: 'TEXT', align: 'mc' });
  }
  return { ents, C, pitch };
}
export { fmt, PI, TAU, rad, deg, circlePts, samplePolar, simplifyClosed, xform, makeGear, gearPair, xMinUndercut, lewisY, STD_MODULES, roundedRect };
