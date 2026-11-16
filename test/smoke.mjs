// Smoke / regression test: designs a matrix of counters with every topology, drive and option,
// and checks that the calculations, kinematics, drawings, DXF and print-ready STL solids are all valid.
// Run with:  npm test
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { designPinionDrum } from '../src/topo_pinion.js';
import { designGenevaDrum } from '../src/topo_geneva.js';
import { designDial } from '../src/topo_dial.js';
import { partSheet } from '../src/drawing.js';
import { toDXF } from '../src/dxf.js';
import { durabilityReport, MFG, compensatePart, isMadePart } from '../src/manufacture.js';
import { partSTL, setManifoldWasm } from '../src/view3d.js';

const wasm = fileURLToPath(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url));
setManifoldWasm(fs.readFileSync(wasm));

const base = { digits: 6, L: 90, H: 32, W: 34, charHeight: 0, inputType: 'auto', countsPerRev: 1, rpm: 600, wheelMat: 'POM', pinionMat: 'POM', frameMat: 'AL6061', clearance: 0.1, plateT: 1.2, shaftD: 2, drag: 0.3, life: 1e7, reset: false, leverL: 0, pinionTeeth: 8, genevaSlots: 4, dialPinion: 10 };
const topos = [['transfer-pinion drum', designPinionDrum], ['Geneva drum', designGenevaDrum], ['dial register', designDial]];
let n = 0, errors = 0;
const fail = (msg) => { errors++; console.error('FAIL', msg); };

for (const [name, fn] of topos)
  for (const inputType of ['auto', 'direct', 'spur', 'worm', 'ratchet'])
    for (const extra of [{}, { reset: true }, { digits: 9, L: 200 }, { L: 50, H: 20, W: 20 }, { wheelMat: 'PLA', pinionMat: 'PLA', clearance: 0.25, plateT: 2.4 }]) {
      const req = { ...base, inputType, countsPerRev: inputType === 'direct' ? 10 : 1, ...extra };
      const tag = `${name} / ${inputType} / ${JSON.stringify(extra)}`;
      n++;
      let d;
      try { d = fn(req); durabilityReport(d.rep, d); } catch (e) { fail(`${tag}: ${e.stack}`); continue; }
      for (const k of ['charHeight', 'module', 'Tin']) if (!(d.summary[k] > 0)) fail(`${tag}: summary.${k} = ${d.summary[k]}`);
      for (const c of [0, 7.3, 99.5, 12345.6]) for (const [k, v] of Object.entries(d.kin(c).angles)) if (!Number.isFinite(v)) fail(`${tag}: kin ${k} at ${c}`);
      for (const p of d.parts) {
        for (const f of p.features) if (!f.outer.length || f.outer.some(q => !Number.isFinite(q[0]) || !Number.isFinite(q[1]))) fail(`${tag}: geometry ${p.id}/${f.name}`);
        const dxf = toDXF(partSheet(p, { project: 'test', date: '2026-01-01' }).ents);
        if (!dxf.includes('EOF')) fail(`${tag}: DXF ${p.id}`);
      }
    }

// print-ready solids: every made part of the default counters must become one closed manifold solid, for every process
let solids = 0;
for (const [name, fn] of topos) for (const inputType of ['auto', 'ratchet']) {
  const d = fn({ ...base, inputType, reset: true });
  for (const p of d.parts.filter(isMadePart)) for (const key of ['mould', 'fdm', 'sla', 'sls']) {
    const c = key === 'mould' ? null : compensatePart(p, MFG[key], base.clearance);
    const r = await partSTL(p, 1, p.id, c); solids++;
    if (!r.manifold || !(r.vol > 0) || r.bodies !== 1) fail(`${name}/${inputType}: STL ${p.id} (${key}) manifold=${r.manifold} vol=${r.vol} bodies=${r.bodies}`);
  }
}

console.log(`${n} designs, ${solids} print solids, ${errors} failures`);
process.exit(errors ? 1 : 0);
