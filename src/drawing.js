// ============================================================================
// drawing.js — turns a part into a 2D drawing sheet (list of entities).
// The same entity list feeds the on-screen SVG and the DXF export, so what you
// see is exactly what you export.  Units: mm, scale 1:1.
//   entity types: poly{pts,closed}, circle{c,r}, line{a,b}, text{p,h,s,align,rot}
//   layers: OUTLINE, HIDDEN, CENTER, DIM, TEXT, ARTWORK, TITLE
// ============================================================================
import { bbox, fmt, TAU, PI, circlePts, area } from './geom.js';
import { MATERIALS } from './materials.js';
import { compressionSpringView, torsionSpringView } from './springs.js';

const T = (p, h, s, align = 'ml', layer = 'TEXT', rot = 0) => ({ t: 'text', p, h, s: String(s), align, layer, rot });
const L = (a, b, layer = 'OUTLINE') => ({ t: 'line', a, b, layer });

function arrow(tip, dir, size, layer = 'DIM') {
  const [dx, dy] = dir, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
  const b = [tip[0] - ux * size, tip[1] - uy * size];
  return { t: 'poly', pts: [[b[0] + nx * size * 0.3, b[1] + ny * size * 0.3], tip, [b[0] - nx * size * 0.3, b[1] - ny * size * 0.3]], closed: false, layer };
}
/** Linear dimension between points a and b, dimension line offset by `off` (perpendicular distance, signed). */
export function dimLinear(a, b, off, text, h, horizontal = null) {
  const ents = [];
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (horizontal === true) { dy = 0; } else if (horizontal === false) { dx = 0; }
  const len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const pa = horizontal === null ? a : a, pb = horizontal === true ? [b[0], a[1]] : horizontal === false ? [a[0], b[1]] : b;
  const da = [pa[0] + nx * off, pa[1] + ny * off], db = [pb[0] + nx * off, pb[1] + ny * off];
  const ext = Math.sign(off) * h * 0.4;
  ents.push(L(a, [da[0] + nx * ext, da[1] + ny * ext], 'DIM'), L(b, [db[0] + nx * ext, db[1] + ny * ext], 'DIM'));
  ents.push(L(da, db, 'DIM'), arrow(da, [-ux, -uy], h * 0.8), arrow(db, [ux, uy], h * 0.8));
  const mid = [(da[0] + db[0]) / 2 + nx * h * 0.35 * Math.sign(off || 1), (da[1] + db[1]) / 2 + ny * h * 0.35 * Math.sign(off || 1)];
  let ang = Math.atan2(uy, ux) * 180 / PI; if (ang > 90 || ang < -90) ang += 180;
  ents.push(T(mid, h, text, off >= 0 ? 'bc' : 'tc', 'DIM', ang));
  return ents;
}
/** Diameter dimension across a circle at angle ang (rad). */
export function dimDia(c, r, ang, text, h) {
  const ux = Math.cos(ang), uy = Math.sin(ang);
  const p1 = [c[0] - ux * r, c[1] - uy * r], p2 = [c[0] + ux * r, c[1] + uy * r];
  const tail = [p2[0] + ux * h * 3.2, p2[1] + uy * h * 3.2];
  let deg = ang * 180 / PI; if (deg > 90 || deg < -90) deg += 180;
  return [L(p1, tail, 'DIM'), arrow(p1, [-ux, -uy], h * 0.8), arrow(p2, [ux, uy], h * 0.8), T([tail[0] + ux * 0.3 * h, tail[1] + uy * 0.3 * h], h, text, ux >= 0 ? 'ml' : 'mr', 'DIM', deg)];
}
function leader(from, to, text, h) {
  const dir = [to[0] - from[0], to[1] - from[1]];
  return [L(from, to, 'DIM'), arrow(from, [-dir[0], -dir[1]], h * 0.7), L(to, [to[0] + (dir[0] >= 0 ? 1 : -1) * h * 0.8, to[1]], 'DIM'), T([to[0] + (dir[0] >= 0 ? 1.1 : -1.1) * h, to[1]], h, text, dir[0] >= 0 ? 'ml' : 'mr', 'DIM')];
}
const shift = (ents, dx, dy) => ents.map(e => {
  if (e.t === 'poly') return { ...e, pts: e.pts.map(p => [p[0] + dx, p[1] + dy]) };
  if (e.t === 'circle') return { ...e, c: [e.c[0] + dx, e.c[1] + dy] };
  if (e.t === 'line') return { ...e, a: [e.a[0] + dx, e.a[1] + dy], b: [e.b[0] + dx, e.b[1] + dy] };
  if (e.t === 'text') return { ...e, p: [e.p[0] + dx, e.p[1] + dy] };
  return e;
});
export function entsBBox(ents) {
  const pts = [];
  for (const e of ents) {
    if (e.t === 'poly') pts.push(...e.pts);
    else if (e.t === 'circle') pts.push([e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]);
    else if (e.t === 'line') pts.push(e.a, e.b);
    else if (e.t === 'text') { const w = e.h * 0.62 * e.s.length; pts.push([e.p[0] - (e.align?.[1] === 'r' ? w : e.align?.[1] === 'c' ? w / 2 : 0), e.p[1] - e.h], [e.p[0] + (e.align?.[1] === 'l' ? w : e.align?.[1] === 'c' ? w / 2 : 0), e.p[1] + e.h]); }
  }
  return pts.length ? bbox(pts) : { x0: 0, y0: 0, x1: 1, y1: 1, w: 1, h: 1 };
}
const rmaxOf = pts => pts.reduce((m, p) => Math.max(m, Math.hypot(p[0], p[1])), 0);
const isRound = pts => { const rs = pts.map(p => Math.hypot(p[0], p[1])); const mx = Math.max(...rs), mn = Math.min(...rs); return (mx - mn) < 0.02 * mx; };
/** Plate-like outline (fills its bounding box): dimensioned by width × height and a hole table, never by a diameter. */
const isBoxy = pts => { const b = bbox(pts); return Math.abs(area(pts)) > 0.9 * b.w * b.h; };

