// ============================================================================
// manufacture.js — manufacturing plan: process data, tolerance compensation of
// the part geometry, manufacturability checks and per-process print notes.
//   Geometry stays 2D-outline + extrusion; compensation offsets each outline.
// ============================================================================
import { MATERIALS } from './materials.js';
import { area, fmt } from './geom.js';

/**
 * Process data. All lengths in mm.
 *   cl       radial running clearance this process needs between moving parts
 *   holeComp radius added to every hole (holes print/mould undersize)
 *   outComp  offset inwards on every outer contour (outer walls print oversize)
 *   tol      typical achievable tolerance on small features (±)
 *   minWall, minHole (Ø), minModule  — smallest reliable features
 */
export const MFG = {
  mould: {
    key: 'mould', label: 'Injection moulding', mats: ['POM', 'PA66', 'PA66GF', 'ABS', 'PC'], def: 'POM',
    cl: 0.10, holeComp: 0, outComp: 0, tol: 0.04, minWall: 0.6, minHole: 0.5, minModule: 0.2, layer: 0,
    shrink: { POM: 2.0, PA66: 1.5, PA66GF: 0.5, ABS: 0.5, PC: 0.6 },
    std: 'ISO 20457 (DIN 16742) tolerance group TG4–TG5 for precision parts; gears to ISO 1328 Q9–Q10 / AGMA 2000 Q8',
    settings: [
      'Files: "nominal" = finished part size; "cavity_scaled" = part enlarged by the material shrinkage. That is the starting cavity size for the toolmaker.',
      'Add 0.5–1° draft on walls parallel to the opening direction, except on gear flanks and bores (moulded with a slide or straight-pulled from a polished core).',
      'Keep walls uniform (within ±25 %) to avoid sink marks and warping. Core out thick hubs.',
      'Gate on a hub face, never on gear teeth or the digit band. Put ejector pins on hub faces and spokes.',
      'Gear teeth: cut the cavity slightly oversize, then correct it after the first trial shots (T1) with a gear-inspection report, a two-flank roll test.',
      'Dry hygroscopic materials (PA66, PC) before moulding. Anneal POM gears for dimensional stability if required.',
    ],
  },
  fdm: {
    key: 'fdm', label: 'FDM 3D printing', mats: ['PLA', 'PETG', 'ABS', 'ASA', 'PACF'], def: 'PLA',
    cl: 0.25, holeComp: 0.10, outComp: 0.05, tol: 0.15, minWall: 0.8, minHole: 1.5, minModule: 0.6, layer: 0.12,
    std: 'Typical ±0.15 mm on a calibrated printer (0.4 mm nozzle); check with an ISO/ASTM 52902 test artefact',
    settings: [
      'Nozzle 0.4 mm (0.25 mm for gears with module below 0.8). Layer height 0.08–0.12 mm. Line width = nozzle Ø.',
      'Print every part flat, as exported (z = gear axis): the tooth profiles then lie in the XY plane, where FDM is most accurate.',
      'Walls: 3 perimeters minimum; infill 40–60 % gyroid for wheels, 100 % for pawls, levers and gears below 1 mm module.',
      'Turn on "Arachne" / variable line width for thin teeth. Turn off "ironing" on gear faces. Use a brim only on the tall frame plates.',
      'Elephant-foot compensation 0.1–0.15 mm on the first layer. Otherwise the bottom of each gear binds.',
      'Overlapping bodies inside one STL (hub + gear) are merged by the slicer ("union overlapping volumes").',
      'After printing: run a drill of the bore size through each shaft hole by hand. Check that the gears turn freely in pairs before assembly.',
    ],
  },
  sla: {
    key: 'sla', label: 'SLA / MSLA resin printing', mats: ['RES_STD', 'RESIN', 'RES_ENG'], def: 'RESIN',
    cl: 0.12, holeComp: 0.05, outComp: 0.02, tol: 0.05, minWall: 0.4, minHole: 0.5, minModule: 0.25, layer: 0.05,
    std: 'Typical ±0.05 mm (+0.1 % of size) on a calibrated printer at 0.05 mm layers',
    settings: [
      'Layer height 0.025–0.05 mm. Use the exposure the resin maker recommends, then tune with a resin exposure test (e.g. "Cones of Calibration").',
      'Small gears: print flat on the plate (z = axis) for the most accurate tooth profiles. Tilt plates and the cover 30–45° to reduce suction and warping.',
      'Keep supports off gear teeth, bores and the digit band. Support only the back faces and hubs.',
      'Wash in IPA (2 × 3 min), dry fully, then post-cure (≈ 60 °C, 15–30 min for tough resins). Uncured resin swells bores and weakens teeth.',
      'Standard resin is brittle. Use tough or engineering resin for pawls, the lever and any part with a snap or a pressed pin.',
    ],
  },
  sls: {
    key: 'sls', label: 'SLS / MJF powder printing', mats: ['PA12', 'PA11', 'PA12GF'], def: 'PA12',
    cl: 0.30, holeComp: 0.10, outComp: 0.05, tol: 0.25, minWall: 0.8, minHole: 1.0, minModule: 0.5, layer: 0.10,
    std: 'Typical ±0.3 % (minimum ±0.25 mm) per VDI 3405; shrinkage is compensated by the machine operator',
    settings: [
      'No supports needed. Parts can be nested in any orientation, but print gears flat (z = axis) for round bores.',
      'Order with "standard" finish plus bead blasting. Tumble polishing rounds tooth tips and is acceptable for module ≥ 0.6.',
      'Specify a 0.3 mm gap between moving parts that are printed separately (already applied to these files).',
      'Remove all powder from bores and between gear teeth. A dye bath (black) hides wear and improves digit contrast.',
      'PA12 absorbs ≈ 0.5 % moisture: allow for slight growth in humid service.',
    ],
  },
};
export const MFG_KEYS = Object.keys(MFG);

