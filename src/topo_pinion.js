// ============================================================================
// Topology A — Drum (odometer) counter with mutilated transfer pinions.
//
// Architecture (after US 4,185,188 / US 4,281,240 Veeder-Root practice):
//  • every number wheel carries, on its LEFT side, a 2-tooth transfer segment
//    and a locking ring, and on its RIGHT side a 20-tooth driven gear;
//  • between two wheels a transfer pinion (8 T) sits on a common pinion shaft;
//    its full-tooth section always meshes the 20 T gear of the higher wheel and
//    the 2-tooth segment of the lower wheel; its mutilated section (alternate
//    teeth cut away) straddles the locking ring and blocks rotation, except where
//    a slot in the ring lets the pinion turn while the segment indexes it.
//  • one revolution of a lower wheel → its 2 segment teeth turn the pinion 2
//    teeth (90°) → the higher wheel moves 2 of its 20 teeth = 36° = one digit.
// ============================================================================
import {
  PI, TAU, rad, deg, fmt, clamp, wrap, rot, circlePts, samplePolar, simplifyClosed, polarLUT, polarCircle, polarMax
} from './geom.js';
import { makeGear, gearPair, xMinUndercut, STD_MODULES } from './gear.js';
import { MATERIALS, pickPin, pickPinBelow } from './materials.js';
import { Report, v, sub, frac } from './report.js';
import {
  reportShafts, feat, part, inst, circ, BASIS, shaftPart, designInput, reportGearPair, explainInvolute, toothStrength,
  reportLegibility, reportLife, gearTable, G, driveFeatures
} from './common.js';
import { drumFeatures, hubTube, carryChain, designReset, drumFrame, reportBearing, digitStripEntities } from './drumcommon.js';
import { figure, chart, P as FP, C as FC, Ln, Tx } from './figs.js';
import { xform } from './geom.js';

