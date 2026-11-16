// Shared pieces for the two drum (odometer-style) topologies:
// frame, cover, drum shell features, reset comb, carry-chain kinematics.
import { PI, TAU, rad, fmt, circlePts, samplePolar, simplifyClosed } from './geom.js';
import { heartCamProfile, heartCamMinArm, roundedRect, rectPts } from './mechanisms.js';
import { feat, part, inst, circ, BASIS, shaftPart, digitStripEntities, reportBearing } from './common.js';
import { MATERIALS } from './materials.js';
import { v, sub, frac } from './report.js';

/** Drum shell + web features (local z from z0). */
export function drumFeatures(Rd, ts, w, z0, bore, webT) {
  const shell = feat('Drum (digit band)', circlePts(0, 0, Rd, 160), z0, z0 + w, [{ pts: circlePts(0, 0, Rd - ts, 160) }], { drum: { Rd, w } });
  const zw = z0 + (w - webT) / 2;
  const web = feat('Web', circlePts(0, 0, Rd - ts + 0.05, 160), zw, zw + webT, [circ(bore / 2)]);
  return [shell, web];
}

/** Hub tube through the whole wheel: ties gear, ring, cam and web together into one solid (mouldable from both ends). */
/** Outer radius of the hub tube (the heart-cam notch must stay outside it). */
export const hubRadius = (bore, ds) => bore / 2 + Math.max(0.8, 0.45 * ds);
export function hubTube(F, bore, ds) {
  const z0 = Math.min(...F.map(f => f.z0)), z1 = Math.max(...F.map(f => f.z1));
  return feat('Hub tube', circlePts(0, 0, bore / 2 + Math.max(0.8, 0.45 * ds), 64), z0, z1, [circ(bore / 2)]);
}

/**
 * Carry chain: given the (continuous) position of the units member in digits,
 * return every wheel position.  window = transition width in digits of the lower
 * wheel, law(s) = normalised motion law 0..1.
 */
export function carryChain(pos0, n, window, law, centre = 9.5) {
  const pos = [pos0];
  for (let i = 1; i < n; i++) {
    const p = pos[i - 1];
    const c = (p + (10 - centre)) / 10;      // carries centred on integer c
    const k = Math.round(c), d = (c - k) * 10;
    let s;
    if (d <= -window / 2) s = 0; else if (d >= window / 2) s = 1; else s = law((d + window / 2) / window);
    pos.push(k - 1 + s);
  }
  return pos;
}

/** Heart-cam reset: report + profile. */
export function designReset(rep, { r0, r1, Tdrag, n, ts }) {
  rep.sec('reset', 'Zero-reset (heart cams)', '↺');
  rep.ok(r1 - r0 >= 0.8, `Heart cam fits: it rises ${fmt(r1 - r0, 2)} mm from the notch (R ${fmt(r0, 2)}, just outside the hub) to the tip (R ${fmt(r1, 2)}).`, `There is no room for a working heart cam on this wheel: only R ${fmt(r1, 2)} mm is free beside the transfer parts, and the hub already needs R ${fmt(r0, 2)} mm, so the cam would rise ${fmt(r1 - r0, 2)} mm (at least 0.8 mm is needed). Zero-reset is not available with this geometry; switch it off, use a thinner main shaft, or choose a layout that leaves more room next to the wheel.`);
  const { arm, k, pressureAngleMax } = heartCamMinArm(r0, r1);
  const Freset = Tdrag / arm;
  rep.p(`Each wheel carries a <b>heart-shaped cam</b>: two Archimedean spirals ${v('r')}(θ) = ${sub('r', 0)} + (${sub('r', 1)} − ${sub('r', 0)})·|θ|/π meeting in a notch (θ = 0, digit "0") and a point (θ = π). When the reset comb is pushed onto the cams, the contact force on a spiral flank always has a moment arm about the axis, so every wheel turns until the comb finger rests across the two lobes beside the notch. That position is stable and is the zero position, whatever the wheel showed before. The only unstable point is the tip, so the tip is slightly rounded and any small disturbance tips the cam off.`);
  rep.eq(`tan φ = ${frac(`dr/dθ`, v('r'))} = ${frac(sub('k', 's'), v('r'))}, &nbsp; ${sub('k', 's')} = ${frac(`${sub('r', 1)} − ${sub('r', 0)}`, 'π')}, &nbsp; lever arm ${v('e')} = ${v('r')}·sin φ, &nbsp; ${sub('F', 'reset')} = ${frac(sub('T', 'drag'), sub('e', 'min'))}`);
  rep.table([
    ['Notch radius', sub('r', 0), r0, 'mm', ''], ['Tip radius', sub('r', 1), r1, 'mm', ''],
    ['Spiral constant', sub('k', 's'), k, 'mm/rad', ''],
    ['Max pressure angle', 'φ<sub>max</sub>', pressureAngleMax * 180 / PI, '°', 'at the notch'],
    ['Minimum lever arm', sub('e', 'min'), arm, 'mm', ''],
    ['Reset force per wheel', sub('F', 'reset'), Freset, 'N', 'drag torque / e_min'],
    ['Total reset force', sub('F', 'tot'), Freset * n * 1.5, 'N', `${n} wheels × 1.5 friction margin`],
  ]);
  rep.note(`Before resetting, the transfer elements must be lifted out of mesh (otherwise the locking ring prevents the higher wheels from turning). In this design the pinion/countershaft is carried in two eccentric bushes in the side plates; the reset knob first turns the eccentric (≈0.6 mm lift) and then drives the comb onto the cams.`);
  return { profile: heartCamProfile(r0, r1), Freset };
}