/** Profile view of one feature. */
function profileView(f, h, dials) {
  const ents = [];
  if (dials) ents.push(...dialArtwork(dials, h));
  ents.push({ t: 'poly', pts: f.outer, closed: true, layer: 'OUTLINE' });
  for (const ho of f.holes ?? []) {
    if (ho.pts) ents.push({ t: 'poly', pts: ho.pts, closed: true, layer: 'OUTLINE' });
    else ents.push({ t: 'circle', c: ho.c, r: ho.r, layer: 'OUTLINE' });
  }
  const bb = bbox(f.outer), cx0 = (bb.x0 + bb.x1) / 2, cy0 = (bb.y0 + bb.y1) / 2;
  const centred = Math.hypot(cx0, cy0) < 0.25 * Math.max(bb.w, bb.h) && bb.w / bb.h > 0.8 && bb.w / bb.h < 1.25 && !isBoxy(f.outer);
  const ext = Math.max(bb.w, bb.h) * 0.58 + h;
  if (centred) { ents.push(L([-ext, 0], [ext, 0], 'CENTER'), L([0, -ext], [0, ext], 'CENTER')); }
  const R = rmaxOf(f.outer);
  if (centred && R > 0) {
    if (isRound(f.outer)) ents.push(...dimDia([0, 0], R, PI / 4, `Ø${fmt(2 * R, 3)}`, h));
    else { ents.push({ t: 'circle', c: [0, 0], r: R, layer: 'HIDDEN' }); ents.push(...dimDia([0, 0], R, PI / 4, `Ø${fmt(2 * R, 3)} max`, h)); }
    for (const ho of f.holes ?? []) if (!ho.pts && ho.r > 0.15) {
      if (Math.hypot(ho.c[0], ho.c[1]) < 1e-6) ents.push(...leader([ho.r * Math.cos(-PI * 0.75), ho.r * Math.sin(-PI * 0.75)], [-R * 0.7 - h, -R - h * 1.2], `Ø${fmt(2 * ho.r, 3)}`, h));
      else ents.push(...leader([ho.c[0] + ho.r * 0.7, ho.c[1] - ho.r * 0.7], [ho.c[0] + ho.r + h * 1.5, ho.c[1] - ho.r - h * 1.5], `Ø${fmt(2 * ho.r, 3)}`, h));
    }
  } else {
    ents.push(...dimLinear([bb.x0, bb.y0], [bb.x1, bb.y0], -h * 2.2, fmt(bb.w, 2), h, true));
    ents.push(...dimLinear([bb.x0, bb.y0], [bb.x0, bb.y1], h * 2.2, fmt(bb.h, 2), h, false));
    const holes = (f.holes ?? []).filter(x => !x.pts);
    const seen = new Set();
    for (const ho of holes) {
      const key = fmt(2 * ho.r, 3); if (seen.has(key)) continue; seen.add(key);
      const n = holes.filter(x => fmt(2 * x.r, 3) === key).length;
      ents.push(...leader([ho.c[0] + ho.r * 0.7, ho.c[1] + ho.r * 0.7], [ho.c[0] + ho.r + h * 2, ho.c[1] + ho.r + h * 2], `${n > 1 ? n + '× ' : ''}Ø${key}`, h));
    }
    // every hole gets centre lines, a tag and a row in the hole table (position from the lower-left corner of the outline)
    const rows = [];
    (f.holes ?? []).forEach((ho, i) => {
      const tag = `H${i + 1}`;
      if (ho.pts) { const hb = bbox(ho.pts); rows.push([`${tag}  opening ${fmt(hb.w, 2)} × ${fmt(hb.h, 2)}`, `X ${fmt((hb.x0 + hb.x1) / 2 - bb.x0, 2)}   Y ${fmt((hb.y0 + hb.y1) / 2 - bb.y0, 2)}  (centre)`]); ents.push(T([(hb.x0 + hb.x1) / 2, (hb.y0 + hb.y1) / 2], h * 0.6, tag, 'mc', 'DIM')); return; }
      rows.push([`${tag}  Ø${fmt(2 * ho.r, 3)}`, `X ${fmt(ho.c[0] - bb.x0, 2)}   Y ${fmt(ho.c[1] - bb.y0, 2)}`]);
      ents.push(L([ho.c[0] - ho.r * 1.4, ho.c[1]], [ho.c[0] + ho.r * 1.4, ho.c[1]], 'CENTER'), L([ho.c[0], ho.c[1] - ho.r * 1.4], [ho.c[0], ho.c[1] + ho.r * 1.4], 'CENTER'));
      ents.push(T([ho.c[0] - ho.r - h * 0.25, ho.c[1] - ho.r - h * 0.25], h * 0.6, tag, 'tr', 'DIM'));
    });
    ents.holeRows = rows;
  }
  return ents;
}
/** Side (elevation) view: half-section style envelope of each axial zone. */
function elevationView(part, h) {
  const ents = [], F = part.features;
  const zs = F.map(f => [f.z0, f.z1]), z0 = Math.min(...zs.map(z => z[0])), z1 = Math.max(...zs.map(z => z[1]));
  const centred = F.every(f => { const b = bbox(f.outer); return Math.hypot((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) < 0.3 * Math.max(b.w, b.h); });
  let maxR = 0;
  for (const f of F) {
    const b = bbox(f.outer);
    const rnd = centred && !isBoxy(f.outer);                 // plates are drawn at their true height, not at 2·R_max
    const top = rnd ? rmaxOf(f.outer) : b.y1, bot = rnd ? -rmaxOf(f.outer) : b.y0;
    maxR = Math.max(maxR, top);
    ents.push({ t: 'poly', pts: [[f.z0, bot], [f.z1, bot], [f.z1, top], [f.z0, top]], closed: true, layer: 'OUTLINE' });
    for (const ho of f.holes ?? []) if (!ho.pts && Math.abs(ho.c[0]) < 1e-6 && Math.abs(ho.c[1]) < 1e-6) {
      ents.push(L([f.z0, ho.r], [f.z1, ho.r], 'HIDDEN'), L([f.z0, -ho.r], [f.z1, -ho.r], 'HIDDEN'));
    }
  }
  if (centred) ents.push(L([z0 - h, 0], [z1 + h, 0], 'CENTER'));
  // zone widths along the bottom, overall length on top
  const bot = -maxR;
  const uniq = [...new Set(F.flatMap(f => [f.z0, f.z1]).map(z => +z.toFixed(4)))].sort((a, b) => a - b);
  if (uniq.length <= 9) for (let i = 0; i < uniq.length - 1; i++) {
    if (uniq[i + 1] - uniq[i] < 0.05) continue;
    ents.push(...dimLinear([uniq[i], bot], [uniq[i + 1], bot], -(h * 2 + (i % 2) * h * 2.2), fmt(uniq[i + 1] - uniq[i], 2), h * 0.85, true));
  }
  ents.push(...dimLinear([z0, maxR], [z1, maxR], h * 2.2, fmt(z1 - z0, 2), h, true));
  ents.push(T([z0, maxR + h * 5.2], h * 0.9, 'SIDE VIEW (axial zones)', 'bl', 'TEXT'));
  return ents;
}
function tableBlock(rows, h, title) {
  const ents = [], rh = h * 1.8, w1 = Math.max(...rows.map(r => String(r[0]).length), 8) * h * 0.62 + h, w2 = Math.max(...rows.map(r => String(r[1]).length), 6) * h * 0.62 + h;
  const W = Math.max(w1 + w2, String(title).length * h * 0.62 + h), H = rh * (rows.length + 1);   // wide enough for the heading
  ents.push({ t: 'poly', pts: [[0, 0], [W, 0], [W, -H], [0, -H]], closed: true, layer: 'TITLE' });
  ents.push(T([h * 0.4, -rh * 0.5], h, title, 'ml', 'TITLE'), L([0, -rh], [W, -rh], 'TITLE'), L([w1, -rh], [w1, -H], 'TITLE'));
  rows.forEach((r, i) => { const y = -rh * (i + 1.5); ents.push(T([h * 0.4, y], h * 0.9, r[0], 'ml'), T([w1 + h * 0.4, y], h * 0.9, r[1], 'ml')); if (i) ents.push(L([0, -rh * (i + 1)], [W, -rh * (i + 1)], 'TITLE')); });
  return ents;
}
function titleBlock(part, meta, h, W0) {
  const W = Math.max(W0, 90 * h / 2.5), rh = h * 2.2, ents = [];
  const rows = [[`${part.name}`, `Part ID: ${part.id}`], [`Material: ${MATERIALS[part.mat]?.name ?? part.mat}`, `Qty per counter: ${part.qty}`], [`Process: ${MATERIALS[part.mat]?.proc ?? ''}`, `Scale 1:1 · mm · ISO 2768-f`], [`${meta.project}`, `${meta.date}`]];
  ents.push({ t: 'poly', pts: [[0, 0], [W, 0], [W, rh * rows.length], [0, rh * rows.length]], closed: true, layer: 'TITLE' });
  rows.forEach((r, i) => { const y = rh * (rows.length - i - 0.5); ents.push(T([h * 0.5, y], i === 0 ? h * 1.15 : h * 0.85, r[0], 'ml', 'TITLE'), T([W * 0.62, y], h * 0.85, r[1], 'ml', 'TITLE')); if (i) ents.push(L([0, rh * (rows.length - i)], [W, rh * (rows.length - i)], 'TITLE')); });
  ents.push(L([W * 0.6, 0], [W * 0.6, rh * rows.length], 'TITLE'));
  return ents;
}
function dialArtwork(dials, h) {
  const ents = [];
  for (const d of dials) {
    const [cx, cy] = d.c;
    ents.push({ t: 'circle', c: d.c, r: d.R, layer: 'ARTWORK' }, { t: 'circle', c: d.c, r: d.R * 0.93, layer: 'ARTWORK' });
    for (let i = 0; i < 50; i++) {
      const a = PI / 2 + d.dir * TAU * i / 50, r0 = i % 5 === 0 ? 0.80 : 0.87;
      ents.push(L([cx + d.R * r0 * Math.cos(a), cy + d.R * r0 * Math.sin(a)], [cx + d.R * 0.93 * Math.cos(a), cy + d.R * 0.93 * Math.sin(a)], 'ARTWORK'));
    }
    for (let k = 0; k < 10; k++) { const a = PI / 2 + d.dir * TAU * k / 10; ents.push(T([cx + d.R * 0.62 * Math.cos(a), cy + d.R * 0.62 * Math.sin(a)], 0.22 * d.R, k, 'mc', 'ARTWORK')); }
    ents.push(T([cx, cy - d.R * 1.18], d.R * 0.16, `x${10 ** d.k} ${d.dir < 0 ? 'CW' : 'CCW'}`, 'mc', 'ARTWORK'));
  }
  return ents;
}

/** Build a complete drawing sheet for one part. */
export function partSheet(part, meta) {
  const views = [];
  const size = Math.max(...part.features.map(f => { const b = bbox(f.outer); return Math.max(b.w, b.h); }), ...part.features.map(f => f.z1 - f.z0));
  const h = Math.min(3.5, Math.max(0.9, size * 0.045));
  // profile views: skip features whose outline duplicates the previous one
  const seen = new Set();
  for (const f of part.features) {
    if (f.pin) continue;
    const key = f.outer.length + ':' + fmt(rmaxOf(f.outer), 3) + ':' + (f.holes?.length ?? 0);
    if (seen.has(key) && part.kind !== 'shaft') continue; seen.add(key);
    if (part.kind === 'shaft' || part.kind === 'spring' || part.kind === 'tspring') break;
    const e = profileView(f, h, part.dials);
    e.push(T([entsBBox(e).x0, entsBBox(e).y1 + h * 1.2], h, `${f.name.toUpperCase()}  (t = ${fmt(f.z1 - f.z0, 2)})`, 'bl', 'TEXT'));
    views.push(e);
    if (e.holeRows?.length) views.push(tableBlock(e.holeRows, h * 0.9, `HOLES - ${f.name.toUpperCase()} (X, Y from the lower-left corner of the bounding box)`));
  }
  if (part.kind === 'shaft') {
    const { d, L: len } = part.shaft;
    const e = [{ t: 'poly', pts: [[0, -d / 2], [len, -d / 2], [len, d / 2], [0, d / 2]], closed: true, layer: 'OUTLINE' }, L([-h, 0], [len + h, 0], 'CENTER')];
    e.push(...dimLinear([0, d / 2], [len, d / 2], h * 2, fmt(len, 2), h, true), ...dimLinear([len, -d / 2], [len, d / 2], h * 2, `Ø${fmt(d, 2)} h8`, h, false));
    e.push(T([0, d / 2 + h * 4.5], h, 'SHAFT', 'bl'));
    views.push(e);
  } else if (part.kind === 'spring') {
    const sp = part.spring, e = compressionSpringView(sp, h), Do = sp.Do;
    e.push(...dimLinear([Do / 2, 0], [Do / 2, sp.L0], h * 2, `L0 = ${fmt(sp.L0, 2)}`, h, false));
    e.push(...dimLinear([-Do / 2, sp.L0], [Do / 2, sp.L0], h * 2, `Ø${fmt(Do, 2)} OD`, h, true));
    e.push(T([-Do / 2, -h * 2], h * 0.85, `d = ${fmt(sp.d)}   D = ${fmt(sp.D, 2)}   n = ${fmt(sp.na, 1)} active / ${fmt(sp.Nt, 1)} total`, 'tl'));
    e.push(T([-Do / 2, sp.L0 + h * 5], h, 'COMPRESSION SPRING (free length)', 'bl'));
    views.push(e);
    // load–length diagram
    const g = [], sx = 1, sy = sp.L0 / Math.max(sp.Fs, 1e-6) * 0.8;
    const P = (Lx, F) => [sp.L0 - Lx, F * sy];
    g.push(L(P(sp.L0, 0), P(sp.Ls, 0), 'DIM'), L(P(sp.L0, 0), P(sp.L0, sp.Fs * 1.1), 'DIM'), L(P(sp.L0, 0), P(sp.Ls, sp.Fs), 'OUTLINE'));
    [[sp.L1, sp.F1, 'L1'], [sp.L2, sp.F2, 'L2'], [sp.Ls, sp.Fs, 'Ls']].forEach(([Lx, F, lab], i) => { g.push(L(P(Lx, 0), P(Lx, F), 'HIDDEN'), T([P(sp.Ls, 0)[0] + h * 2, sp.Fs * sy * (0.25 + 0.3 * i)], h * 0.8, `${lab} = ${fmt(Lx, 2)} mm at ${fmt(F, 2)} N`, 'ml'), L(P(Lx, F), [P(sp.Ls, 0)[0] + h * 1.8, sp.Fs * sy * (0.25 + 0.3 * i)], 'DIM')); });
    g.push(T([0, -h * 1.6], h * 0.85, 'deflection →', 'ml'), T([0, sp.Fs * sy * 1.1 + h * 1.2], h * 0.9, 'LOAD–DEFLECTION (k = ' + fmt(sp.k, 3) + ' N/mm)', 'bl'));
    views.push(g);
  } else if (part.kind === 'tspring') {
    const sp = part.tspring, e = torsionSpringView(sp, h);
    e.push(...dimDia([0, 0], sp.D / 2 + sp.d / 2, -0.7, `Ø${fmt(sp.D + sp.d, 2)} OD`, h));
    e.push(T([-(sp.D / 2 + sp.legL), -(sp.D / 2 + h * 3)], h * 0.85, `d = ${fmt(sp.d)}  ID = ${fmt(sp.D - sp.d, 2)}  Nb = ${fmt(sp.Nb, 2)}  legs ${fmt(sp.legL, 1)}`, 'tl'));
    e.push(T([-(sp.D / 2 + sp.legL), sp.D / 2 + sp.legL + h * 2], h, 'TORSION SPRING (free position, legs at θ1 apart)', 'bl'));
    views.push(e);
  } else if (part.kind === 'worm') {
    const w = part.worm, e = [], ra = w.d1 / 2 + w.m, rf = w.d1 / 2 - 1.25 * w.m, lead = PI * w.m * w.s, px = PI * w.m;
    e.push({ t: 'poly', pts: [[0, -ra], [w.L, -ra], [w.L, ra], [0, ra]], closed: true, layer: 'OUTLINE' });
    e.push(L([0, rf], [w.L, rf], 'HIDDEN'), L([0, -rf], [w.L, -rf], 'HIDDEN'), L([-h, 0], [w.L + h, 0], 'CENTER'));
    for (let x = 0; x < w.L; x += px) e.push(L([x, -ra], [Math.min(w.L, x + px * 0.5), ra], 'OUTLINE'));
    e.push(...dimLinear([0, ra], [w.L, ra], h * 2, fmt(w.L, 2), h, true), ...dimLinear([w.L, -ra], [w.L, ra], h * 2, `Ø${fmt(2 * ra, 2)}`, h, false));
    e.push(T([0, ra + h * 4.5], h, `WORM — axial pitch ${fmt(px, 3)}, lead ${fmt(lead, 3)}`, 'bl'));
    views.push(e);
  }
  if (part.features.length > 1 || part.kind === 'extruded') views.push(elevationView(part, h));
  if (part.digitStrip) {
    const e = part.digitStrip.map(x => ({ ...x }));
    e.push(T([0, entsBBox(e).y1 + h * 1.5], h, 'DIGIT BAND ARTWORK (unrolled drum surface, digit 0 at the gear reference)', 'bl'));
    views.push(e);
  }
  if (part.table?.length) views.push(tableBlock(part.table, h * 0.9, 'DATA'));
  if (part.notes?.length) views.push(part.notes.map((s, i) => T([0, -i * h * 1.7], h * 0.85, `${i + 1}. ${s}`, 'ml')).concat([T([0, h * 1.7], h, 'NOTES', 'ml')]));
  // layout: rows of views
  const gap = h * 6; let x = 0, y = 0, rowH = 0; const maxW = Math.max(size * 5.5, 160 * h / 2.5); const out = [];
  for (const v of views) {
    const b = entsBBox(v);
    if (x > 0 && x + b.w > maxW) { y -= rowH + gap; x = 0; rowH = 0; }
    out.push(...shift(v, x - b.x0, y - b.y1));
    x += b.w + gap; rowH = Math.max(rowH, b.h);
  }
  const bb = entsBBox(out);
  const tb = titleBlock(part, meta, h, Math.min(bb.w, 140));
  const tbb = entsBBox(tb);
  out.push(...shift(tb, bb.x1 - tbb.w, bb.y0 - gap - tbb.h));
  const fb = entsBBox(out), m = h * 3;
  out.push({ t: 'poly', pts: [[fb.x0 - m, fb.y0 - m], [fb.x1 + m, fb.y0 - m], [fb.x1 + m, fb.y1 + m], [fb.x0 - m, fb.y1 + m]], closed: true, layer: 'TITLE' });
  return { ents: out, bbox: entsBBox(out), h };
}
/** All sheets laid out in a grid (one DXF file). */
export function allSheets(parts, meta) {
  const sheets = parts.map(p => partSheet(p, meta));
  const out = []; let x = 0, y = 0, rowH = 0; const maxW = Math.max(400, Math.sqrt(sheets.reduce((s, sh) => s + sh.bbox.w * sh.bbox.h, 0)) * 1.6);
  for (const sh of sheets) {
    if (x > 0 && x + sh.bbox.w > maxW) { y -= rowH + 15; x = 0; rowH = 0; }
    out.push(...shift(sh.ents, x - sh.bbox.x0, y - sh.bbox.y1)); x += sh.bbox.w + 15; rowH = Math.max(rowH, sh.bbox.h);
  }
  return { ents: out, bbox: entsBBox(out) };
}
/** Assembly overview drawing: front & side projection of all instances' outlines (from the 3D layout). */
export { shift };