export function designPinionDrum(req) {
  const rep = new Report();
  const n = req.digits, zg = 20, zp = req.pinionTeeth ?? 8, carryT = 2;
  const pp = TAU / zp, pg = TAU / zg;
  const mW = req.wheelMat, mP = req.pinionMat, Mw = MATERIALS[mW], Mp = MATERIALS[mP];
  const cl = req.clearance;                     // general running clearance
  const tpl = req.plateT;

  // ------------------------------------------------------------ 1. overview
  rep.sec('concept', 'Working principle', '◎');
  rep.p(`This is the classic <b>odometer / revolution-counter</b> mechanism. ${n} number wheels (drums) turn freely on a common main shaft; each shows the digits 0–9 on its rim. The units wheel is driven by the input. Every other wheel is moved only by the <b>transfer pinion</b> sitting between it and the next lower wheel, on a second shaft behind the drums.`);
  rep.p(`Each wheel has, on the side facing the next <i>higher</i> wheel, a <b>transfer segment</b> of ${carryT} gear teeth and a <b>locking ring</b>; on its other side it has a full ${zg}-tooth gear. The pinion's full-width section always meshes the ${zg}-tooth gear of the higher wheel. Its <b>mutilated</b> section, where alternate teeth are cut away, straddles the locking ring of the lower wheel: the ring's cylindrical surface sits in the gap between two full teeth, so the pinion, and with it the higher wheel, is <b>locked</b> for 9/10 of every revolution. Once per revolution a slot in the ring passes the pinion. At that moment the two segment teeth turn the pinion by ${carryT} teeth (${fmt(360 * carryT / zp)}°), which advances the higher wheel by ${carryT} of its ${zg} teeth: exactly 1/10 of a revolution, one digit.`);
  rep.eq(`Δφ<sub>higher</sub> = ${frac(`${sub('z', 'seg')}`, sub('z', 'g'))}·360° = ${frac(carryT, zg)}·360° = 36° &nbsp;&nbsp;(one digit per revolution of the lower wheel)`);
  rep.p(`Because the segment and pinion mesh with constant ratio while they are engaged, the higher wheel turns at the same speed as the lower wheel during the transfer. The transfer is spread over exactly one digit (36°) of the lower wheel's motion: the higher wheel rolls over while the lower wheel goes from 9 to 0, so both wheels read correctly at every integer count. Locking between transfers is positive, so no detent springs are needed.`);
  rep.ref('References: Uicker, Pennock & Shigley, <i>Theory of Machines and Mechanisms</i>, §1.6 & §9.14 (intermittent motion); Norton, <i>Design of Machinery</i>, §2.18; US Patents 4,185,188 and 4,281,240 (transfer-pinion counters); Rothbart, <i>Mechanical Design Handbook</i>, §3 (intermittent mechanisms).');

  // ------------------------------------------------- 2. module & radial size
  const xp = Math.max(0, xMinUndercut(zp));
  const radialFit = (m) => {
    const P = gearPair(zp, zg, m, rad(20), xp, 0);
    // topping: limit pinion tip thickness to ≥ 0.25 m
    let pin = P.g1;
    if (pin.tipThickness < 0.25 * m) {
      let lo = pin.rp, hi = pin.ra;
      for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; const g = makeGear({ m, z: zp, x: xp, tipOverride: mid }); g.tipThickness >= 0.25 * m ? lo = mid : hi = mid; }
      pin = makeGear({ m, z: zp, x: xp, tipOverride: lo });
    }
    const a = P.a;
    const dps = Math.max(0.6, pickPinBelow(Math.max(0.6, 2 * (pin.rf - Math.max(0.65, 0.6 * m)))));
    const clr = Math.max(cl, 0.3 * m);
    const Rd = a - dps / 2 - clr;
    return { m, P, pin, a, dps, Rd, clr };
  };
  rep.sec('radial', 'Gear module and drum diameter', '⌀');
  rep.p(`The pinion shaft runs the full length of the counter just outside the drums, so the drum radius is tied to the transfer-gear centre distance: ${sub('R', 'd')} = ${sub('a', 'w')} − ${sub('d', 'ps')}/2 − ${v('c')}. The program tries every standard module from the largest down and keeps the largest one whose counter still fits the available height and depth. That gives the largest drum, and so the largest digits, the envelope allows. With a ${zp}-tooth pinion and ${zg}-tooth gear:`);
  rep.eq(`${sub('a', 'w')} ≈ ${frac(`m(${sub('z', 'p')} + ${sub('z', 'g')})`, '2')}·${frac('cos α', `cos ${sub('α', 'w')}`)} &nbsp;&nbsp;→&nbsp;&nbsp; ${sub('R', 'd')} = ${sub('a', 'w')} − ${frac(sub('d', 'ps'), 2)} − ${v('c')}`);

  const coverClr = Math.max(0.6, 2 * cl), frontStack = coverClr;
  let fit = null; const tried = [];
  // estimate input stage radial need later; first pass radial
  for (const m of [...STD_MODULES].reverse()) {
    if (m > 2.0) continue;
    const f = radialFit(m);
    const Hneed = 2 * (f.Rd + coverClr) + 2 * tpl + 2;
    const Wneed = (f.Rd + frontStack + tpl) + (f.a + f.pin.ra + cl + 1.5 + tpl);
    f.Hneed = Hneed; f.Wneed = Wneed; tried.push(f);
    if (req.charHeight > 0) {
      // smallest module that achieves the requested character height (still must fit)
      const hc = 0.7 * PI * 2 * f.Rd / 10;
      if (Hneed <= req.H && Wneed <= req.W) fit = f;
      if (fit && hc < req.charHeight) break;
    } else if (Hneed <= req.H && Wneed <= req.W) { fit = f; break; }
  }
  if (!fit) { fit = tried[tried.length - 1]; rep.check('fail', `Even the smallest module (${fit.m}) needs ${fmt(fit.Hneed, 1)} × ${fmt(fit.Wneed, 1)} mm (H × D) — larger than the envelope ${req.H} × ${req.W} mm.`); }
  const { m, P, pin, a, dps, Rd, clr } = fit;
  rep.table(tried.slice(0, 8).map(f => [`m = ${f.m}`, '', `R_d = ${fmt(f.Rd, 2)} mm`, '', `needs H ${fmt(f.Hneed, 1)} × D ${fmt(f.Wneed, 1)} mm ${f === fit ? '← selected' : (f.Hneed <= req.H && f.Wneed <= req.W ? 'fits' : 'too big')}`]), ['Candidate', '', 'Drum radius', '', 'Envelope']);
  rep.table([
    ['Selected module', v('m'), m, 'mm', ''], ['Pinion profile shift', sub('x', 'p'), xp, '', 'avoids undercut on the small pinion'],
    ['Transfer centre distance', sub('a', 'w'), a, 'mm', ''], ['Pinion-shaft diameter', sub('d', 'ps'), dps, 'mm', 'largest std. pin leaving ≥0.6m wall to the root'],
    ['Drum outer radius', sub('R', 'd'), Rd, 'mm', `running clearance c = ${fmt(clr, 2)} mm to the pinion shaft`],
  ]);

  // ------------------------------------------------------- 3. transfer gears
  rep.sec('gears', 'Transfer gearing (pinion ↔ 20 T gear and 2-tooth segment)', '⚙');
  explainInvolute(rep);
  const Pt = { ...P, g1: pin };
  const ga = Math.sqrt(pin.ra ** 2 - pin.rb ** 2) + Math.sqrt(P.g2.ra ** 2 - P.g2.rb ** 2) - a * Math.sin(P.alphaW);
  Pt.eps = ga / P.pb;
  const tG = Math.max(1.0, 2.2 * m), tT = Math.max(0.9, 1.8 * m), tL = Math.max(0.9, 1.8 * m);
  reportGearPair(rep, '', Pt, ['pinion', '20 T gear'], tG, pin.ra < P.g1.ra ? `The pinion tip was topped from Ø${fmt(P.g1.da)} to Ø${fmt(pin.da)} so the tip land stays ≥ 0.25·m wide (a pointed tip chips in plastic and is hard to mould).` : '');

  // --------------------------------------------- 4. locking ring & segment
  rep.sec('lock', 'Locking ring, slot and transfer segment (kinematic synthesis)', '🔒');
  rep.p(`Geometry of the lock is <b>computed</b>, not looked up. The mutilated pinion section (alternate teeth removed) is placed in its locked attitude: a removed tooth points at the wheel axis and its two full neighbours stand on either side. The ring radius ${sub('r', 'L')} is the largest circle that just clears both full teeth, so any pinion rotation makes a tooth flank hit the ring. The slot is then generated as the <b>swept envelope</b> of the mutilated section while the segment turns the pinion through ${carryT} teeth, with the segment teeth truncated to the ring radius as in production counters. A full-revolution interference scan then confirms that nothing collides.`);
  // pinion profiles
  const phP = PI / 2 - pp;                                         // tooth 1 (odd) points at the wheel (+90°)
  const pinFull = makeGear({ m, z: zp, x: xp, tipOverride: pin.ra, phase: phP });
  const lockC = [0, -a];                                           // pinion centre in the wheel frame (behind)
  const mask0 = Array.from({ length: zp }, (_, j) => (j % 2 === 0 ? 1 : 0));
  const mutTmp = makeGear({ m, z: zp, x: xp, tipOverride: pin.ra, phase: phP, mask: mask0, internalHub: pin.rf });
  const mutOut = samplePolar(mutTmp.profile, 2400);
  const clL = Math.max(0.03, 0.06 * m);
  let dMin = Infinity; for (const q of mutOut) { const d = Math.hypot(q[0] + lockC[0], q[1] + lockC[1]); if (d < dMin) dMin = d; }
  const rL = dMin - clL;
  const stub = Math.min(pin.rf, a - rL - clL);
  const mut = makeGear({ m, z: zp, x: xp, tipOverride: pin.ra, phase: phP, mask: mask0, internalHub: stub });
  const mutPts = samplePolar(mut.profile, 2400);
  // lock play: smallest rotation that makes a full tooth reach the ring circle
  const lockPlay = (sgn) => { for (let d = 0; d < pp; d += rad(0.02)) { for (const q of mutPts) { const r = rot(q, sgn * d); if (Math.hypot(r[0], r[1] - a) < rL) return d; } } return pp; };
  const play = lockPlay(1) + lockPlay(-1);
  // segment (2 teeth of the 20 T geometry, tips truncated to rL)
  const phiMid = -TAU * 9.5 / 10;
  const lamSpace = -PI / 2 - phiMid;                               // space between segment teeth (wheel frame)
  const segMask = Array.from({ length: zg }, (_, j) => (j === 0 || j === zg - 1 ? rL : 0));
  const seg = makeGear({ m, z: zg, x: 0, phase: lamSpace + pg / 2, mask: segMask, internalHub: P.g2.rf });
  // sweep of the mutilated pinion through the transfer window → slot in ring
  const pinAngle = posL => (posL - 9) * carryT * pp;                // pinion rotation during the window
  const bins = 7200, sweepMin = new Float64Array(bins).fill(Infinity);
  const NS = 360;
  for (let s = -10; s <= NS + 10; s++) {
    const posL = 9 + s / NS, phi = -TAU * posL / 10, psi = pinAngle(clamp(posL, 9, 10));
    for (const q of mutPts) {
      const g = rot(q, psi); const wx = g[0] + lockC[0], wy = g[1] + lockC[1];
      const l = rot([wx, wy], -phi); const r = Math.hypot(l[0], l[1]);
      if (r < rL + 0.5 * m) { let t = Math.atan2(l[1], l[0]); if (t < 0) t += TAU; const b = Math.floor(t / TAU * bins) % bins; if (r < sweepMin[b]) sweepMin[b] = r; }
    }
  }
  // slot: angular extent with margin, flat bottom at (min swept r − clearance)
  let rSlot = Infinity, angs = [];
  for (let b = 0; b < bins; b++) if (sweepMin[b] < rL) { angs.push((b + 0.5) / bins * TAU); rSlot = Math.min(rSlot, sweepMin[b]); }
  rSlot -= clL;
  const angMid = Math.atan2(angs.reduce((s, t) => s + Math.sin(t), 0), angs.reduce((s, t) => s + Math.cos(t), 0));
  let half = 0; for (const t of angs) half = Math.max(half, Math.abs(wrap(t - angMid)));
  half += clL / rL + rad(1.0);
  const ringProfile = { r: t => (Math.abs(wrap(t - angMid)) <= half ? Math.max(rSlot, Math.min(rL, rSlot)) : rL) };
  const ringZone = polarMax(ringProfile, seg.profile);             // segment passes through the slot
  rep.table([
    ['Locking-ring radius', sub('r', 'L'), rL, 'mm', `largest circle clearing the two full teeth (clearance ${fmt(clL, 3)} mm)`],
    ['Mutilated-tooth stub radius', sub('r', 'stub'), stub, 'mm', 'removed teeth cut down to this radius'],
    ['Slot angular width', '2ψ<sub>s</sub>', deg(2 * half), '°', 'from the swept envelope'],
    ['Slot floor radius', sub('r', 's'), rSlot, 'mm', ''],
    ['Segment tooth tip radius', sub('r', 'a,seg'), Math.min(rL, P.g2.ra), 'mm', rL < P.g2.ra ? `topped to the ring radius (full gear: ${fmt(P.g2.ra, 3)} mm)` : 'full tip (ring radius is larger than the tip)'],
    ['Pinion lock play (total)', 'Δψ', deg(play), '°', `→ higher-wheel play ±${fmt(deg(play / 2) * zp / zg, 2)}° (${fmt(play / 2 * zp / zg / (TAU / 10) * 100, 1)} % of a digit)`],
  ]);
  rep.ok(play / 2 * zp / zg < 0.08 * TAU / 10, `Locked play of the higher wheels is ${fmt(play / 2 * zp / zg / (TAU / 10) * 100, 1)} % of a digit pitch: digits stay aligned in the window.`, `Lock play is ${fmt(play / 2 * zp / zg / (TAU / 10) * 100, 1)} % of a digit pitch: digits may look misaligned; tighten tolerances.`, 'warn');

  // full-revolution interference scan (ideal kinematics)
  const segLUT = polarLUT(seg.profile, 8192), ringLUT = polarLUT(ringZone, 8192);
  const pinLUT = polarLUT(pinFull.profile, 4096), mutLUT = polarLUT(mut.profile, 4096);
  const segPts = simplifyClosed(samplePolar(seg.profile, 7200), 0.002);
  const pinPts = samplePolar(pinFull.profile, 1600);
  let penT = 0, penL = 0, penTat = 0;
  for (let s = 0; s < 720; s++) {
    const posL = s / 72;                                           // 0..10 digits
    const phi = -TAU * posL / 10;
    const psi = posL >= 9 ? pinAngle(posL) : 0;
    for (const q of pinPts) {                                      // pinion full section vs segment (zone T)
      const g = rot(q, psi), l = rot([g[0] + lockC[0], g[1] + lockC[1]], -phi);
      const d = segLUT.depth(l[0], l[1]); if (d > penT) { penT = d; penTat = posL; }
    }
    for (const q of mutPts) {                                      // mutilated section vs ring zone
      const g = rot(q, psi), l = rot([g[0] + lockC[0], g[1] + lockC[1]], -phi);
      const d = ringLUT.depth(l[0], l[1]); if (d > penL) penL = d;
    }
  }
  rep.p(`<b>Interference scan.</b> The lower wheel was stepped through one full revolution (720 steps) with the pinion locked outside the transfer window and turning at the gear ratio inside it. At each step every outline point of the pinion was tested against the wheel's segment zone and ring zone.`);
  rep.table([
    ['Max penetration, full section ↔ segment', '', penT * 1000, 'µm', penT > 0.005 ? `at lower-wheel position ${fmt(penT ? penTat : 0, 2)}` : 'none'],
    ['Max penetration, mutilated section ↔ ring', '', penL * 1000, 'µm', ''],
  ]);
  {
    const ringPts = simplifyClosed(samplePolar(ringZone, 3600), 0.002), fullOut = samplePolar(pinFull.profile, 1200);
    const items = [], sp = 2.35 * Math.max(rL, a - rL + pin.ra);
    [[4.0, 'locked'], [9.15, 'transfer starts'], [9.5, 'mid-transfer'], [9.85, 'transfer ends']].forEach(([pl, lab], k) => {
      const dx = k * sp, phi = -TAU * pl / 10, psi = pl >= 9 ? pinAngle(Math.min(pl, 10)) : 0;
      items.push(FP(xform(ringPts, phi, dx, 0), { fill: '#dfe8f3', stroke: '#1f5fa8' }));
      items.push(FP(xform(fullOut, psi, dx + lockC[0], lockC[1]), { stroke: '#8a96a3', dash: '3 2', w: 0.8 }));
      items.push(FP(xform(mutPts, psi, dx + lockC[0], lockC[1]), { fill: '#f7d7d1', stroke: '#c0392b', opacity: 0.85 }));
      items.push(FC([dx, 0], req.shaftD / 2, { stroke: '#555' }), FC([dx, lockC[1]], dps / 2, { stroke: '#555' }));
      items.push(Tx([dx, -a - pin.ra - 0.09 * sp], lab, { size: 1.0, bold: true }), Tx([dx, -a - pin.ra - 0.19 * sp], `lower wheel at ${pl.toFixed(2)}`, { size: 0.85 }));
    });
    rep.fig(figure(items, { fontScale: 0.022, maxH: 300 }), 'Section through the locking ring (blue) and the mutilated pinion section (red; dashed = full-tooth section behind it). Left: the ring surface sits between two full teeth, so the pinion is locked. Then the 2-tooth segment drives the pinion 90° through the slot, after which the next full-tooth pair straddles the ring again.');
    const law = [], xs = [];
    for (let i = 0; i <= 300; i++) { const pl = 7.5 + 3.5 * i / 300; law.push([pl, carryChain(pl, 2, 1, x => x)[1] - (pl >= 10 ? 0 : 0)]); }
    rep.fig(chart({ series: [{ name: 'higher wheel (digits)', pts: law, color: '#0072B2' }], xlabel: 'lower wheel position (digits)', ylabel: 'higher wheel position (digits)', yr: [-0.1, 1.1], summary: 'The higher wheel stays at 0 until the lower wheel reaches 9, then rises linearly to 1 by the time the lower wheel reaches 10.' }), 'Motion law of one transfer: the higher wheel is stationary (locked) until the lower wheel reaches 9, then follows it 1:1 for exactly one digit.');
  }
  rep.ok(penT < 0.02 * m + 0.004 && penL < 0.02 * m + 0.004, `No interference anywhere in the cycle (max ${fmt(Math.max(penT, penL) * 1000, 1)} µm, within flank-contact tolerance).`, `Interference of ${fmt(Math.max(penT, penL) * 1000, 1)} µm found — increase the clearance or module.`, 'warn');

  // --------------------------------------------------- 5. axial budget
  rep.sec('axial', 'Axial layout and digit size', '↔');
  const gapW = Math.max(0.35, cl * 1.5);
  const camW0 = req.reset ? Math.max(1.0, 1.6 * m) : 0, zT0 = camW0 > 0 ? camW0 + 0.25 : 0;
  const perWheelFixed = zT0 + tT + tL + tG;
  const hByDrum = 0.7 * PI * 2 * Rd / 10;
  // provisional input stage width (needs torque; recomputed later) → estimate
  const est = { direct: 0, spur: Math.max(1.6, 3 * m) + 0.4, worm: Math.max(2, 0.75 * 10 * m) + 0.4, ratchet: 2 * Math.max(1.5, 0.12 * Rd) + 4.6, auto: Math.max(2, 7.5 * m) + 0.4 }[req.inputType] ?? 3;
  const Linner = req.L - 2 * tpl - 2 * cl - est;
  let wd = (Linner - n * perWheelFixed - n * gapW) / n;
  const wNeed = h => 0.6 * h + 2 * (0.15 * h + 0.4);
  let hc = Math.min(hByDrum, req.charHeight > 0 ? req.charHeight : Infinity);
  if (wd < wNeed(hc)) hc = Math.max(0.5, (wd - 0.8) / 0.9);
  const wCap = Math.max(wNeed(hc) * 1.35, 2.5);
  if (wd > wCap) wd = wCap;
  if (wd < 1.5) { rep.check('fail', `Envelope length ${req.L} mm is too short for ${n} digits (drum width would be ${fmt(wd, 2)} mm).`); wd = 1.5; }
  const pitch = TAU * Rd / 10;
  rep.p(`Along the axis every wheel needs its segment zone (${fmt(tT, 2)} mm), ring zone (${fmt(tL, 2)}), drum band ${sub('w', 'd')} and ${zg} T gear (${fmt(tG, 2)}), plus a gap${req.reset ? ' holding the reset cam' : ''} (${fmt(gapW, 2)}) between wheels. The remaining length, after the side plates and drive stage, goes to the drums:`);
  rep.eq(`${sub('w', 'd')} = ${frac(`${sub('L', 'avail')} − 2${sub('t', 'pl')} − ${sub('L', 'drive')} − ${v('n')}(${sub('t', 'T')} + ${sub('t', 'L')} + ${sub('t', 'g')} + ${sub('g', '')})`, v('n'))}, &nbsp;&nbsp; ${sub('p', 'digit')} = ${frac(`2π${sub('R', 'd')}`, '10')}, &nbsp;&nbsp; ${sub('h', 'c')} ≤ 0.7·${sub('p', 'digit')}`);
  rep.table([
    ['Drum band width', sub('w', 'd'), wd, 'mm', wd >= wCap - 1e-6 ? 'capped (aspect ≈ 1.35× the minimum)' : 'uses all available length'],
    ['Digit pitch on drum', sub('p', 'digit'), pitch, 'mm', ''],
    ['Character height', sub('h', 'c'), hc, 'mm', hc < hByDrum - 1e-6 ? 'limited by drum width' : 'limited by drum diameter (70 % of pitch)'],
  ]);
  const leg = reportLegibility(rep, hc);
  if (req.charHeight > 0 && hc < req.charHeight - 1e-6) rep.check('warn', `Requested character height ${req.charHeight} mm not reachable; achieved ${fmt(hc, 2)} mm.`);

  // ----------------------------------------------- 6. torque & strength
  rep.sec('torque', 'Torque cascade, tooth strength and carry impact', '⚡');
  const ts = Math.max(0.6, 0.06 * Rd + 0.3), webT = Math.max(0.8, 1.2 * m);
  const volWheel = PI * (Rd ** 2 - (Rd - ts) ** 2) * wd + PI * (Rd - ts) ** 2 * webT + PI * P.g2.ra ** 2 * tG + PI * rL ** 2 * (tT + tL) - PI * (req.shaftD / 2) ** 2 * (tT + tL + tG + webT);
  const massW = volWheel * Mw.rho / 1000;                          // g
  const Jw = 0.5 * massW / 1000 * (Rd ** 2 + (Rd - ts) ** 2) * 0.7; // kg·mm² (shell dominated)
  const Tw = Mw.mu * massW / 1000 * G * (req.shaftD / 2) + req.drag;
  const massP = PI * pin.rp ** 2 * (tG + gapW + zT0 + tT + tL) * Mp.rho / 1000;
  const Tp = Mp.mu * massP / 1000 * G * dps / 2 + req.drag * 0.2;
  const eta = 0.97;
  const Ttot = new Array(n).fill(0);
  Ttot[n - 1] = Tw;
  for (let i = n - 2; i >= 0; i--) Ttot[i] = Tw + Tp * zg / zp + Ttot[i + 1] / (eta * eta);
  rep.p(`The worst load case is a <b>full roll-over</b> (e.g. 999…9 → 000…0): every wheel transfers at the same moment, so the units wheel must drive the whole train. While a transfer is in progress the ratio lower-wheel → higher-wheel is exactly 1:1 (segment pitch radius = gear pitch radius), so the torque required at wheel <i>i</i> is its own drag plus the torque of all higher wheels divided by the efficiency of two meshes:`);
  rep.eq(`${sub('T', 'i')} = ${sub('T', 'drag')} + ${sub('T', 'p')}${frac(sub('z', 'g'), sub('z', 'p'))} + ${frac(sub('T', 'i+1'), 'η²')}, &nbsp;&nbsp; ${sub('T', 'drag')} = μ·${sub('m', 'w')}·g·${frac(sub('d', 's'), 2)} + ${sub('T', 'lube')}`);
  rep.table([
    ['Wheel mass', sub('m', 'w'), massW, 'g', `${Mw.name}`], ['Wheel inertia', sub('J', 'w'), Jw, 'kg·mm²', ''],
    ['Drag per wheel', sub('T', 'drag'), Tw, 'N·mm', `incl. ${req.drag} N·mm lubricant/seal allowance`],
    ['Pinion drag', sub('T', 'p'), Tp, 'N·mm', ''], ['Mesh efficiency', 'η', eta, '', 'per involute mesh'],
    ...Ttot.map((t, i) => [`Torque at wheel ${i + 1} (${i === 0 ? 'units' : '10^' + i})`, sub('T', i + 1), t, 'N·mm', i === 0 ? 'worst case seen by the drive' : '']),
  ]);
  // speed / impact
  const rpmU = req.rpm * req.countsPerRev / 10;
  const omega = rpmU * TAU / 60;
  const vPitch = omega * P.g2.rp / 1000;                           // m/s
  const Jeq = (Jw + 0.5 * massP / 1000 * pin.rp ** 2 * (zg / zp) ** 2) * (n - 1);
  const F1 = Ttot[1] / eta / P.g2.rp;                               // N, on segment/pinion at the units→tens transfer
  const st = toothStrength({ Ft: F1, vel: vPitch, b: tT, m, z: zp, x: xp, mat: mP, impactVel: omega * P.g2.rp, Jeq, r: P.g2.rp });
  rep.p(`<b>Static strength</b> uses the Lewis equation with the Barth velocity factor (Shigley, <i>Mechanical Engineering Design</i>, Eq. 14-4/14-8). The weakest member is the small pinion in the ${fmt(tT, 2)} mm wide segment zone.`);
  rep.eq(`σ = ${sub('K', 'v')}${frac(sub('F', 't'), `${v('b')}·${v('m')}·${v('Y')}`)}, &nbsp;&nbsp; ${sub('K', 'v')} = ${frac(`3.05 + ${v('v')}`, '3.05')}`);
  rep.p(`<b>Carry impact.</b> In a transfer-pinion counter the higher wheels are at rest until the segment tooth strikes the pinion; they must jump to the speed of the lower wheel in one tooth contact. Treating the tooth pair as a spring of stiffness ${v('k')} = ${v("c'")}·${v('b')} (ISO 6336 single-pair stiffness scaled by Young's modulus) and the driven train as an equivalent mass ${sub('m', 'eq')} = ${sub('J', 'eq')}/${sub('r', '')}², an elastic collision gives the peak force:`);
  rep.eq(`${sub('F', 'imp')} = Δ${v('v')}·√(${v('k')}·${sub('m', 'eq')}), &nbsp;&nbsp; Δ${v('v')} = ω·${sub('r', 'g')}`);
  // max speed: solve σ_total = σ_allow
  let rpmMax = 0;
  for (let r = 10; r < 200000; r *= 1.05) {
    const om = r * TAU / 60, vv = om * P.g2.rp / 1000;
    const s2 = toothStrength({ Ft: F1, vel: vv, b: tT, m, z: zp, x: xp, mat: mP, impactVel: om * P.g2.rp, Jeq, r: P.g2.rp });
    if (s2.sf < 1.5) break; rpmMax = r;
  }
  rep.table([
    ['Tangential force (units→tens)', sub('F', 't'), F1, 'N', 'worst-case roll-over'],
    ['Units-wheel speed at max input', sub('n', 'u'), rpmU, 'rpm', `input ${req.rpm} rpm`], ['Pitch-line velocity', v('v'), vPitch, 'm/s', ''],
    ['Lewis form factor', v('Y'), st.Y, '', `z = ${zp}, x = ${fmt(xp, 2)}`], ['Velocity factor', sub('K', 'v'), st.Kv, '', ''],
    ['Bending stress (static)', 'σ', st.sigma, 'MPa', ''], ['Impact force', sub('F', 'imp'), st.Fimp, 'N', ''], ['Impact bending stress', sub('σ', 'imp'), st.sigImp, 'MPa', ''],
    ['Allowable stress', sub('σ', 'all'), st.sb, 'MPa', Mp.name], ['Safety factor', sub('S', 'F'), st.sf, '', 'target ≥ 1.5'],
    ['Max. units-wheel speed for S ≥ 1.5', sub('n', 'max'), rpmMax, 'rpm', `≈ ${fmt(rpmMax * 10 / req.countsPerRev, 0)} rpm at the input`],
  ]);
  rep.ok(st.sf >= 1.5, `Pinion tooth safety factor ${fmt(st.sf, 2)} ≥ 1.5 at ${req.rpm} rpm input.`, `Pinion teeth over-stressed (S = ${fmt(st.sf, 2)}) at ${req.rpm} rpm: reduce speed, increase module/face width, or use a stronger material.`);

  // ------------------------------------------------- 7. input stage
  const Rspace = Math.min(Rd + coverClr + (req.H - fit.Hneed) / 2, Rd + 6) - 0.5;
  const drive = designInput({ type: req.inputType, countsPerRev: req.countsPerRev, rpmIn: req.rpm, mat: mW, Tout: Ttot[0], Rspace: Math.max(Rd * 0.9, Rspace), Rdriven: Rd - 0.1, tZone: 3, dShaft: req.shaftD, dShaftIn: pickPin(clamp(req.shaftD * 0.8, 1, 4)), rep, lever: req.leverL > 0 ? req.leverL : undefined, inShaftLen: 16, top: Rd + coverClr + 1.0, obstacles: [{ c: [0, -a], r: dps / 2 + 0.2 }], mountNote: 'Screwed to the right side plate (2 × M1.6).', holdPinCrosses: true });

  // ------------------------------------------------- 8. reset
  let reset = null;
  if (req.reset) {
    const r1 = Math.min(a - pin.ra - cl, P.g2.rf, rL) - 0.15, r0 = Math.max(req.shaftD / 2 + 0.7, 0.45 * r1);
    reset = designReset(rep, { r0, r1, Tdrag: Tw, n, ts });
    reset.r0 = r0; reset.r1 = r1;
  }

  // ------------------------------------------------- 9. bearings & life
  rep.sec('life', 'Bearings, fits and life', '⏱');
  reportBearing(rep, { d: req.shaftD, L: tT + tL + wd + tG, F: massW / 1000 * G + F1, n: rpmU, mat: mW, label: 'Units wheel on main shaft' });
  rep.p(`Recommended fits: wheels on the main shaft H9/h8 (≈0.03–0.08 mm clearance; plastics need the larger value because of moisture and thermal growth, α = ${Mw.alpha}·10⁻⁶/K); pinions on the pinion shaft H9/h8; shafts in the side plates H8/h7 or pressed. End float of the wheel stack 0.1–0.2 mm total.`);
  reportLife(rep, n, req.life, [
    ['Design life', '', req.life, 'counts', ''],
    ['Units wheel revolutions', '', req.life / 10, 'rev', ''],
    ['Units→tens transfers', '', req.life / 10, 'events', 'highest-loaded pinion'],
    ['Teeth loading per pinion tooth', '', req.life / 10 * carryT / zp, 'cycles', `each transfer loads ${carryT} of ${zp} teeth`],
    ...Array.from({ length: Math.min(n - 1, 4) }, (_, i) => [`Transfers into wheel ${i + 2}`, '', req.life / 10 ** (i + 1), 'events', '']),
  ]);

  // ================================================================ PARTS
  const parts = [], insts = [];
  const ds = req.shaftD, bore = ds + 0.06;
  const camW = camW0;
  // feature stack (local z → global +X):  [cam] [T] [L] [drum] [gear|drive]
  const zT = camW > 0 ? camW + 0.25 : 0;
  const stack = (isUnits) => {
    const F = [];
    if (reset) F.push(feat('Heart cam', simplifyClosed(samplePolar(reset.profile, 1440), 0.002), 0, camW, [circ(bore / 2)]));
    F.push(feat('Transfer segment (2 T)', simplifyClosed(samplePolar(seg.profile, 7200), 0.0015), zT, zT + tT, [circ(bore / 2)]));
    F.push(feat('Locking ring + slot', simplifyClosed(samplePolar(ringZone, 7200), 0.0015), zT + tT, zT + tT + tL, [circ(bore / 2)]));
    F.push(...drumFeatures(Rd, ts, wd, zT + tT + tL, bore, webT));
    const z3 = zT + tT + tL + wd;
    if (!isUnits) F.push(feat(`Driven gear ${zg} T`, P.g2.outline ? makeGear({ m, z: zg, x: 0, phase: -PI / 2 + pg / 2 }).outline() : [], z3, z3 + tG, [circ(bore / 2)]));
    else {
      F.push(...driveFeatures(drive, z3, bore));
      for (const d of drive.featuresOnDriven) {
        if (d.dflat) F.push(feat('Drive hub (D-flat bore)', circlePts(0, 0, Math.max(ds, 1.5 * ds), 64), z3, z3 + Math.max(1.5, ds), [{ pts: dFlat(ds / 2) }]));
      }
    }
    F.push(hubTube(F, bore, ds));
    return F;
  };
  const wheelLen = (isUnits) => { const F = stack(isUnits); return Math.max(...F.map(f => f.z1)); };
  const digitStrip = digitStripEntities(Rd, wd, hc);
  const wheelTable = [['Digits', '0–9, rolling upward'], ['Drum Ø', fmt(2 * Rd)], ['Band width', fmt(wd)], ['Char. height', fmt(hc, 2)], ['20 T gear', `m ${m}, x 0`], ['Segment', `2 teeth, tip Ø${fmt(2 * Math.min(rL, P.g2.ra))}`], ['Ring Ø', fmt(2 * rL, 3)], ['Bore', `Ø${fmt(ds)} H9`]];
  parts.push(part('wheel_units', 'Units wheel', 1, mW, stack(true), { group: 'Number wheels', table: wheelTable, notes: ['Digits printed/engraved: see digit-band artwork.', drive.type === 'direct' ? 'D-flat bore keys the wheel to the input shaft.' : 'Runs free on the stationary main shaft.'], digitStrip: digitStrip.ents, drum: { Rd, w: wd, z0: zT + tT + tL, hc } }));
  parts.push(part('wheel', 'Number wheel (tens and higher)', n - 1, mW, stack(false), { group: 'Number wheels', table: wheelTable, notes: ['Identical for all higher wheels (one mould/program).', 'Digit "0" centred at 90° from the 20 T reference tooth space.'], digitStrip: digitStrip.ents, drum: { Rd, w: wd, z0: zT + tT + tL, hc } }));
  const pinLen = tG + gapW + zT + tT + tL - 0.1;
  const pinPartFull = makeGear({ m, z: zp, x: xp, tipOverride: pin.ra, phase: phP });
  parts.push(part('pinion', `Transfer pinion ${zp} T (mutilated)`, n - 1, mP, [
    feat(`Full-tooth section ${zp} T`, pinPartFull.outline(), 0, tG + gapW + zT + tT - 0.05, [circ((dps + 0.05) / 2)]),
    feat('Mutilated (locking) section', simplifyClosed(samplePolar(mut.profile, 2400), 0.001), tG + gapW + zT + tT - 0.05, pinLen, [circ((dps + 0.05) / 2)]),
  ], { group: 'Transfer', table: [...gearTable(pinPartFull, pinLen), ['Mutilated', `alternate teeth cut to Ø${fmt(2 * stub, 3)}`], ['Bore', `Ø${fmt(dps)} H9`]], notes: ['Mutilated section faces the LOWER wheel (towards the units end).'] }));
  // global layout along X
  const Lu = Math.max(wheelLen(true), zT + tT + tL + wd + drive.width), Lw = wheelLen(false);
  const totalStack = Lw * (n - 1) + Lu + gapW * (n - 1) + (camW > 0 ? 0 : 0);
  const xL = -totalStack / 2 - cl, xR = totalStack / 2 + cl;
  const xs = []; let x = -totalStack / 2;
  for (let k = n - 1; k >= 0; k--) { xs[k] = x; x += (k === 0 ? Lu : Lw) + gapW; }
  for (let k = n - 1; k >= 0; k--) {
    const isU = k === 0;
    insts.push(inst(isU ? 'wheel_units' : 'wheel', `w${k}`, [xs[k], 0, 0], BASIS.X, { spin: `w${k}`, explode: [(k - (n - 1) / 2) * -6, 0, 0], label: isU ? 'units' : `10^${k}` }));
  }
  for (let k = 0; k < n - 1; k++) {
    // pinion between wheel k+1 (left) and wheel k (right): starts at left face of wheel k+1's 20 T gear
    const xg = xs[k + 1] + Lw - tG;
    insts.push(inst('pinion', `p${k}`, [xg, 0, -a], BASIS.X, { spin: `p${k}`, explode: [(k - (n - 1) / 2) * -6 - 3, 0, -10] }));
  }
  // shafts
  const Lsh = xR - xL + 2 * tpl + 2;
  parts.push(shaftPart('main_shaft', drive.type === 'direct' ? 'Main / input shaft' : 'Main shaft (stationary)', 1, ds, Lsh + (drive.type === 'direct' ? 8 : 0), 'SS303', drive.type === 'direct' ? ['D-flat over the units-wheel length.'] : []));
  parts.push(shaftPart('pinion_shaft', 'Pinion shaft', 1, dps, Lsh));
  insts.push(inst('main_shaft', 'main_shaft', [xL - tpl - 1, 0, 0], BASIS.X, { spin: drive.type === 'direct' ? 'input' : null, explode: [-26, 0, 0] }));
  insts.push(inst('pinion_shaft', 'pinion_shaft', [xL - tpl - 1, 0, -a], BASIS.X, { explode: [-26, 0, -10] }));
  // drive stage instances: drive frame origin at units wheel's right gear zone
  const xDrive = xs[0] + zT + tT + tL + wd;
  const DF = { origin: [xDrive, 0, 0], basis: [[0, -1, 0], [0, 0, -1], [1, 0, 0]] }; // free side (−x local) → global +Y? choose below
  // free side should be below (−Y): local x → +Y so local −x → −Y
  DF.basis = [[0, 1, 0], [0, 0, 1], [1, 0, 0]];
  for (const pt of drive.parts) parts.push(pt);
  for (const it of drive.inst) insts.push({ ...it, frame: DF });
  // reset comb
  if (reset) {
    const fingerL = Rd + coverClr + 1.0 - reset.r0 + 0.2;
    const comb = [];
    const combLen = totalStack + 2;
    comb.push(feat('Bar', [[-combLen / 2, 0], [combLen / 2, 0], [combLen / 2, 1.5], [-combLen / 2, 1.5]], 0, Math.max(1.2, camW)));
    parts.push(part('reset_comb', 'Reset comb', 1, 'BRASS', [comb[0], ...xs.map((xx, k) => feat(`Finger ${k}`, [[xx - 0.0, -fingerL], [xx + camW, -fingerL], [xx + camW, 0.01], [xx, 0.01]].map(p => [p[0], p[1]]), 0, Math.max(1.2, camW)))], { group: 'Reset', table: [['Fingers', n], ['Stroke', `${fmt(reset.r1 - reset.r0 + 0.4, 2)} mm`]], notes: ['Spring-returned; fingers enter the cam gaps between wheels.'] }));
    insts.push(inst('reset_comb', 'reset_comb', [0, reset.r1 + 0.3 + fingerL, -Math.max(1.2, camW) / 2], BASIS.I, { explode: [0, 14, 0], resetKey: true }));
  }
  // frame
  let yTop = Math.max(Rd + coverClr + 1.0, drive.topE ?? 0), yBot = -Math.max(Rd + coverClr, drive.below + 0.8) - 0.4;
  let zFront = Rd + coverClr, zBack = -Math.max(a + pin.ra + cl + 1.2, (drive.back ?? 0) + 0.8);
  if (drive.holdPivot) {                      // the holding-pawl pin is fixed in the side plate: keep ≥1.5 mm of plate round it
    const [hx, hy] = drive.holdPivot.c, e = drive.holdPivot.r + 1.6;
    yTop = Math.max(yTop, hx + e); yBot = Math.min(yBot, hx - e); zFront = Math.max(zFront, hy + e); zBack = Math.min(zBack, hy - e);
  }
  const holes = [{ c: [0, 0], r: (ds + 0.02) / 2 }, { c: [0, -a], r: (dps + 0.02) / 2 }];
  if (drive.holdPivot) holes.push({ ...drive.holdPivot, rightOnly: true });
  const coverHoles = drive.type === 'worm' ? [{ c: [xDrive + drive.gearData.cz, -drive.gearData.a], r: drive.parts.find(p => p.id === 'in_shaft').shaft.d / 2 + 0.1 }] : [];
  if (drive.type === 'spur') holes.push({ c: [-drive.gearData.a, 0], r: 0.6, rightOnly: true });
  const hcW = 0.85 * pitch;
  const frame = drumFrame({ xL, xR, yTop, yBot, zFront, zBack, tpl, mat: req.frameMat, holesLocal: holes, winW: totalStack - 1, winH: Math.min(hcW, Rd), winX: 0, coverTransparent: false, coverHoles });
  parts.push(...frame.parts); insts.push(...frame.insts);
  const env = { L: xR - xL + 2 * tpl + (drive.type === 'spur' ? 0 : 0), H: yTop - yBot + tpl, W: zFront - zBack + tpl * 0.8 };

  rep.sec('shafts', 'Shaft stiffness during a carry', '⎯');
  reportShafts(rep, { m, shafts: [{ label: 'Main shaft', d: ds, L: xR - xL, F: F1, Fimp: st.Fimp, kTooth: st.k }, { label: 'Pinion shaft', d: dps, L: xR - xL, F: F1, Fimp: st.Fimp, kTooth: st.k }] });
  rep.sec('envelope', 'Envelope check', '▭');
  rep.table([
    ['Length (axis)', 'L', env.L, 'mm', `available ${req.L}`], ['Height', 'H', env.H, 'mm', `available ${req.H}`], ['Depth', 'D', env.W, 'mm', `available ${req.W}`],
  ]);
  rep.ok(env.L <= req.L + 1e-6, `Length ${fmt(env.L, 1)} mm fits ${req.L} mm.`, `Length ${fmt(env.L, 1)} mm exceeds the available ${req.L} mm.`);
  rep.ok(env.H <= req.H + 1e-6, `Height ${fmt(env.H, 1)} mm fits ${req.H} mm.`, `Height ${fmt(env.H, 1)} mm exceeds the available ${req.H} mm${drive.below > Rd ? ' (the drive stage hangs below the drums)' : ''}.`);
  rep.ok(env.W <= req.W + 1e-6, `Depth ${fmt(env.W, 1)} mm fits ${req.W} mm.`, `Depth ${fmt(env.W, 1)} mm exceeds the available ${req.W} mm.`);

  // ================================================================ KINEMATICS
  const kin = (count) => {
    const isR = drive.type === 'ratchet';
    let u, strokePhase = 0;
    if (isR) { const f = count - Math.floor(count); u = Math.floor(count) + Math.min(1, f / 0.5); strokePhase = f < 0.5 ? f / 0.5 : 1 - (f - 0.5) / 0.5; }
    else u = count;
    const pos = carryChain(u, n, 1, s => s);
    const A = {};
    pos.forEach((p, i) => { A[`w${i}`] = -TAU * p / 10; });
    for (let i = 0; i < n - 1; i++) A[`p${i}`] = TAU * pos[i + 1] / 10 * zg / zp;
    Object.assign(A, drive.kin(A.w0, strokePhase, count - Math.floor(count)));
    return { angles: A, pos };
  };
  const summary = {
    topology: 'Drum counter — transfer pinions', toothSF: st.sf, toothMat: mP, digits: n, capacity: 10 ** n - 1, charHeight: hc, module: m, drumD: 2 * Rd,
    readDist: leg.dMin / 1000, Tin: drive.Tin, rpmMax: rpmMax * 10 / req.countsPerRev, env, drive: drive.type, carrySpread: 1,
    partsCount: parts.reduce((s, p) => s + p.qty, 0)
  };
  return { rep, parts, insts, kin, summary, axis: 'X', viewAxis: [0, 0, 1], digitAngle: PI / 2 };
}
function dFlat(r) { const pts = []; const flat = 0.8 * r; for (let i = 0; i <= 64; i++) { const a = -Math.acos(flat / r) + (TAU - 2 * Math.acos(flat / r)) * i / 64 + Math.acos(flat / r) * 2; } const a0 = Math.acos(flat / r); for (let i = 0; i <= 60; i++) { const t = a0 + (TAU - 2 * a0) * i / 60; pts.push([r * Math.cos(t), r * Math.sin(t)]); } return pts; }