/** Offset a closed polygon by d (positive grows the enclosed region). Miter joins with a limit. */
export function offsetPoly(pts, d) {
  if (!d) return pts;
  const n = pts.length, s = Math.sign(area(pts)) || 1, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], p = pts[i], b = pts[(i + 1) % n];
    let e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    e1 = [e1[0] / l1, e1[1] / l1]; e2 = [e2[0] / l2, e2[1] / l2];
    // outward normals (for CCW polygons the outside is to the right of travel)
    const n1 = [e1[1] * s, -e1[0] * s], n2 = [e2[1] * s, -e2[0] * s];
    let m = [n1[0] + n2[0], n1[1] + n2[1]]; const lm = Math.hypot(...m);
    if (lm < 1e-9) { out.push([p[0] + n1[0] * d, p[1] + n1[1] * d]); continue; }
    m = [m[0] / lm, m[1] / lm];
    const c = Math.max(0.5, m[0] * n1[0] + m[1] * n1[1]);     // miter limit 2×
    out.push([p[0] + m[0] * d / c, p[1] + m[1] * d / c]);
  }
  return out;
}

/** Parts that are made (not bought): excludes shafts, spring wire and other standard items. */
export const isMadePart = p => !p.std && p.kind !== 'shaft' && p.kind !== 'spring' && p.kind !== 'tspring';

/**
 * Compensated copy of a part for a process. Returns { part, extra } where extra is the
 * additional radial running clearance added on top of the design clearance.
 */
export function compensatePart(part, proc, designCl) {
  const extra = Math.max(0, proc.cl - designCl);
  const dOut = -(proc.outComp + extra / 2), dHole = proc.holeComp + extra;
  const features = part.features.filter(f => !f.pin).map(f => ({
    ...f,
    outer: offsetPoly(f.outer, dOut),
    holes: (f.holes ?? []).map(h => (h.pts ? { pts: offsetPoly(h.pts, dHole) } : { ...h, r: h.r + dHole })),
  }));
  return { part: { ...part, features }, extra, dOut, dHole };
}

/** Geometric statistics of the made parts, used by the checks. */
export function partStats(parts) {
  const st = { minHole: Infinity, minHolePart: '', minThk: Infinity, minThkPart: '', pins: [] };
  for (const p of parts.filter(isMadePart)) {
    for (const f of p.features) {
      if (f.pin) { st.pins.push({ part: p.name, d: 2 * Math.sqrt(Math.abs(area(f.outer)) / Math.PI), L: f.z1 - f.z0 }); continue; }
      const t = f.z1 - f.z0;
      if (t < st.minThk) { st.minThk = t; st.minThkPart = p.name; }
      for (const h of f.holes ?? []) {
        const d = h.pts ? 2 * Math.sqrt(Math.abs(area(h.pts)) / Math.PI) : 2 * h.r;
        if (d < st.minHole) { st.minHole = d; st.minHolePart = p.name; }
      }
    }
  }
  return st;
}

