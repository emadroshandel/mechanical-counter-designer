// Assembly interference test: builds the real 3D solid of every part (manifold-3d), places each instance with the
// design's own kinematic model at a set of counter positions (rest, mid-stroke, carries, full roll-over) and checks
// that no two parts overlap.  Also checks every 2D outline (closed, not self-intersecting, holes inside the outline
// and not overlapping).  Catches drawing errors that a single-part check cannot see: a pawl buried in a ratchet
// tooth, a shaft with no hole in its plate, a gear phased wrongly on its arbor.
// Run with:  npm test   (or  node test/interference.mjs)
import Module from 'manifold-3d';
import { designPinionDrum } from '../src/topo_pinion.js';
import { designGenevaDrum } from '../src/topo_geneva.js';
import { designDial } from '../src/topo_dial.js';
import { wormGeometry } from '../src/view3d.js';

const MF = await Module(); MF.setup();
const { Manifold, CrossSection, Mesh } = MF;
const base = { digits: 6, L: 90, H: 32, W: 34, charHeight: 0, inputType: 'auto', countsPerRev: 1, rpm: 600, wheelMat: 'POM', pinionMat: 'POM', frameMat: 'AL6061', clearance: 0.1, plateT: 1.2, shaftD: 2, drag: 0.3, life: 1e7, reset: false, leverL: 0, pinionTeeth: 8, genevaSlots: 4, dialPinion: 10 };
const topos = { pinion: designPinionDrum, geneva: designGenevaDrum, dial: designDial };

const sArea = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const ccw = p => (sArea(p) > 0 ? p : [...p].reverse());
const ring = (c, r, n = 64) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(2 * Math.PI * i / n), c[1] + r * Math.sin(2 * Math.PI * i / n)]);
const holePts = h => ccw(h.pts ?? ring(h.c ?? [0, 0], h.r));

/** 2D checks of one part; returns a list of problems. */
function check2D(p) {
  const out = [];
  for (const f of p.features) {
    const tag = `${p.id}/${f.name}`;
    if (!(f.z1 > f.z0)) out.push(`${tag}: zero or negative thickness`);
    const A = Math.abs(sArea(f.outer)), cs = new CrossSection([ccw(f.outer)], 'Positive');
    if (Math.abs(cs.area() - A) > 1e-3 * A + 1e-4 || cs.numContour() !== 1) out.push(`${tag}: outline crosses itself`);
    let sum = 0; const hs = [];
    for (const h of f.holes ?? []) {
      const hc = new CrossSection([holePts(h)], 'Positive'), ha = hc.area(); sum += ha; hs.push(hc);
      if (Math.abs(cs.intersect(hc).area() - ha) > 1e-3 * ha + 1e-5) out.push(`${tag}: a hole is not inside the outline`);
    }
    if (hs.length > 1 && Math.abs(CrossSection.union(hs).area() - sum) > 1e-4 * sum + 1e-5) out.push(`${tag}: holes overlap`);
  }
  return out;
}
function featSolid(f) {
  let cs = new CrossSection([ccw(f.outer)], 'Positive');
  if (f.holes?.length) cs = cs.subtract(new CrossSection(f.holes.map(holePts), 'Positive'));
  const h = Math.max(0.01, f.z1 - f.z0), tw = f.twist ? f.twist * h * 180 / Math.PI : 0;
  if (tw) cs = cs.rotate(-tw / 2);
  return cs.extrude(h, tw ? 12 : 0, tw).translate([0, 0, f.z0]);
}
function partSolid(p) {
  if (p.kind === 'worm' && p.worm) {
    const g = wormGeometry(p.worm), mesh = new Mesh({ numProp: 3, vertProperties: new Float32Array(g.attributes.position.array), triVerts: new Uint32Array(g.index.array) });
    mesh.merge(); const m = new Manifold(mesh);
    return p.worm.rb > 0 ? m.subtract(Manifold.cylinder(p.worm.L + 2, p.worm.rb, p.worm.rb, 48).translate([0, 0, -1])) : m;
  }
  // a compression spring is shown at its installed length L1, not its free length
  if (p.kind === 'spring' && p.spring) return Manifold.union(p.features.map(f => featSolid({ ...f, z1: p.spring.L1 })));
  return Manifold.union(p.features.map(featSolid));
}
// 4×4 transforms, row-major; the same chain as the 3D viewer: frame · orbit · slide · place · spin · squash
const mul = (a, b) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[4 * i + j] += a[4 * i + k] * b[4 * k + j]; return r; };
const basisM = (B, p) => [B[0][0], B[1][0], B[2][0], p[0], B[0][1], B[1][1], B[2][1], p[1], B[0][2], B[1][2], B[2][2], p[2], 0, 0, 0, 1];
const rotZ = a => [Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const trans = d => [1, 0, 0, d[0], 0, 1, 0, d[1], 0, 0, 1, d[2], 0, 0, 0, 1];
const scaleZ = s => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];
function pose(it, angles) {
  let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  if (it.frame) M = mul(M, basisM(it.frame.basis, it.frame.origin));
  if (it.orbit) M = mul(M, rotZ(angles[it.orbit.key] ?? 0));
  if (it.slide) { const s = angles[it.slide.key] ?? 0, d = it.slide.dir; M = mul(M, trans([d[0] * s, d[1] * s, d[2] * s])); }
  M = mul(M, basisM(it.basis, it.pos));
  M = mul(M, rotZ((it.spin ? angles[it.spin] ?? 0 : 0) + (it.rot0 ?? 0)));
  if (it.squash) M = mul(M, scaleZ(angles[it.squash.key] ?? 1));
  return [M[0], M[4], M[8], M[12], M[1], M[5], M[9], M[13], M[2], M[6], M[10], M[14], M[3], M[7], M[11], M[15]];   // column-major for manifold
}
/** Largest overlap volume (mm³) of every pair of instances over the given counts. */
function interference(d, counts, thr) {
  const byId = Object.fromEntries(d.parts.map(p => [p.id, p])), solids = {}, res = new Map();
  for (const c of counts) {
    const { angles } = d.kin(c);
    const W = d.insts.filter(it => byId[it.part]).map(it => { const m = (solids[it.part] ??= partSolid(byId[it.part])).transform(pose(it, angles)); return { it, m, bb: m.boundingBox() }; });
    for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
      const a = W[i], b = W[j]; let sep = false;
      for (let k = 0; k < 3; k++) if (a.bb.min[k] > b.bb.max[k] || b.bb.min[k] > a.bb.max[k]) sep = true;
      if (sep) continue;
      const x = a.m.intersect(b.m), v = x.volume(); x.delete();
      if (v > thr) { const key = `${a.it.key} × ${b.it.key}`, o = res.get(key); if (!o || v > o.v) res.set(key, { v, c }); }
    }
    W.forEach(w => w.m.delete());
  }
  Object.values(solids).forEach(s => s.delete());
  return res;
}
// Overlaps that are intended: a pointer is a friction fit on its arbor; the D-flat bore of a directly driven units
// wheel sits on a shaft that is drawn round (the flat is a note on the shaft drawing).
const intended = (key, d) => /^a\d+ × ptr\d+$/.test(key) || (d.summary.drive === 'direct' && /^w0 × main_shaft$/.test(key));

