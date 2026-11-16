// ============================================================================
// Topology B — Drum counter with Geneva-drive transfer.
//  Each wheel carries a single-pin Geneva crank + locking disc.  On a
//  countershaft behind the drums, a compound of an n-slot Geneva wheel and a
//  z_c-tooth pinion turns 1/n rev per transfer and drives the next wheel's
//  z_g gear by 1/10 rev:   (1/n)·(z_c/z_g) = 1/10  →  z_g = 10·z_c/n.
// ============================================================================
import { PI, TAU, rad, deg, fmt, clamp, wrap, rot, circlePts, samplePolar, simplifyClosed, polarLUT } from './geom.js';
import { makeGear, gearPair, xMinUndercut, STD_MODULES, topPair } from './gear.js';
import { genevaGeometry, genevaWheelProfile, genevaDriverProfile, genevaKinematics, genevaPeaks } from './mechanisms.js';
import { MATERIALS, pickPin, pickPinBelow } from './materials.js';
import { Report, v, sub, frac } from './report.js';
import { reportShafts, feat, part, inst, circ, BASIS, shaftPart, designInput, reportGearPair, explainInvolute, toothStrength, reportLegibility, reportLife, gearTable, G, driveFeatures, dFlatPts } from './common.js';
import { drumFeatures, hubTube, hubRadius, carryChain, designReset, drumFrame, reportBearing, digitStripEntities } from './drumcommon.js';
import { figure, chart, P as FP, C as FC, Ln, Tx } from './figs.js';
import { xform } from './geom.js';

const PAIRS = { 3: [9, 30], 4: [8, 20], 5: [8, 16], 6: [9, 15], 8: [12, 15] };