/** Write the "Manufacturing plan" report section for the selected processes. */
export function mfgReport(rep, design, req, plan) {
  if (!plan.length) return;
  const st = partStats(design.parts), m = design.summary.module;
  const calcMat = MATERIALS[req.wheelMat] ?? MATERIALS.POM;
  rep.sec('mfg', 'Manufacturing plan and print files');
  rep.p(`Each ticked process gets its own set of 3D files (STL, one per part, in millimetres, lying flat with the gear axis along z). The files are not just the nominal model. Every process makes holes slightly small and outer walls slightly large, and each needs a different running gap between moving parts. So the outlines are offset before export:`);
  rep.eq(`hole radius + (${'<var>c</var><sub>hole</sub>'} + Δc), &nbsp;&nbsp; outer contour − (${'<var>c</var><sub>out</sub>'} + Δc/2), &nbsp;&nbsp; Δc = max(0, ${'<var>c</var><sub>process</sub>'} − ${'<var>c</var><sub>design</sub>'})`);
  rep.p(`<var>c</var><sub>design</sub> = ${fmt(req.clearance, 2)} mm is the running clearance the design was calculated with ("Running clearance" input). Shrinking every outer contour also thins each gear tooth, which adds the extra backlash the process needs. Holes for pressed steel pins get the same allowance. Fix those pins with a drop of retaining compound, or ream them to the pin size for a press fit. Shafts, pins and springs are bought-in parts and are not in the print files. They are listed in the README of each set.`);
  const rows = plan.map(({ proc, mat }) => {
    const extra = Math.max(0, proc.cl - req.clearance);
    return [proc.label, MATERIALS[mat]?.name ?? mat, `±${fmt(proc.tol, 2)}`, fmt(proc.cl, 2), `+${fmt(proc.holeComp + extra, 3)} / −${fmt(proc.outComp + extra / 2, 3)}`, `${fmt(proc.minModule, 2)} / Ø${fmt(proc.minHole, 1)} / ${fmt(proc.minWall, 1)}`];
  });
  const metal = design.parts.filter(p => isMadePart(p) && MATERIALS[p.mat] && MATERIALS[p.mat].E > 20000);
  if (metal.length) rep.note(`The design specifies ${metal.map(p => p.name.toLowerCase()).join(', ')} in metal. In a plastic-only print set they are made in the chosen plastic. That is fine for prototypes and light duty. For production, make them in the metal shown on their drawings, or use a fibre-filled grade.`);
  rep.p(`Every exported part is one closed, watertight solid. The features of each part are merged with exact 2D/3D booleans (the manifold-3d library), so the files open in any slicer or CAD import without repair.`);
  rep.table(rows, ['Process', 'Material', 'Typical tolerance [mm]', 'Running gap [mm]', 'Applied: hole r / outline [mm]', 'Min module / hole / wall [mm]']);
  for (const { proc, mat } of plan) {
    const M = MATERIALS[mat] ?? calcMat, r = M.sb / calcMat.sb, tag = `${proc.label} (${M.name.split(' (')[0]})`;
    if (m < proc.minModule * 0.8) rep.check('fail', `${tag}: the gear module ${fmt(m, 2)} mm is far below the ≈${proc.minModule} mm this process can form reliably. Teeth will come out rounded and may skip. Choose a finer process, or allow a larger envelope so the module can grow.`);
    else rep.ok(m >= proc.minModule, `${tag}: module ${fmt(m, 2)} mm can be produced (process limit ≈${proc.minModule} mm).`, `${tag}: module ${fmt(m, 2)} mm is close to the process limit of ≈${proc.minModule} mm. Print a test pair of gears first${proc.key === 'fdm' ? ' and use a 0.25 mm nozzle' : ''}.`, 'warn');
    rep.ok(st.minHole >= proc.minHole - 1e-6, `${tag}: the smallest hole (Ø${fmt(st.minHole, 2)} in ${st.minHolePart}) is within the process limit.`, `${tag}: the smallest hole, Ø${fmt(st.minHole, 2)} in ${st.minHolePart}, is below the ≈Ø${proc.minHole} limit. Print it undersize and drill it to size afterwards.`, 'warn');
    rep.ok(st.minThk >= proc.minWall - 1e-6, `${tag}: the thinnest feature (${fmt(st.minThk, 2)} mm, ${st.minThkPart}) is printable.`, `${tag}: ${st.minThkPart} has a ${fmt(st.minThk, 2)} mm feature, thinner than the ≈${proc.minWall} mm minimum wall.`, 'warn');
    if (proc.layer) rep.note(`${tag}: at ${proc.layer} mm layers, feature heights are rounded to whole layers (up to ±${fmt(proc.layer / 2, 3)} mm in z). Gear face widths are not critical, but check the stack height of each wheel against the side-plate spacing.`);
    const sf0 = design.summary.toothSF, base = MATERIALS[design.summary.toothMat] ?? calcMat, sf = sf0 * M.sb / base.sb;
    if (isFinite(sf0)) {
      const msg = `${tag}: the most loaded teeth (transfer gearing) have a safety factor of ${fmt(sf0, 2)} in ${base.name.split(' (')[0]} (allowable ${base.sb} MPa). In this material (allowable ${M.sb} MPa) it becomes ≈${fmt(sf, 2)}`;
      if (sf >= 1.5) rep.check('ok', `${msg}, which is adequate.`);
      else rep.check(sf >= 1.0 ? 'warn' : 'fail', `${msg}, below the 1.5 target. Choose a stronger grade, lower the max input speed (the carry impact dominates), or set "Pinions / transfer parts" to this material to re-size the design for it.`);
    }
    if (proc.key === 'mould') rep.note(`${tag}: linear mould shrinkage ≈ ${proc.shrink[mat] ?? 1.0} %. The "cavity_scaled" files are enlarged by this factor. Tolerances per ${proc.std}.`);
  }
}