const counts = [0, 0.15, 0.3, 0.45, 0.6, 0.8, 0.95, 9.3, 9.6, 99.5, 999.5];
const cases = [];
for (const topo of Object.keys(topos)) {
  cases.push([topo, 'auto', {}], [topo, 'worm', { countsPerRev: 0.5 }], [topo, 'spur', { countsPerRev: 5 }], [topo, 'direct', { countsPerRev: 10 }], [topo, 'ratchet', {}], [topo, 'ratchet', { countsPerRev: 2 }]);
  if (topo !== 'dial') cases.push([topo, 'ratchet', { reset: true }], [topo, 'auto', { reset: true, digits: 4 }]);
}
cases.push(['pinion', 'auto', { pinionTeeth: 6 }], ['geneva', 'auto', { genevaSlots: 5 }], ['dial', 'spur', { countsPerRev: 4, dialPinion: 8 }], ['dial', 'ratchet', { wheelMat: 'PLA', pinionMat: 'PLA', clearance: 0.25, plateT: 2.4 }], ['pinion', 'ratchet', { wheelMat: 'PLA', pinionMat: 'PLA', clearance: 0.25, plateT: 2.4, H: 40, W: 40 }]);

let errors = 0, pairs = 0;
for (const [topo, inputType, extra] of cases) {
  const tag = `${topo} / ${inputType} / ${JSON.stringify(extra)}`;
  const d = topos[topo]({ ...base, inputType, ...extra });
  const bad = d.parts.flatMap(check2D);
  for (const [key, o] of interference(d, counts, 0.02)) { pairs++; if (!intended(key, d)) bad.push(`${key} overlap by ${o.v.toFixed(3)} mm³ at count ${o.c}`); }
  for (const s of bad) { errors++; console.error('FAIL', tag, '::', s); }
}
console.log(`${cases.length} assemblies × ${counts.length} positions, ${errors} failures`);
process.exit(errors ? 1 : 0);