/** Frame for drum counters (global coords: axis along X, up = +Y, viewer at +Z). */
export function drumFrame(o) {
  // o: { L, xL, xR, yTop, yBot, zFront, zBack, tpl, mat, holesLocal:[ {c:[y,z], r} ], winW, winH, winX, coverZ, n }
  const parts = [], insts = [];
  const H = o.yTop - o.yBot, D = o.zFront - o.zBack;
  const yc = (o.yTop + o.yBot) / 2, zc = (o.zFront + o.zBack) / 2;
  // side plate in its local frame: local x → global Y, local y → global Z
  const sideOuter = roundedRect(yc, zc, H, D, 1.2);
  const sideHoles = o.holesLocal.map(h => circ(h.r, h.c));
  const mountHoles = [[o.yBot + 2.2, o.zBack + 2.2], [o.yBot + 2.2, o.zFront - 2.2]].map(c => circ(0.8, c));
  parts.push(part('side_plate_L', 'Side plate, left', 1, o.mat, [feat('Plate', sideOuter, 0, o.tpl, [...o.holesLocal.filter(h => !h.rightOnly).map(h => circ(h.r, h.c)), ...mountHoles])], { group: 'Frame', notes: ['Bearing holes reamed H8, shafts h8.'] }));
  parts.push(part('side_plate_R', 'Side plate, right', 1, o.mat, [feat('Plate', sideOuter, 0, o.tpl, [...o.holesLocal.map(h => circ(h.r, h.c)), ...mountHoles])], { group: 'Frame', notes: ['Bearing holes reamed H8, shafts h8.', ...o.holesLocal.filter(h => h.note).map(h => h.note)] }));
  insts.push(inst('side_plate_L', 'side_plate_L', [o.xL - o.tpl, 0, 0], BASIS.X, { explode: [-14, 0, 0] }));
  insts.push(inst('side_plate_R', 'side_plate_R', [o.xR, 0, 0], BASIS.X, { explode: [14, 0, 0] }));
  // base plate (XZ plane): local x → global X, local y → global −Z ... use basis local z → +Y
  const baseB = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
  const Lb = o.xR - o.xL + 2 * o.tpl;
  const baseOuter = roundedRect((o.xL + o.xR) / 2, -zc, Lb, D, 1.2);
  parts.push(part('base_plate', 'Base plate', 1, o.mat, [feat('Plate', baseOuter, 0, o.tpl, [circ(1.1, [o.xL + 4, -zc]), circ(1.1, [o.xR - 4, -zc])])], { group: 'Frame', notes: ['Side plates fixed with M1.6 screws into tapped holes.'] }));
  insts.push(inst('base_plate', 'base_plate', [0, o.yBot - o.tpl, 0], baseB, { explode: [0, -10, 0] }));
  // front cover with reading window (XY plane, local z → +Z)
  const coverOuter = roundedRect((o.xL + o.xR) / 2, yc, Lb, H, 1.2);
  const win = roundedRect(o.winX, 0, o.winW, o.winH, Math.min(0.8, o.winH / 4));
  parts.push(part('cover', 'Front cover with window', 1, o.coverMat ?? o.mat, [feat('Cover', coverOuter, 0, o.tpl * 0.8, [{ pts: win }, ...(o.coverHoles ?? []).map(h => circ(h.r, h.c))])], { group: 'Frame', table: [['Window', `${fmt(o.winW)} × ${fmt(o.winH)} mm`]], notes: ['Glaze the window with 0.5 mm clear PC film or use clear acrylic for the whole cover.'] }));
  insts.push(inst('cover', 'cover', [0, 0, o.zFront], BASIS.I, { explode: [0, 0, 18], transparent: o.coverTransparent }));
  return { parts, insts };
}
export { reportBearing, digitStripEntities };
