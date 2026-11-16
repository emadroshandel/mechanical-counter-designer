// ============================================================================
// Topology C — Dial register (clock-dial counter, as in utility meters).
//  A row of arbors; arbor k carries a pointer reading 0–9 and turns 10× slower
//  than arbor k−1 through a continuous 1:10 spur reduction (pinion z_p on arbor
//  k−1 drives wheel 10·z_p on arbor k).  Adjacent pointers turn in opposite
//  directions, so the dial numbering alternates CW / CCW.
// ============================================================================
import { PI, TAU, rad, deg, fmt, clamp, circlePts, rot } from './geom.js';
import { makeGear, gearPair, xMinUndercut, STD_MODULES, topPair } from './gear.js';
import { MATERIALS, pickPin, pickPinBelow } from './materials.js';
import { Report, v, sub, frac } from './report.js';
import { feat, part, inst, circ, BASIS, shaftPart, designInput, reportGearPair, explainInvolute, toothStrength, reportLegibility, reportLife, gearTable, reportBearing, G, driveFeatures } from './common.js';
import { roundedRect } from './mechanisms.js';
import { figure, P as FP, C as FC, Ln, Tx } from './figs.js';
import { xform } from './geom.js';

export function designDial(req) {
  const rep = new Report();
  const n = req.digits, zp = req.dialPinion ?? 10, zw = 10 * zp;
  const mW = req.wheelMat, mP = req.pinionMat, Mw = MATERIALS[mW], Mp = MATERIALS[mP];
  const cl = req.clearance, tpl = req.plateT;

  rep.sec('concept', 'Working principle', '◎');
  rep.p(`The <b>dial register</b> is the mechanism of electricity, gas and water meters. ${n} arbors stand in a row between a back plate and a dial plate. Each arbor carries a pointer over a dial marked 0–9. Arbor 1 (units) is driven by the input. Each arbor drives the next through a ${zp}-tooth pinion meshing a ${zw}-tooth wheel, a continuous 1:10 reduction:`);
  rep.eq(`${sub('n', 'k+1')} = ${sub('n', 'k')}·${frac(sub('z', 'p'), sub('z', 'w'))} = ${frac(sub('n', 'k'), '10')} &nbsp;&nbsp;→&nbsp;&nbsp; pointer k shows ⌊count / 10<sup>k−1</sup>⌋ mod 10 (plus a fraction)`);
  rep.p(`There is no intermittent motion: every pointer turns continuously and smoothly, so no impact, no locking elements and the lowest drive torque of all topologies. Because each mesh reverses the direction, <b>adjacent dials are numbered in opposite directions</b> (alternately clockwise and counter-clockwise), which is why meter dials look the way they do. The reading rule follows from the continuous motion: read the digit each pointer has just <i>passed</i>. If a pointer sits almost exactly on a digit, check the dial to its right: if that one has not yet passed 0, take the lower digit.`);
  rep.p(`The gears of arbor k and k+1 overlap in plan, so meshing pairs are placed in <b>three axial planes</b> (pair k in plane k mod 3). Two planes would not work: the wheel of arbor k+1 and the pinion of arbor k+2 would sit at exactly the meshing centre distance in the same plane and engage.`);
  rep.ref('References: Uicker et al., §10 (gear trains); Rothbart, <i>Mechanical Design Handbook</i>, §3 (counters and registers); IEC 62053/ANSI C12 register conventions.');

  const xp = Math.max(0, xMinUndercut(zp));
  const tGear = req.gearT > 0 ? req.gearT : null;
  const radial = m => {
    const P = topPair(gearPair(zp, zw, m, rad(20), xp, 0)); const a = P.a;
    const da = Math.max(0.8, pickPinBelow(Math.max(0.8, 2 * (P.g1.rf - Math.max(0.3, 0.5 * m)))));
    const Rdial = a / 2 - 0.5;
    const L = (n - 1) * a + 2 * (P.g2.ra + cl + 1.2) + 0;
    const H = 2 * (P.g2.ra + cl + 1.2);
    const tg = tGear ?? Math.max(1.0, 2.5 * m);
    const D = tpl + 3 * (tg + 0.4) + 0.4 + tpl + 2.0 + 4;           // back plate, 3 planes, front plate, pointers, drive allowance
    return { m, P, a, da, Rdial, L, H, D, tg };
  };
  rep.sec('radial', 'Module and dial spacing', '⌀');
  rep.p(`Arbor spacing equals the gear centre distance ${sub('a', 'w')}; the ${zw}-tooth wheels (Ø${'≈'}0.9·2${sub('a', 'w')}) set the height, and the row of ${n} arbors sets the length. The program takes the largest standard module whose register fits the envelope. Each dial gets a radius of about half the arbor spacing.`);
  let fit = null; const tried = [];
  for (const m of [...STD_MODULES].reverse()) { if (m > 1.5) continue; const f = radial(m); tried.push(f); if (f.L <= req.L - 2 * tpl && f.H <= req.H && f.D <= req.W) { fit = f; break; } }
  if (!fit) { fit = tried[tried.length - 1]; rep.check('fail', `Smallest module ${fit.m} needs ${fmt(fit.L, 1)} × ${fmt(fit.H, 1)} mm: larger than the envelope.`); }
  const { m, P, a, da, Rdial, tg } = fit;
  rep.table(tried.slice(0, 7).map(f => [`m = ${f.m}`, '', `a = ${fmt(f.a, 2)}`, 'mm', `needs L ${fmt(f.L, 1)} × H ${fmt(f.H, 1)} × D ${fmt(f.D, 1)} ${f === fit ? '← selected' : ''}`]));
  rep.table([['Module', v('m'), m, 'mm', ''], ['Arbor spacing', sub('a', 'w'), a, 'mm', ''], ['Arbor diameter', sub('d', 'a'), da, 'mm', ''], ['Dial radius', sub('R', 'dial'), Rdial, 'mm', ''], ['Gear face width', v('b'), tg, 'mm', '']]);

  rep.sec('gears', 'Register gearing (1 : 10)', '⚙');
  explainInvolute(rep);
  reportGearPair(rep, '', P, ['pinion', 'wheel'], tg);

  {
    const cols = ['#1f5fa8', '#c0392b', '#1f7a4d'], items = [], ax = Array.from({ length: n }, (_, k) => ((n - 1) / 2 - k) * a);
    const wo = makeGear({ m, z: zw, x: 0, phase: PI / zw }).outline(), po = makeGear({ m, z: zp, x: xp, tipOverride: P.g1.ra, phase: 0 }).outline();
    for (let k = 0; k < n; k++) {
      if (k >= 1) items.push(FP(xform(wo, 0, ax[k], 0), { stroke: cols[(k - 1) % 3], fill: cols[(k - 1) % 3], opacity: 0.08, w: 0.8 }));
      if (k <= n - 2) items.push(FP(xform(po, 0, ax[k], 0), { stroke: cols[k % 3], fill: cols[k % 3], opacity: 0.35, w: 0.9 }));
      items.push(FC([ax[k], 0], Rdial, { stroke: '#555', dash: '3 2', w: 0.8 }), FC([ax[k], 0], da / 2, { fill: '#333' }));
      items.push(Tx([ax[k], -P.g2.ra - 0.06 * a], `×${(10 ** k).toLocaleString()}`, { size: 0.9, bold: true }), Tx([ax[k], -P.g2.ra - 0.2 * a], `arbor ${k + 1} · ${k % 2 === 0 ? 'CW' : 'CCW'}`, { size: 0.8 }));
    }
    rep.fig(figure(items, { fontScale: 0.022, maxH: 280 }), 'Plan view of the register (front, units on the right). Colours mark the three gear planes: each pinion (solid) meshes the wheel (light) of the next arbor in the same plane. Dashed circles are the dials.');
  }
  rep.sec('axial', 'Dial legibility', '↔');
  const hc = Math.max(0.6, 0.22 * Rdial);
  rep.p(`Digits are placed on a circle of radius 0.72·${sub('R', 'dial')}, with character height ≈ 0.22·${sub('R', 'dial')}, the proportions used on meter dials.`);
  const leg = reportLegibility(rep, hc);

  rep.sec('torque', 'Torque and strength', '⚡');
  const massW = PI * P.g2.ra ** 2 * tg * 0.7 * Mw.rho / 1000, massP = PI * P.g1.ra ** 2 * tg * Mp.rho / 1000;
  const Ta = Mw.mu * (massW + massP) / 1000 * G * da / 2 + req.drag * 0.5;
  const eta = 0.97; const T = new Array(n).fill(0); T[n - 1] = Ta;
  for (let k = n - 2; k >= 0; k--) T[k] = Ta + T[k + 1] * (zp / zw) / eta;
  rep.p(`Each arbor sees its own drag plus one-tenth of the next arbor's torque (divided by mesh efficiency), so the input torque converges quickly to about 1.1× a single arbor's drag:`);
  rep.eq(`${sub('T', 'k')} = ${sub('T', 'drag')} + ${frac(sub('T', 'k+1'), '10·η')} &nbsp;&nbsp;→&nbsp;&nbsp; ${sub('T', '1')} ≈ ${frac(sub('T', 'drag'), `1 − 1/(10η)`)}`);
  const rpmU = req.rpm * req.countsPerRev / 10, vel = rpmU * TAU / 60 * P.g1.rp / 1000;
  const F = T[1] * 10 / P.g2.rp; // force on the second wheel
  const st = toothStrength({ Ft: T[1] / P.g2.rp, vel, b: tg, m, z: zp, x: xp, mat: mP });
  rep.table([...T.map((t, i) => [`Torque, arbor ${i + 1}`, sub('T', i + 1), t, 'N·mm', '']), ['Units-arbor speed', sub('n', 1), rpmU, 'rpm', ''], ['Pinion bending stress', 'σ', st.sigma, 'MPa', ''], ['Safety factor', sub('S', 'F'), st.sf, '', '']]);
  rep.ok(st.sf >= 1.5, `Register gearing is lightly loaded (S = ${fmt(st.sf, 1)}).`, `Pinion over-stressed.`);

  const Rspace = Math.min(req.H / 2 - 1.5, P.g2.ra + 4);
  const drive = designInput({ type: req.inputType, countsPerRev: req.countsPerRev, rpmIn: req.rpm, mat: mW, Tout: T[0], Rspace, Rdriven: Math.min(a - da / 2 - cl, P.g2.ra), tZone: 3, dShaft: da, dShaftIn: pickPin(clamp(da, 1, 3)), rep, lever: req.leverL > 0 ? req.leverL : undefined, inShaftLen: 14, top: P.g2.ra + cl + 1.2, obstacles: n > 1 ? [{ c: [0, a], r: da / 2 + 0.2 }] : [], mountNote: 'Screwed to the back plate through a 0.4 mm spacer boss (2 × M1.2).', shaftOut: { dir: -1, wall: tpl, ext: 6 } });

  rep.sec('life', 'Bearings and life', '⏱');
  reportBearing(rep, { d: da, L: tpl, F: (massW + massP) / 1000 * G + st.sigma * 0 + T[0] / P.g1.rp, n: rpmU, mat: req.frameMat, label: 'Units arbor pivot in plate' });
  rep.p(`Arbors run in plain holes in the plates (H8/f7), or in jewel/brass bushes for long life at high speed. Recommended end-shake 0.05–0.15 mm per arbor.`);
  reportLife(rep, n, req.life, [['Design life', '', req.life, 'counts', ''], ['Units arbor revolutions', '', req.life / 10, 'rev', ''], ['Load cycles per pinion tooth (arbor 1)', '', req.life / 10, 'cycles', 'continuous mesh: every tooth, every revolution']]);

  // ============ parts
  const parts = [], insts = [];
  const gap = 0.4, z0 = drive.width + 0.4;                       // planes start after drive zone
  const zPlane = j => z0 + j * (tg + gap);
  const zFrontPlate = zPlane(3) + 0.2;
  const xs = Array.from({ length: n }, (_, k) => ((n - 1) / 2 - k) * a);   // arbor k at x (units at right)
  const dir = k => (k % 2 === 0 ? -1 : 1);                          // units turns CW (−) seen from the front
  const L = zFrontPlate + tpl + 2.2;
  const variants = {};
  for (let k = 0; k < n; k++) {
    const hasW = k >= 1, hasP = k <= n - 2;
    const key = `arbor_${hasW ? (k - 1) % 3 : 'n'}_${hasP ? k % 3 : 'n'}`;
    if (!variants[key]) {
      const F = [];
      F.push(feat('Arbor', circlePts(0, 0, da / 2, 40), -tpl, L, []));
      // phases: wheel of arbor k has a space toward arbor k−1 (to its +x side, angle 0 in global frame)
      if (hasW) F.push(feat(`Wheel ${zw} T`, makeGear({ m, z: zw, x: 0, phase: PI / zw }).outline(), zPlane((k - 1) % 3), zPlane((k - 1) % 3) + tg, [circ(da / 2)]));
      if (hasP) F.push(feat(`Pinion ${zp} T`, makeGear({ m, z: zp, x: xp, tipOverride: P.g1.ra, phase: 0 }).outline(), zPlane(k % 3), zPlane(k % 3) + tg, [circ(da / 2)]));
      if (k === 0) F.push(...driveFeatures(drive, 0, da, PI / 2));   // drive frame x = global +Y = 90° in the arbor frame
      variants[key] = { qty: 0, feats: F, k };
    }
    variants[key].qty++;
    variants[key].keys = (variants[key].keys ?? []).concat(k);
  }
  // NOTE: arbor local frame uses BASIS.I (local x → +X); arbor k−1 lies at −x of... we rotate pinion phase per instance instead
  for (const [key, vv] of Object.entries(variants)) {
    const label = vv.keys.length === 1 && vv.keys[0] === 0 ? 'Units arbor' : `Arbor (${vv.keys.map(k => k + 1).join(', ')})`;
    parts.push(part(key, label, vv.qty, mP, vv.feats, { group: 'Arbors', table: [['Pinion', `${zp} T m${m} x${fmt(xp, 3)}`], ['Wheel', `${zw} T m${m}`], ['Arbor Ø', `${da} h7`], ['Length', fmt(L + tpl, 2)]], notes: ['Wheel and pinion pressed / moulded onto the arbor.'] }));
    for (const k of vv.keys) {
      // the pinion of arbor k must point a tooth toward arbor k+1 (at −X) and the wheel must offer a space toward arbor k−1 (+X)
      insts.push(inst(key, `a${k}`, [xs[k], 0, 0], BASIS.I, { spin: `a${k}`, rot0: 0, explode: [0, 0, -4 - 3 * (k % 3)] }));
    }
  }
  // pointers
  const rh = Math.max(1.0, da / 2 + 0.5), wr = Math.min(0.6, rh * 0.5);
  const pointer = [[0, Rdial * 0.85], [-wr, Rdial * 0.45]];
  for (let i = 0; i <= 40; i++) { const t = rad(120) + rad(300) * i / 40; pointer.push([rh * Math.cos(t), rh * Math.sin(t)]); }
  pointer.push([wr, Rdial * 0.45]);
  parts.push(part('pointer', 'Pointer', n, 'BRASS', [feat('Pointer', pointer, 0, 0.4, [circ(da / 2 - 0.02)])], { group: 'Dials', notes: ['Friction fit on the arbor; set to 0 with the register at zero.'] }));
  for (let k = 0; k < n; k++) insts.push(inst('pointer', `ptr${k}`, [xs[k], 0, zFrontPlate + tpl + 0.6], BASIS.I, { spin: `a${k}`, rot0: PI / 2 * 0, explode: [0, 0, 10], pointerFix: true }));
  // plates
  const R0p = P.g2.ra + cl + 1.2, xs0 = (n - 1) * a / 2;
  let xRp = Math.max(xs0 + R0p, xs0 + (drive.back ?? 0) + 3.4), xLp = -xs0 - R0p;
  let yTp = Math.max(R0p, (drive.topE ?? 0)), yBp = -Math.max(R0p, drive.below + cl + 1.2);
  // holes the drive needs in the back plate (drive frame (x, y) → plate (xs[0] − y, x)): holding-pawl pin, input shaft
  const backHoles = [drive.holdPivot, drive.shaftHole].filter(Boolean).map(h => circ(h.r, [xs[0] - h.c[1], h.c[0]]));
  for (const h of backHoles) { const e = h.r + 1.6; xRp = Math.max(xRp, h.c[0] + e); xLp = Math.min(xLp, h.c[0] - e); yTp = Math.max(yTp, h.c[1] + e); yBp = Math.min(yBp, h.c[1] - e); }
  const W = xRp - xLp, H = yTp - yBp, yc = (yTp + yBp) / 2, xc = (xRp + xLp) / 2;
  const plateHoles = xs.map(x => circ((da + 0.02) / 2, [x, 0]));
  const pill = [[xLp + 1.6, yBp + 1.6], [xRp - 1.6, yBp + 1.6], [xLp + 1.6, yTp - 1.6], [xRp - 1.6, yTp - 1.6]];
  parts.push(part('back_plate', 'Back plate', 1, req.frameMat, [feat('Plate', roundedRect(xc, yc, W, H, 1.5), 0, tpl, [...plateHoles, ...backHoles, ...pill.map(c => circ(0.6, c))])], { group: 'Frame', notes: [drive.holdPivot, drive.shaftHole].filter(Boolean).map(h => h.note) }));
  const dials = xs.map((x, k) => ({ c: [x, 0], R: Rdial, dir: dir(k), k }));
  parts.push(part('dial_plate', 'Dial plate (front plate)', 1, req.frameMat, [feat('Plate', roundedRect(xc, yc, W, H, 1.5), 0, tpl, [...plateHoles, ...pill.map(c => circ(0.6, c))])], { group: 'Frame', dials, table: [['Dials', n], ['Numbering', 'alternating CW / CCW']], notes: ['Dial artwork printed/engraved on the front face (see dial layer).'] }));
  insts.push(inst('back_plate', 'back_plate', [0, 0, -tpl], BASIS.I, { explode: [0, 0, -16] }));
  insts.push(inst('dial_plate', 'dial_plate', [0, 0, zFrontPlate], BASIS.I, { explode: [0, 0, 6] }));
  parts.push(part('pillar', 'Pillar (spacer)', 4, 'BRASS', [feat('Pillar', circlePts(0, 0, 1.2, 24), 0, zFrontPlate, [circ(0.6)])], { group: 'Frame', notes: ['M1.2 screws through both plates.'] }));
  pill.forEach((c, i) => insts.push(inst('pillar', `pil${i}`, [c[0], c[1], 0], BASIS.I, { explode: [0, 0, -8] })));
  const DF = { origin: [xs[0], 0, 0], basis: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]] };
  for (const pt of drive.parts) parts.push(pt); for (const it of drive.inst) insts.push({ ...it, frame: DF });
  const env = { L: W, H, W: zFrontPlate + tpl + tpl + 2.0 };
  rep.sec('envelope', 'Envelope check', '▭');
  rep.table([['Width (row of dials)', 'L', env.L, 'mm', `available ${req.L}`], ['Height', 'H', env.H, 'mm', `available ${req.H}`], ['Depth', 'D', env.W, 'mm', `available ${req.W}`]]);
  rep.ok(env.L <= req.L + 1e-6, `Width fits.`, `Width ${fmt(env.L, 1)} mm exceeds ${req.L} mm.`);
  rep.ok(env.H <= req.H + 1e-6, `Height fits.`, `Height ${fmt(env.H, 1)} mm exceeds ${req.H} mm.`);
  rep.ok(env.W <= req.W + 1e-6, `Depth fits.`, `Depth ${fmt(env.W, 1)} mm exceeds ${req.W} mm.`);

  const kin = (count) => {
    const isR = drive.type === 'ratchet'; let u = count, sp = 0, fStroke = 0;
    if (isR) ({ u, sp, f: fStroke } = drive.strokeKin(count));
    const A = {}, pos = [];
    for (let k = 0; k < n; k++) { pos.push(u / 10 ** k); A[`a${k}`] = dir(k) * TAU * pos[k] / 10; }
    // phase alignment for meshing (pinion tooth toward −X neighbour, wheel space toward +X)
    for (let k = 0; k < n; k++) A[`a${k}`] += 0;
    Object.assign(A, drive.kin(A.a0, sp, fStroke));
    return { angles: A, pos };
  };
  const summary = { topology: 'Dial register (meter style)', toothSF: st.sf, toothMat: mP, digits: n, capacity: 10 ** n - 1, charHeight: hc, module: m, drumD: 2 * Rdial, readDist: leg.dMin / 1000, Tin: drive.Tin, rpmMax: Infinity, env, drive: drive.type, carrySpread: 10, partsCount: parts.reduce((s, p) => s + p.qty, 0) };
  return { rep, parts, insts, kin, summary, axis: 'Z', dials };
}