/** Plain-text README for one process set. */
export function mfgReadme(design, req, proc, mat, items, bought) {
  const M = MATERIALS[mat], extra = Math.max(0, proc.cl - req.clearance);
  const L = [];
  L.push(`${req.project} — ${proc.label} — ${M.name}`, '='.repeat(60), '');
  L.push(`Counter: ${design.summary.topology}, ${design.summary.digits} digits, module ${fmt(design.summary.module, 2)} mm`);
  L.push(`Generated by Mechanical Counter Designer on ${design.meta.date}. Units: millimetres.`, '');
  L.push('TOLERANCE COMPENSATION APPLIED TO THESE FILES');
  if (proc.key === 'mould') L.push('  none — "nominal" is the finished part; "cavity_scaled" is enlarged by the shrinkage below.', `  shrinkage ${proc.shrink[mat] ?? 1.0} % (linear)`);
  else {
    L.push(`  design running clearance ............ ${fmt(req.clearance, 2)} mm`);
    L.push(`  process running clearance ........... ${fmt(proc.cl, 2)} mm  (extra ${fmt(extra, 3)} mm)`);
    L.push(`  every hole radius enlarged by ....... ${fmt(proc.holeComp + extra, 3)} mm`);
    L.push(`  every outer contour moved in by ..... ${fmt(proc.outComp + extra / 2, 3)} mm  (thins gear teeth = backlash)`);
  }
  L.push(`  reference tolerance: ${proc.std}`, '');
  L.push('PARTS TO MAKE (file, quantity, volume, mass each)');
  let tm = 0;
  for (const it of items) { L.push(`  ${it.file.padEnd(40)} x${String(it.qty).padEnd(3)} ${fmt(it.vol / 1000, 3).padStart(8)} cm³ ${fmt(it.mass, 2).padStart(8)} g`); tm += it.mass * it.qty; }
  L.push(`  total material ≈ ${fmt(tm, 1)} g (solid; less with infill)`, '');
  L.push('PROCESS SETTINGS AND NOTES');
  for (const s of proc.settings) L.push('  - ' + s);
  const metal = design.parts.filter(p => isMadePart(p) && MATERIALS[p.mat] && MATERIALS[p.mat].E > 20000);
  if (metal.length) {
    L.push('', 'PARTS THE DESIGN SPECIFIES IN METAL (made here in ' + M.name.split(' (')[0] + ' instead)');
    for (const p of metal) L.push(`  - ${p.name}: designed in ${MATERIALS[p.mat].name}. Fine for prototypes and light duty. For production, make it in the metal (CNC / stamping, see the DXF drawings) or ${p.id.includes('pawl') ? 'use a tough / fibre-filled grade and double the thickness' : 'check stiffness'}.`);
  }
  L.push('', 'BOUGHT-IN PARTS (not printed)');
  for (const b of bought) L.push(`  - ${b}`);
  L.push('', 'DIGITS', '  Number bands / dial faces: print the digit strip from the drawing pack (DXF layer ARTWORK) on label film, or pad print / laser mark them.');
  return L.join('\n');
}