export function designGenevaDrum(req) {
  const rep = new Report();
  const n = req.digits, ns = req.genevaSlots ?? 4;
  const [zc, zg] = PAIRS[ns] ?? PAIRS[4];
  const mW = req.wheelMat, mP = req.pinionMat, Mw = MATERIALS[mW], Mp = MATERIALS[mP];
  const cl = req.clearance, tpl = req.plateT;
  const beta = PI / ns, a0 = PI / 2 - beta;
  const window = 10 * (PI - 2 * beta) / TAU;                       // carry spread in digits
  const centre = 10 - window / 2;                                  // transfer completes exactly when the lower wheel reaches 0

  rep.sec('concept', 'Working principle', '◎');
  rep.p(`${n} number wheels turn on a common main shaft. Each wheel carries on its left side a <b>Geneva crank</b> (one roller pin) and a convex <b>locking disc</b>. Behind the drums a countershaft carries, between each pair of wheels, a free-running compound of an <b>${ns}-slot Geneva wheel</b> and a <b>${zc}-tooth pinion</b> that meshes the ${zg}-tooth gear of the next higher wheel.`);
  rep.p(`Once per revolution of the lower wheel its pin enters a slot and turns the Geneva wheel by 1/${ns} rev (${fmt(360 / ns, 1)}°). Through the pinion this moves the higher wheel by exactly one digit. For the rest of the revolution the convex locking disc sits in a concave arc of the Geneva wheel and holds it, and with it the higher wheel, firmly in place.`);
  rep.eq(`${frac('1', v('n'))}·${frac(sub('z', 'c'), sub('z', 'g'))} = ${frac('1', ns)}·${frac(zc, zg)} = ${frac('1', '10')} &nbsp;&nbsp;→&nbsp;&nbsp; ${sub('z', 'g')} = ${frac(`10·${sub('z', 'c')}`, v('n'))}`);
  rep.p(`<b>Why choose a Geneva?</b> Unlike the transfer pinion, whose segment strikes a stationary pinion, the Geneva pin enters the slot <i>tangentially</i> (slot and crank are perpendicular at entry). The driven train therefore starts from zero velocity with no impact, so this topology tolerates much higher speeds and heavier digit wheels. <b>The price</b> is that the pin stays in the slot for (180° − 360°/${ns}) = ${fmt(180 - 360 / ns, 0)}° of crank rotation, i.e. the transfer is spread over <b>${fmt(window, 2)} digits</b> of the lower wheel instead of one. The pin is phased so that the transfer <i>finishes</i> exactly as the lower wheel reaches 0 (so 0, and every count from 0 to ${fmt(Math.floor(centre - window / 2), 0)}, reads perfectly), but while the lower wheel moves from ${fmt(centre - window / 2, 2)} to 10 the higher wheel shows an intermediate position. That is acceptable for counters read at rest or when only the lowest digit moves fast; fewer slots shorten the spread but raise the acceleration (table below).`);
  rep.ref('Theory: Uicker, Pennock & Shigley, <i>Theory of Machines and Mechanisms</i>, §9.14, Eq. (9.28); Norton, <i>Design of Machinery</i>, §2.18; Rothbart, <i>Mechanical Design Handbook</i>, Eqs. (3.62)–(3.68).');

  // ---- Geneva theory section
  rep.sec('geneva', 'Geneva kinematics', '✣');
  rep.p(`With β = π/n (half the angle between slots), the crank radius and centre distance are related by ${sub('r', 2)} = ${v('c')}·sin β, so the pin enters each slot radially (no shock). Measuring the crank angle θ from the line of centres and writing λ = ${sub('r', 2)}/${v('c')} = sin β, the wheel position, velocity and acceleration are:`);
  rep.eq(`tan ${sub('θ', 3)} = ${frac(`λ sin θ`, `1 − λ cos θ`)}, &nbsp;&nbsp; ${frac(sub('ω', 3), sub('ω', 2))} = ${frac(`λ cos θ − λ²`, `1 + λ² − 2λ cos θ`)}, &nbsp;&nbsp; ${frac(sub('α', 3), `${sub('ω', 2)}²`)} = −${frac(`λ(1 − λ²) sin θ`, `(1 + λ² − 2λ cos θ)²`)}`, 'valid for |θ| ≤ π/2 − β');
  {
    const gg = genevaGeometry(ns, 1, 0.05), sp3 = [], sv = [], sa = [];
    for (let i = 0; i <= 200; i++) { const th = -a0 + 2 * a0 * i / 200, k = genevaKinematics(gg, th); const x = (a0 - th) * 180 / PI; sp3.push([x, (beta - k.angle) / (2 * beta)]); sv.push([x, k.vel]); sa.push([x, -k.acc]); }
    rep.fig(chart({ series: [{ name: 'wheel position (0→1 index)', pts: sp3, color: '#0072B2' }, { name: 'ω₃/ω₂', pts: sv, color: '#E69F00', dash: '6 3' }], series2: [{ name: 'α₃/ω₂²', pts: sa, color: '#D55E00', dash: '2 2' }], xlabel: 'crank rotation during engagement (°)', ylabel: 'position, velocity ratio (–)', ylabel2: 'acceleration ratio (–)', summary: `Velocity is zero at entry and exit and peaks at ${fmt(genevaPeaks(gg).vMax, 2)}; acceleration starts at tan β and peaks at ±${fmt(genevaPeaks(gg).aMax, 2)}.` }), `Motion law of the ${ns}-slot Geneva over its ${fmt(180 - 360 / ns, 0)}° drive angle (Uicker Eq. 9.28 and its derivative). Velocity starts and ends at zero; acceleration jumps to ω²·tan β at entry.`);
  }
  rep.p(`The velocity is zero at entry and exit (smooth start), but the acceleration jumps from 0 to ${sub('ω', 2)}²·tan β at entry. That finite jerk is why Genevas run quieter at moderate speed than at high speed. Comparison of slot counts:`);
  const rows = [];
  for (const k of [3, 4, 5, 6, 8]) {
    const g = genevaGeometry(k, 1, 0.05), pk = genevaPeaks(g);
    rows.push([`${k} slots`, '', `${fmt(180 - 360 / k, 0)}° / ${fmt(10 * (PI - 2 * PI / k) / TAU, 2)} digits`, '', `ω₃max/ω₂ = ${fmt(pk.vMax, 2)},  α₃max/ω₂² = ${fmt(pk.aMax, 2)},  entry ${fmt(pk.aEntry, 2)}${k === ns ? '  ← selected' : ''}`]);
  }
  rep.table(rows, ['Slots', '', 'Drive angle / carry spread', '', 'Peak ratios']);

  // ---- radial sizing
  const xc = Math.max(0, xMinUndercut(zc)), xg = Math.max(0, xMinUndercut(zg));
  const coverClr = Math.max(0.6, 2 * cl);
  const radial = (m) => {
    const P = topPair(gearPair(zc, zg, m, rad(20), xc, xg));
    const C = P.a;
    const dcs = Math.max(0.6, pickPinBelow(Math.max(0.6, 2 * (P.g1.rf - Math.max(0.65, 0.6 * m)))));
    const clr = Math.max(cl, 0.3 * m);
    const dPin = pickPinBelow(clamp(0.12 * C, 0.6, 4));
    const g = genevaGeometry(ns, C, dPin / 2, Math.max(0.05, cl * 0.6));
    const Rd = C - dcs / 2 - clr;
    const behind = C + Math.max(g.Rw, P.g1.ra) + cl + 1.2;
    return { m, P, C, dcs, clr, dPin, g, Rd, Hneed: 2 * (Rd + coverClr) + 2 * tpl + 2, Wneed: Rd + coverClr + tpl + behind + tpl };
  };
  rep.sec('radial', 'Module, centre distance and drum diameter', '⌀');
  rep.p(`The Geneva centre distance must equal the gear centre distance of the countershaft pinion and the ${zg} T gear, because both mesh around the same pair of axes: ${v('c')} = ${sub('a', 'w')}(${sub('z', 'c')}, ${sub('z', 'g')}, ${v('m')}). The drums must clear the countershaft, so ${sub('R', 'd')} = ${v('c')} − ${sub('d', 'cs')}/2 − clearance. As with every topology, the program picks the largest standard module that fits the envelope.`);
  let fit = null; const tried = [];
  for (const m of [...STD_MODULES].reverse()) { if (m > 2) continue; const f = radial(m); tried.push(f); if (f.Hneed <= req.H && f.Wneed <= req.W) { fit = f; if (!(req.charHeight > 0) || 0.7 * TAU * f.Rd / 10 <= req.charHeight * 1.3) break; } }
  if (!fit) { fit = tried[tried.length - 1]; rep.check('fail', `Smallest module ${fit.m} needs ${fmt(fit.Hneed, 1)} × ${fmt(fit.Wneed, 1)} mm (H × D): larger than the envelope.`); }
  const { m, P, C, dcs, clr, dPin, g, Rd } = fit;
  const pk = genevaPeaks(g);
  rep.table(tried.slice(0, 8).map(f => [`m = ${f.m}`, '', `c = ${fmt(f.C, 2)}, R_d = ${fmt(f.Rd, 2)}`, 'mm', `needs H ${fmt(f.Hneed, 1)} × D ${fmt(f.Wneed, 1)} ${f === fit ? '← selected' : ''}`]), ['Candidate', '', 'Geometry', '', 'Envelope']);
  rep.table([
    ['Centre distance', v('c'), C, 'mm', ''], ['Crank (pin circle) radius', sub('r', 2), g.r2, 'mm', 'r₂ = c·sin β'],
    ['Roller pin diameter', sub('d', 'pin'), dPin, 'mm', 'standard dowel, hardened'], ['Geneva wheel radius', sub('R', 'w'), g.Rw, 'mm', 'R = √((c cos β)² + r_pin²)'],
    ['Slot width', v('w'), g.slotW, 'mm', ''], ['Slot bottom (centre radius)', sub('r', 's'), g.slotBottom, 'mm', 'c − r₂ − clearance'],
    ['Locking-disc radius', sub('R', 'L'), g.Rlock, 'mm', ''], ['Drum radius', sub('R', 'd'), Rd, 'mm', ''],
    ['Countershaft diameter', sub('d', 'cs'), dcs, 'mm', ''],
  ]);
  const shaftClear = C - g.Rw - g.cl - req.shaftD / 2;
  rep.ok(shaftClear > 0.15, `Geneva wheel clears the main shaft by ${fmt(shaftClear, 2)} mm.`, `Geneva wheel reaches the main shaft (clearance ${fmt(shaftClear, 2)} mm): use fewer slots, a smaller main shaft or larger module.`);
  const slotWall = g.slotBottom - g.slotW / 2 - (dcs + 0.05) / 2;
  rep.ok(slotWall >= 0.4, `Geneva slots end ${fmt(slotWall, 2)} mm short of the countershaft bore.`, `The Geneva slots run into the countershaft bore (wall ${fmt(slotWall, 2)} mm): with ${ns} slots the crank radius is ${fmt(g.r2 / C * 100, 0)} % of the centre distance and leaves no hub. Use more slots.`);
  const armWall = Math.max(0.5, Math.min(0.8, C - dcs / 2 - cl - g.r2 - dPin / 2 - 0.05));   // wall round the pressed roller pin
  const crankR = g.r2 + dPin / 2 + armWall;
  rep.ok(crankR < C - dcs / 2 - cl, `Crank arm tip (sweeps R ${fmt(crankR, 2)}) clears the countershaft (${fmt(C - dcs / 2, 2)}).`, `Crank arm tip (R ${fmt(crankR, 2)}) collides with the countershaft at ${fmt(C - dcs / 2, 2)}.`);

  rep.sec('gears', 'Countershaft gearing', '⚙');
  explainInvolute(rep);
  const tG = Math.max(1.0, 2.2 * m), tGe = Math.max(1.0, 1.6 * dPin), tA = Math.max(0.8, 0.8 * dPin);
  reportGearPair(rep, '', P, ['countershaft pinion', `${zg} T gear`], tG);

  // ---- axial & digits
  rep.sec('axial', 'Axial layout and digit size', '↔');
  const gapW = Math.max(0.35, 1.5 * cl);
  const camW = req.reset ? Math.max(1.0, 1.6 * m) : 0, zG0 = camW > 0 ? camW + 0.25 : 0;
  const perWheel = zG0 + tGe + tA + tG;
  const est = { direct: 0, spur: Math.max(1.6, 3 * m) + 0.4, worm: Math.max(2, 6 * m) + 0.4, ratchet: 2 * Math.max(1.5, 0.12 * Rd) + 4.6, auto: Math.max(2, 6 * m) + 0.4 }[req.inputType] ?? 3;
  let wd = (req.L - 2 * tpl - 2 * cl - est - n * perWheel - n * gapW) / n;
  const hByDrum = 0.7 * TAU * Rd / 10, wNeed = h => 0.6 * h + 2 * (0.15 * h + 0.4);
  let hc = Math.min(hByDrum, req.charHeight > 0 ? req.charHeight : Infinity);
  if (wd < wNeed(hc)) hc = Math.max(0.5, (wd - 0.8) / 0.9);
  const wCap = Math.max(wNeed(hc) * 1.35, 2.5); if (wd > wCap) wd = wCap;
  if (wd < 1.5) { rep.check('fail', `Envelope length too short for ${n} digits.`); wd = 1.5; }
  rep.p(`Per wheel: ${req.reset ? 'reset cam, ' : ''}Geneva/locking zone ${fmt(tGe, 2)} mm, crank plate ${fmt(tA, 2)} mm, drum band, ${zg} T gear ${fmt(tG, 2)} mm, plus a ${fmt(gapW, 2)} mm running gap. The leftover length becomes the drum width.`);
  rep.table([['Drum band width', sub('w', 'd'), wd, 'mm', ''], ['Digit pitch', sub('p', 'digit'), TAU * Rd / 10, 'mm', ''], ['Character height', sub('h', 'c'), hc, 'mm', '']]);
  const leg = reportLegibility(rep, hc);
  rep.check('warn', `Carry spread = ${fmt(window, 2)} digits: the higher wheel is between digits while the lower wheel reads ${fmt(centre - window / 2, 1)}…9.9. Use the transfer-pinion topology if every digit must be crisp at every count.`);

  // ---- torque, dynamics
  rep.sec('torque', 'Torque, Geneva dynamics and speed limit', '⚡');
  const ts = Math.max(0.6, 0.06 * Rd + 0.3), webT = Math.max(0.8, 1.2 * m);
  const massW = (PI * (Rd ** 2 - (Rd - ts) ** 2) * wd + PI * (Rd - ts) ** 2 * webT + PI * P.g2.ra ** 2 * tG + PI * g.Rlock ** 2 * tGe + 0.3 * PI * crankR ** 2 * tA) * Mw.rho / 1000;
  const Jw = 0.5 * massW / 1000 * (Rd ** 2 + (Rd - ts) ** 2) * 0.7;
  const massC = (PI * P.g1.rp ** 2 * tG + PI * g.Rw ** 2 * 0.6 * tGe) * Mp.rho / 1000;
  const Jc = 0.5 * massC / 1000 * g.Rw ** 2 * 0.6;
  const Tw = Mw.mu * massW / 1000 * G * req.shaftD / 2 + req.drag, Tc = Mp.mu * massC / 1000 * G * dcs / 2 + 0.2 * req.drag;
  const eta = 0.97, gr = zg / zc;                                   // wheel→countershaft speed ratio during transfer (on average)
  const Ttot = new Array(n).fill(0); Ttot[n - 1] = Tw;
  // during a transfer the lower wheel drives the countershaft through the Geneva; peak ratio vMax
  for (let i = n - 2; i >= 0; i--) Ttot[i] = Tw + pk.vMax * (Tc + Ttot[i + 1] * (zc / zg) / eta) / eta;
  rep.p(`The torque cascade is computed as for the pinion counter, but the instantaneous ratio between lower wheel and countershaft peaks at ${sub('ω', 3)}/${sub('ω', 2)} = λ/(1 − λ) = ${fmt(pk.vMax, 3)} (pin on the line of centres), so torque is multiplied by that factor at the worst instant:`);
  rep.eq(`${sub('T', 'i')} = ${sub('T', 'drag')} + ${frac(`${sub('ω', 3)}`, `${sub('ω', 2)}`)}<sub>max</sub>·${frac(`${sub('T', 'c')} + ${sub('T', 'i+1')}·${sub('z', 'c')}/${sub('z', 'g')}/η`, 'η')}`);
  const rpmU = req.rpm * req.countsPerRev / 10, om = rpmU * TAU / 60;
  const Jeq = Jc + Jw * (zc / zg) ** 2 * (n - 1);                  // reflected to the countershaft
  const accel = pk.aMax * om * om;                                  // rad/s²
  const Tin = Jeq * 1e-6 * accel * 1000;                            // kg·mm²→kg·m² ×rad/s² = N·m → N·mm
  const Ftooth = (Ttot[1] * (zc / zg) + Tin) / P.g1.rp;
  const st = toothStrength({ Ft: Ftooth, vel: om * pk.vMax * P.g1.rp / 1000, b: tG, m, z: zc, x: xc, mat: mP });
  rep.p(`Inertial torque on the countershaft at peak acceleration: ${sub('T', 'inert')} = ${sub('J', 'eq')}·${sub('α', '3,max')}, with all higher wheels reflected through (${sub('z', 'c')}/${sub('z', 'g')})². Because the pin enters radially there is no impact term.`);
  let rpmMax = 0;
  for (let r = 10; r < 1e6; r *= 1.05) { const o = r * TAU / 60; const Ti = Jeq * 1e-6 * pk.aMax * o * o * 1000; const F = (Ttot[1] * (zc / zg) + Ti) / P.g1.rp; const s2 = toothStrength({ Ft: F, vel: o * pk.vMax * P.g1.rp / 1000, b: tG, m, z: zc, x: xc, mat: mP }); if (s2.sf < 1.5) break; rpmMax = r; }
  rep.table([
    ['Wheel mass', sub('m', 'w'), massW, 'g', Mw.name], ['Countershaft compound inertia', sub('J', 'c'), Jc, 'kg·mm²', ''],
    ...Ttot.map((t, i) => [`Torque at wheel ${i + 1}`, sub('T', i + 1), t, 'N·mm', i === 0 ? 'worst-case roll-over' : '']),
    ['Units-wheel speed', sub('n', 'u'), rpmU, 'rpm', ''], ['Peak Geneva acceleration', sub('α', '3,max'), accel, 'rad/s²', `= ${fmt(pk.aMax, 3)}·ω²`],
    ['Inertial torque', sub('T', 'inert'), Tin, 'N·mm', ''], ['Pinion tooth force', sub('F', 't'), Ftooth, 'N', ''],
    ['Bending stress', 'σ', st.sigma, 'MPa', ''], ['Safety factor', sub('S', 'F'), st.sf, '', ''],
    ['Max. units-wheel speed (S ≥ 1.5)', sub('n', 'max'), rpmMax, 'rpm', `≈ ${fmt(rpmMax * 10 / req.countsPerRev, 0)} rpm at the input`],
  ]);
  rep.ok(st.sf >= 1.5, `Countershaft pinion safety factor ${fmt(st.sf, 2)} at ${req.rpm} rpm.`, `Countershaft pinion over-stressed (S = ${fmt(st.sf, 2)}).`);

  const Rspace = Math.max(Rd * 0.9, Math.min(Rd + coverClr + (req.H - fit.Hneed) / 2, Rd + 6) - 0.5);
  const drive = designInput({ type: req.inputType, countsPerRev: req.countsPerRev, rpmIn: req.rpm, mat: mW, Tout: Ttot[0], Rspace, Rdriven: Rd - 0.1, tZone: 3, dShaft: req.shaftD, dShaftIn: pickPin(clamp(req.shaftD * 0.8, 1, 4)), rep, lever: req.leverL > 0 ? req.leverL : undefined, inShaftLen: 16, top: Rd + coverClr + 1.0, obstacles: [{ c: [0, -C], r: dcs / 2 + 0.2 }], mountNote: 'Screwed to the right side plate (2 × M1.6).', holdPinCrosses: true, shaftOut: { dir: 1, wall: cl + tpl, ext: 6 } });
  let reset = null;
  if (req.reset) { const r1 = Math.min(C - g.Rw - g.cl - 0.2, Rd - ts - 0.3, P.g2.rf), r0 = Math.max(hubRadius(req.shaftD + 0.06, req.shaftD) + 0.1, 0.45 * r1); reset = designReset(rep, { r0, r1, Tdrag: Tw, n, ts }); reset.r0 = r0; reset.r1 = r1; }

  rep.sec('life', 'Bearings, fits and life', '⏱');
  reportBearing(rep, { d: req.shaftD, L: tGe + tA + wd + tG, F: massW / 1000 * G + Ftooth, n: rpmU, mat: mW, label: 'Units wheel on main shaft' });
  rep.p(`Roller pins: hardened dowels (ISO 8734) pressed into the crank plate, H7/m6. Slots should be smooth (Ra ≤ 0.8 µm) and lightly greased. The pin load reverses during each transfer, so the slot width tolerance governs backlash: slot = d<sub>pin</sub> + ${fmt(g.cl, 2)} mm.`);
  {
    // roller pin: cantilever pressed into the crank plate, loaded at mid-engagement by the slot force
    const Tcs = Ftooth * P.g1.rp, Fpin = Tcs / Math.max(0.5, g.C - g.r2), Larm = tGe / 2 + 0.1;
    const sigPin = 32 * Fpin * Larm / (PI * dPin ** 3), tauPin = 4 * Fpin / (PI * dPin ** 2);
    rep.p(`Roller-pin strength: the largest slot force acts when the pin is closest to the Geneva centre, F = T<sub>cs</sub>/(C − r<sub>2</sub>). The pin is a cantilever pressed into the crank plate and loaded at mid-engagement: σ = 32·F·L<sub>arm</sub>/(π·d³).`);
    rep.table([['Slot force on the roller pin', sub('F', 'pin'), Fpin, 'N', `T_cs = ${fmt(Tcs, 2)} N·mm`], ['Pin bending stress', 'σ', sigPin, 'MPa', `L_arm = ${fmt(Larm, 2)} mm; hardened dowel, allowable 500 MPa (reversed)`], ['Pin shear stress', 'τ', tauPin, 'MPa', '']]);
    rep.ok(sigPin <= 500, `Roller pin Ø${dPin} is strong enough (σ = ${fmt(sigPin, 0)} MPa ≤ 500 MPa).`, `Roller pin Ø${dPin} is over-stressed in bending (σ = ${fmt(sigPin, 0)} MPa). Use the next larger dowel or reduce speed.`, 'fail');
  }
  reportLife(rep, n, req.life, [['Design life', '', req.life, 'counts', ''], ['Units→tens transfers', '', req.life / 10, 'events', ''], ['Slot engagements per slot', '', req.life / 10 / ns, 'events', `${ns} slots share the load`]]);

  // ================= parts
  const parts = [], insts = [];
  const ds = req.shaftD, bore = ds + 0.06;
  const phiMid = -TAU * centre / 10, lamPin = -PI / 2 - phiMid;
  const pinXY = [g.r2 * Math.cos(lamPin), g.r2 * Math.sin(lamPin)];
  const zGe = zG0;
  const stack = (isUnits) => {
    const F = [];
    if (reset) F.push(feat('Heart cam', simplifyClosed(samplePolar(reset.profile, 1440), 0.002), 0, camW, [circ(bore / 2)]));
    F.push(feat('Locking disc', simplifyClosed(samplePolar(genevaDriverProfile(g, lamPin), 2880), 0.0015), zGe, zGe + tGe, [circ(bore / 2)]));
    F.push(feat('Roller pin', circlePts(pinXY[0], pinXY[1], dPin / 2, 32), zGe, zGe + tGe + tA, [], { pin: true }));
    F.push(feat('Crank arm', stadium([0, 0], Math.max(bore / 2 + 1.2, g.Rlock * 0.6), pinXY, dPin / 2 + armWall), zGe + tGe, zGe + tGe + tA, [circ(bore / 2), circ(dPin / 2 - 0.01, pinXY)]));
    F.push(...drumFeatures(Rd, ts, wd, zGe + tGe + tA, bore, webT));
    const z3 = zGe + tGe + tA + wd;
    if (!isUnits) F.push(feat(`Driven gear ${zg} T`, makeGear({ m, z: zg, x: xg, k: P.k, phase: -PI / 2 + PI / zg }).outline(), z3, z3 + tG, [circ(bore / 2)]));
    else { F.push(...driveFeatures(drive, z3, bore)); for (const d of drive.featuresOnDriven) {
      if (d.dflat) F.push(feat('Drive hub (D-flat bore)', circlePts(0, 0, 1.5 * ds, 64), z3, z3 + Math.max(1.5, ds), [{ pts: dFlatPts(ds / 2) }]));
    } }
    F.push(hubTube(F, bore, ds));
    return F;
  };
  // ---- full-cycle interference scan: locking disc + roller pin vs Geneva wheel
  {
    const gwL = polarLUT(genevaWheelProfile(g, PI / 2 - beta), 8192);
    const disc = samplePolar(genevaDriverProfile(g, lamPin), 1440);
    const pinRing = circlePts(pinXY[0], pinXY[1], dPin / 2, 24);
    const lawS = s0 => { const th = a0 * (1 - 2 * s0); return (beta - genevaKinematics(g, th).angle) / (2 * beta); };
    let pen = 0, at = 0;
    for (let s0 = 0; s0 < 1440; s0++) {
      const posL = s0 / 144, phi = -TAU * posL / 10;
      const pHi = carryChain(posL, 2, window, lawS, centre)[1];
      const psi = 2 * beta * pHi;
      for (const q of disc.concat(pinRing)) {
        const gq = rot(q, phi); const c = rot([gq[0], gq[1] + C], -psi);
        const d = gwL.depth(c[0], c[1]); if (d > pen) { pen = d; at = posL; }
      }
    }
    const gwPts = simplifyClosed(samplePolar(genevaWheelProfile(g, PI / 2 - beta), 2880), 0.002);
    const items = [], sp = 2.6 * Math.max(g.Rw, g.Rlock + 1) + C * 0.2;
    [[centre - window / 2 - 1.5, 'locked'], [centre - window / 2 + 0.05, 'pin enters slot'], [centre, 'mid-index'], [centre + window * 0.35, 'leaving']].forEach(([pl, lab], k) => {
      const dx = k * sp, phi = -TAU * pl / 10, pHi = carryChain(pl, 2, window, lawS, centre)[1], psi = 2 * beta * pHi;
      items.push(FP(xform(disc, phi, dx, 0), { fill: '#dfe8f3', stroke: '#1f5fa8' }));
      const pp = xform([pinXY], phi, dx, 0)[0];
      items.push(FC(pp, dPin / 2, { fill: '#9aa3ad', stroke: '#333' }), Ln([dx, 0], pp, { stroke: '#1f5fa8', dash: '2 2', w: 0.8 }));
      items.push(FP(xform(gwPts, psi, dx, -C), { fill: '#f7d7d1', stroke: '#c0392b', opacity: 0.85 }));
      items.push(FC([dx, 0], req.shaftD / 2, { stroke: '#555' }), FC([dx, -C], dcs / 2, { stroke: '#555' }));
      items.push(Tx([dx, -C - g.Rw - 0.12 * sp], lab, { size: 1.0, bold: true }), Tx([dx, -C - g.Rw - 0.22 * sp], `lower wheel at ${pl.toFixed(2)}`, { size: 0.85 }));
    });
    rep.fig(figure(items, { fontScale: 0.022, maxH: 340 }), 'Geneva stage seen from the side: locking disc and roller pin on the lower wheel (blue), Geneva wheel on the countershaft (red). Locked → the pin enters a slot tangentially → indexes the wheel 1/n rev → leaves; the locking disc then re-engages the next concave arc.');
    rep.sec('scan', 'Geneva interference scan', '🔍');
    rep.p(`The lower wheel was stepped through a full revolution (1440 steps) with the Geneva wheel following the exact law above. The locking-disc outline and the roller-pin circle were tested against the slotted wheel at every step.`);
    rep.table([['Max penetration', '', pen * 1000, 'µm', pen > 0.003 ? `at lower-wheel position ${fmt(at, 2)}` : 'none']]);
    rep.ok(pen < 0.02 * m + 0.005, `No interference over the full cycle (max ${fmt(pen * 1000, 1)} µm).`, `Interference ${fmt(pen * 1000, 1)} µm at position ${fmt(at, 2)}: increase clearance.`, 'warn');
  }
  const strip = digitStripEntities(Rd, wd, hc);
  const wtab = [['Drum Ø', fmt(2 * Rd)], ['Band width', fmt(wd)], ['Char. height', fmt(hc, 2)], [`${zg} T gear`, `m ${m}, x ${fmt(xg, 3)}`], ['Crank radius', fmt(g.r2, 3)], ['Roller pin', `Ø${dPin} h6 dowel`], ['Locking disc', `R ${fmt(g.Rlock, 3)}`]];
  parts.push(part('wheel_units', 'Units wheel', 1, mW, stack(true), { group: 'Number wheels', table: wtab, digitStrip: strip.ents, drum: { Rd, w: wd, z0: zGe + tGe + tA, hc } }));
  parts.push(part('wheel', 'Number wheel (tens and higher)', n - 1, mW, stack(false), { group: 'Number wheels', table: wtab, digitStrip: strip.ents, drum: { Rd, w: wd, z0: zGe + tGe + tA, hc } }));
  const gw = genevaWheelProfile(g, PI / 2 - beta);
  const cLen = tG + gapW + zGe + tGe - 0.05;
  const pinC = makeGear({ m, z: zc, x: xc, tipOverride: P.g1.ra, phase: PI / 2 });
  parts.push(part('cshaft_comp', `Geneva wheel (${ns} slots) + pinion ${zc} T`, n - 1, mP, [
    feat(`Pinion ${zc} T`, pinC.outline(), 0, tG, [circ((dcs + 0.05) / 2)]),
    feat('Hub', circlePts(0, 0, P.g1.rf, 64), tG, tG + gapW + zGe, [circ((dcs + 0.05) / 2)]),
    feat(`Geneva wheel ${ns} slots`, simplifyClosed(samplePolar(gw, 4096), 0.0015), tG + gapW + zGe, cLen, [circ((dcs + 0.05) / 2)]),
  ], { group: 'Transfer', table: [...gearTable(pinC, tG), ['Geneva slots', ns], ['Wheel R', fmt(g.Rw, 3)], ['Slot width', `${fmt(g.slotW, 3)} H9`], ['Centre distance', fmt(C, 3)]] }));
  const Lu = Math.max(...stack(true).map(f => f.z1), zGe + tGe + tA + wd + drive.width), Lw = Math.max(...stack(false).map(f => f.z1));
  const total = Lw * (n - 1) + Lu + gapW * (n - 1);
  const xL = -total / 2 - cl, xR = total / 2 + cl; const xs = []; let x = -total / 2;
  for (let k = n - 1; k >= 0; k--) { xs[k] = x; x += (k === 0 ? Lu : Lw) + gapW; }
  for (let k = n - 1; k >= 0; k--) insts.push(inst(k === 0 ? 'wheel_units' : 'wheel', `w${k}`, [xs[k], 0, 0], BASIS.X, { spin: `w${k}`, explode: [(k - (n - 1) / 2) * -6, 0, 0] }));
  for (let k = 0; k < n - 1; k++) insts.push(inst('cshaft_comp', `c${k}`, [xs[k + 1] + Lw - tG, 0, -C], BASIS.X, { spin: `c${k}`, explode: [(k - (n - 1) / 2) * -6 - 3, 0, -12] }));
  const Lsh = xR - xL + 2 * tpl + 2;
  parts.push(shaftPart('main_shaft', drive.type === 'direct' ? 'Main / input shaft' : 'Main shaft (stationary)', 1, ds, Lsh + (drive.type === 'direct' ? 8 : 0)));
  parts.push(shaftPart('pinion_shaft', 'Countershaft', 1, dcs, Lsh));
  insts.push(inst('main_shaft', 'main_shaft', [xL - tpl - 1, 0, 0], BASIS.X, { spin: drive.type === 'direct' ? 'input' : null, explode: [-26, 0, 0] }));
  insts.push(inst('pinion_shaft', 'pinion_shaft', [xL - tpl - 1, 0, -C], BASIS.X, { explode: [-26, 0, -12] }));
  const DF = { origin: [xs[0] + zGe + tGe + tA + wd, 0, 0], basis: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] };
  for (const pt of drive.parts) parts.push(pt); for (const it of drive.inst) insts.push({ ...it, frame: DF });
  if (reset) {
    const fingerL = Rd + coverClr + 1.0 - reset.r0 + 0.2, combLen = total, tw = Math.max(1.2, camW);
    parts.push(part('reset_comb', 'Reset comb', 1, 'BRASS', [feat('Bar', [[-combLen / 2, 0], [combLen / 2, 0], [combLen / 2, 1.5], [-combLen / 2, 1.5]], 0, tw), ...xs.map((xx, k) => feat(`Finger ${k}`, [[xx, -fingerL], [xx + camW, -fingerL], [xx + camW, 0.01], [xx, 0.01]], 0, tw))], { group: 'Reset' }));
    insts.push(inst('reset_comb', 'reset_comb', [0, reset.r1 + 0.3 + fingerL, -tw / 2], BASIS.I, { explode: [0, 14, 0] }));
  }
  let yTop = Math.max(Rd + coverClr + 1.0, drive.topE ?? 0), yBot = -Math.max(Rd + coverClr, drive.below + 0.8) - 0.4;
  let zFront = Math.max(Rd + coverClr, (drive.front ?? 0) + 0.5), zBack = -Math.max(C + Math.max(g.Rw, P.g1.ra) + cl + 1.2, (drive.back ?? 0) + 0.8);
  if (drive.holdPivot) {                      // the holding-pawl pin is fixed in the side plate: keep ≥1.5 mm of plate round it
    const [hx, hy] = drive.holdPivot.c, e = drive.holdPivot.r + 1.6;
    yTop = Math.max(yTop, hx + e); yBot = Math.min(yBot, hx - e); zFront = Math.max(zFront, hy + e); zBack = Math.min(zBack, hy - e);
  }
  const holes = [{ c: [0, 0], r: (ds + 0.02) / 2 }, { c: [0, -C], r: (dcs + 0.02) / 2 }];
  if (drive.holdPivot) holes.push({ ...drive.holdPivot, rightOnly: true });
  if (drive.shaftHole) holes.push({ ...drive.shaftHole, rightOnly: true });
  const coverHoles = drive.type === 'worm' ? [{ c: [DF.origin[0] + drive.gearData.cz, -drive.gearData.a], r: drive.parts.find(p => p.id === 'in_shaft').shaft.d / 2 + 0.1 }] : [];
  const frame = drumFrame({ xL, xR, yTop, yBot, zFront, zBack, tpl, mat: req.frameMat, holesLocal: holes, winW: total - 1, winH: Math.min(0.85 * TAU * Rd / 10, Rd), winX: 0, coverHoles });
  parts.push(...frame.parts); insts.push(...frame.insts);
  const env = { L: xR - xL + 2 * tpl, H: yTop - yBot + tpl, W: zFront - zBack + 0.8 * tpl };
  rep.sec('shafts', 'Shaft stiffness during a carry', '⎯');
  reportShafts(rep, { m, shafts: [{ label: 'Main shaft', d: ds, L: xR - xL, F: Ftooth, Fimp: st.Fimp, kTooth: st.k }, { label: 'Countershaft', d: dcs, L: xR - xL, F: Ftooth, Fimp: st.Fimp, kTooth: st.k }] });
  rep.sec('envelope', 'Envelope check', '▭');
  rep.table([['Length', 'L', env.L, 'mm', `available ${req.L}`], ['Height', 'H', env.H, 'mm', `available ${req.H}`], ['Depth', 'D', env.W, 'mm', `available ${req.W}`]]);
  rep.ok(env.L <= req.L + 1e-6, `Length fits (${fmt(env.L, 1)} ≤ ${req.L}).`, `Length ${fmt(env.L, 1)} mm exceeds ${req.L} mm.`);
  rep.ok(env.H <= req.H + 1e-6, `Height fits (${fmt(env.H, 1)} ≤ ${req.H}).`, `Height ${fmt(env.H, 1)} mm exceeds ${req.H} mm.`);
  rep.ok(env.W <= req.W + 1e-6, `Depth fits (${fmt(env.W, 1)} ≤ ${req.W}).`, `Depth ${fmt(env.W, 1)} mm exceeds ${req.W} mm.`);

  const law = s => { const th = a0 * (1 - 2 * s); const t3 = genevaKinematics(g, th).angle; return (beta - t3) / (2 * beta); };
  const kin = (count) => {
    const isR = drive.type === 'ratchet'; let u = count, sp = 0, fStroke = 0;
    if (isR) ({ u, sp, f: fStroke } = drive.strokeKin(count));
    const pos = carryChain(u, n, window, law, centre);
    const A = {}; pos.forEach((p, i) => A[`w${i}`] = -TAU * p / 10);
    for (let i = 0; i < n - 1; i++) A[`c${i}`] = 2 * beta * pos[i + 1];
    Object.assign(A, drive.kin(A.w0, sp, fStroke));
    return { angles: A, pos };
  };
  const summary = { topology: `Drum counter — Geneva transfer (${ns} slots)`, toothSF: st.sf, toothMat: mP, digits: n, capacity: 10 ** n - 1, charHeight: hc, module: m, drumD: 2 * Rd, readDist: leg.dMin / 1000, Tin: drive.Tin, rpmMax: rpmMax * 10 / req.countsPerRev, env, drive: drive.type, carrySpread: window, partsCount: parts.reduce((s, p) => s + p.qty, 0) };
  return { rep, parts, insts, kin, summary, axis: 'X', digitAngle: PI / 2 };
}

/** Convex hull of two circles (a "stadium" crank arm). */
function stadium(c1, r1, c2, r2) {
  const dx = c2[0] - c1[0], dy = c2[1] - c1[1], d = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
  const g = Math.acos(clamp((r1 - r2) / d, -1, 1)), pts = [];
  for (let i = 0; i <= 40; i++) { const t = th + g + (TAU - 2 * g) * i / 40; pts.push([c1[0] + r1 * Math.cos(t), c1[1] + r1 * Math.sin(t)]); }
  for (let i = 0; i <= 24; i++) { const t = th - g + 2 * g * i / 24; pts.push([c2[0] + r2 * Math.cos(t), c2[1] + r2 * Math.sin(t)]); }
  return pts;
}