/**
 * Durability audit of the made parts' geometry: wall left between every hole and the part edge
 * (or the next hole), very thin features and small pins. Holes that another feature of the same
 * part fills (e.g. a pinion moulded on its own arbor) are not counted.
 */
export function durabilityReport(rep, design) {
  const out = [], issues = [];
  const inPoly = (p, poly) => polyDistLocal(p, poly) < 0;
  for (const part of design.parts.filter(isMadePart)) {
    const metal = (MATERIALS[part.mat]?.E ?? 0) > 20000, wallMin = metal ? 0.4 : 0.6, thinMin = metal ? 0.3 : 0.5;
    let worst = { w: Infinity, where: '' };
    const feats = part.features.filter(f => !f.pin);
    for (const f of feats) {
      const holes = (f.holes ?? []).map(h => h.pts ?? circlePtsLocal(h.c?.[0] ?? 0, h.c?.[1] ?? 0, h.r, 48));
      const filled = hp => feats.some(g => g !== f && g.z0 < f.z1 - 1e-6 && g.z1 > f.z0 + 1e-6 && hp.every(q => inPoly(q, g.outer) && !(g.holes ?? []).some(h => inPoly(q, h.pts ?? circlePtsLocal(h.c?.[0] ?? 0, h.c?.[1] ?? 0, h.r, 24)))));
      holes.forEach((hp, i) => {
        const cx = hp.reduce((a, q) => a + q[0], 0) / hp.length, cy = hp.reduce((a, q) => a + q[1], 0) / hp.length;
        if (filled(hp.filter((_, k) => k % 6 === 0).map(q => [cx + 0.9 * (q[0] - cx), cy + 0.9 * (q[1] - cy)]))) return;
        let w = Infinity; for (const q of hp) w = Math.min(w, -polyDistLocal(q, f.outer));
        for (let j = 0; j < holes.length; j++) if (j !== i) for (const q of hp) w = Math.min(w, polyDistLocal(q, holes[j]));
        if (w < worst.w) worst = { w, where: f.name };
      });
      if (f.z1 - f.z0 < thinMin && !/hub|spacer/i.test(f.name)) issues.push(['warn', `${part.name}: “${f.name}” is only ${fmt(f.z1 - f.z0, 2)} mm thick (minimum ≈${thinMin} mm in ${MATERIALS[part.mat]?.name.split(' (')[0]}).`]);
    }
    if (isFinite(worst.w)) {
      out.push([part.name, worst.where, worst.w, 'mm', `min ${wallMin}`]);
      if (worst.w < wallMin) issues.push([worst.w < 0.6 * wallMin ? 'fail' : 'warn', `${part.name}: only ${fmt(worst.w, 2)} mm of material between a hole and the edge in “${worst.where}” (minimum ≈${wallMin} mm). It may crack when pressed onto its shaft. Make it integral with the shaft, or use fewer, larger teeth.`]);
    }
  }
  rep.sec('durability', 'Part durability audit', '⛨');
  rep.p(`Every made part was scanned for the thinnest wall left between a hole and the part's edge (or the next hole). A hole filled by another feature of the same part is not counted, for example a pinion moulded together with its arbor. The minimum is 0.6 mm for plastics and 0.4 mm for metals, the usual limits for a bore that has to take a press fit or a moulded-in pin without cracking. Tooth, pin, spring and shaft strength are checked in the sections above.`);
  out.sort((a, b) => a[2] - b[2]);
  rep.table(out.slice(0, 10).map(r => [r[0], r[1], fmt(r[2], 2), r[3], r[4]]), ['Part', 'Thinnest wall at', 'Wall', '', 'Limit']);
  if (!issues.length) rep.check('ok', `All ${out.length} made parts keep at least the minimum wall round every hole.`);
  for (const [lvl, t] of issues) rep.check(lvl, t);
}
function polyDistLocal(p, poly) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i], ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / l2));
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey));
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (p[1] - a[1]) * ex / (ey || 1e-12)) inside = !inside;
  }
  return inside ? -d : d;
}
function circlePtsLocal(cx, cy, r, n) { const p = []; for (let i = 0; i < n; i++) { const t = 2 * Math.PI * i / n; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return p; }
