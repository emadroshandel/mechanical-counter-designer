// ============================================================================
// view3d.js — three.js assembly viewer: assembled / exploded view, live
// counting animation driven by the design's kinematic model, cutaway, STL.
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MATERIALS } from './materials.js';
import { circlePts } from './geom.js';
import { TAU, PI } from './geom.js';

const matCache = new Map();
function material(key, opts = {}) {
  const id = key + JSON.stringify(opts);
  if (matCache.has(id)) return matCache.get(id);
  const M = MATERIALS[key] ?? MATERIALS.POM;
  const metal = ['BRASS', 'AL6061', 'STEEL', 'SS303'].includes(key);
  const m = new THREE.MeshStandardMaterial({ color: opts.color ?? M.color, metalness: metal ? 0.65 : 0.05, roughness: metal ? 0.35 : 0.55, side: THREE.DoubleSide, transparent: !!opts.transparent, opacity: opts.transparent ? 0.28 : 1, depthWrite: !opts.transparent, clippingPlanes: [] });
  matCache.set(id, m); return m;
}
function shapeFromPts(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); return s; }
function pathFromHole(h) {
  const p = new THREE.Path();
  if (h.pts) { h.pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); }
  else { const n = 40; for (let i = 0; i <= n; i++) { const a = -TAU * i / n; const x = h.c[0] + h.r * Math.cos(a), y = h.c[1] + h.r * Math.sin(a); i ? p.lineTo(x, y) : p.moveTo(x, y); } }
  p.closePath(); return p;
}
const signedArea = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
function featureGeometry(f) {
  let outer = f.outer; if (signedArea(outer) < 0) outer = [...outer].reverse();
  const shape = shapeFromPts(outer);
  for (const h of f.holes ?? []) {
    let hh = h; if (h.pts && signedArea(h.pts) > 0) hh = { pts: [...h.pts].reverse() };
    shape.holes.push(pathFromHole(hh));
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, f.z1 - f.z0), bevelEnabled: false, curveSegments: 24, steps: f.twist ? 12 : 1 });
  if (f.twist) {                                   // helical teeth: rotate each section about z
    const p = geo.attributes.position, zm = (f.z1 - f.z0) / 2;
    for (let i = 0; i < p.count; i++) { const a = f.twist * (p.getZ(i) - zm), x = p.getX(i), y = p.getY(i); p.setXY(i, x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)); }
  }
  geo.translate(0, 0, f.z0); geo.computeVertexNormals();
  return geo;
}
/** ZA worm: trapezoidal (20°) thread swept along a right-hand helix; thread centred at mid-length, θ = 0. */
export function wormGeometry({ m, s, d1, L }) {
  const px = PI * m, lead = s * px, r1 = d1 / 2, ra = r1 + m, rf = r1 - 1.25 * m, tA = Math.tan(20 * PI / 180);
  const R = (th, z) => { const u = z - L / 2 - lead * th / TAU, w = u - px * Math.round(u / px); return Math.min(ra, Math.max(rf, r1 + (px / 4 - Math.abs(w)) / tA)); };
  const NT = 120, NZ = Math.max(40, Math.ceil(L / (px / 28))), pos = [], idx = [];
  for (let j = 0; j <= NZ; j++) { const z = L * j / NZ; for (let i = 0; i <= NT; i++) { const th = TAU * i / NT, r = R(th, z); pos.push(r * Math.cos(th), r * Math.sin(th), z); } }
  const W = NT + 1;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NT; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; idx.push(a, b, c, b, d, c); }
  for (const z of [0, L]) {                          // end caps
    const c0 = pos.length / 3; pos.push(0, 0, z);
    for (let i = 0; i <= NT; i++) { const th = TAU * i / NT, r = R(th, z); pos.push(r * Math.cos(th), r * Math.sin(th), z); }
    for (let i = 0; i < NT; i++) z === 0 ? idx.push(c0, c0 + 2 + i, c0 + 1 + i) : idx.push(c0, c0 + 1 + i, c0 + 2 + i);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function digitTexture(hcFrac, color = '#111') {
  const W = 2048, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#f7f6f2'; g.fillRect(0, 0, W, H);
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  const pitch = W / 10, fs = Math.min(pitch * 0.82 * hcFrac / 0.7, H * 0.9);
  g.font = `600 ${fs}px "DejaVu Sans Mono", Consolas, monospace`;
  for (let d = 0; d < 10; d++) {
    const u = ((90 + 36 * d) / 360) % 1;            // digit d centred at local angle 90° + 36°·d
    g.save(); g.translate(u * W, H / 2); g.rotate(-PI / 2); g.fillText(String(d), 0, fs * 0.04); g.restore();
    if (u * W + pitch / 2 > W) { g.save(); g.translate(u * W - W, H / 2); g.rotate(-PI / 2); g.fillText(String(d), 0, 0); g.restore(); }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function bandGeometry(R, z0, z1, n = 160) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) { const t = TAU * i / n; for (const [z, v] of [[z0, 0], [z1, 1]]) { pos.push(R * Math.cos(t), R * Math.sin(t), z); uv.push(i / n, v); } }
  for (let i = 0; i < n; i++) { const a = 2 * i, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function dialTexture(dials, bb) {
  const pot = v => 2 ** Math.round(Math.log2(Math.max(64, Math.min(4096, v))));
  const c = document.createElement('canvas'); c.width = pot((bb.x1 - bb.x0) * 24); c.height = pot((bb.y1 - bb.y0) * 24);
  const k = c.width / (bb.x1 - bb.x0), ky = c.height / (bb.y1 - bb.y0), g = c.getContext('2d');
  g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, c.width, c.height);
  const X = x => (x - bb.x0) * k, Y = y => (bb.y1 - y) * ky;   // anisotropic scale keeps power-of-two size; circles drawn as ellipses below
  for (const d of dials) {
    g.strokeStyle = '#222'; g.lineWidth = Math.max(1, d.R * k * 0.02);
    g.beginPath(); g.ellipse(X(d.c[0]), Y(d.c[1]), d.R * k, d.R * ky, 0, 0, TAU); g.stroke();
    for (let i = 0; i < 50; i++) { const a = PI / 2 + d.dir * TAU * i / 50, r0 = i % 5 ? 0.87 : 0.78; g.beginPath(); g.moveTo(X(d.c[0] + d.R * r0 * Math.cos(a)), Y(d.c[1] + d.R * r0 * Math.sin(a))); g.lineTo(X(d.c[0] + d.R * 0.94 * Math.cos(a)), Y(d.c[1] + d.R * 0.94 * Math.sin(a))); g.stroke(); }
    g.save(); g.fillStyle = '#111'; g.font = `600 ${0.24 * d.R * k}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) { const a = PI / 2 + d.dir * TAU * i / 10, px = X(d.c[0] + 0.62 * d.R * Math.cos(a)), py = Y(d.c[1] + 0.62 * d.R * Math.sin(a)); g.save(); g.translate(px, py); g.scale(1, ky / k); g.fillText(String(i), 0, 0); g.restore(); }
    g.restore();
    g.font = `500 ${0.17 * d.R * k}px Arial`; g.fillStyle = '#7a2b2b'; g.save(); g.translate(X(d.c[0]), Y(d.c[1] - d.R * 1.12)); g.scale(1, ky / k); g.fillText(`×${(10 ** d.k).toLocaleString()}`, 0, 0); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Viewer {
  constructor(el) {
    this.el = el;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(mobile ? 1.5 : 2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.AgXToneMapping; this.renderer.toneMappingExposure = 1.35;
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.localClippingEnabled = true;
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#eef1f5');
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 5000);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true;
    this.dirty = true; this.controls.addEventListener('change', () => this.invalidate());
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 1.6); d1.position.set(60, 90, 120); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.6); d2.position.set(-80, -30, -60); this.scene.add(d2);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
    this.state = { explode: 0, count: 0, showFrame: true, cut: 'none', cutPos: 0.5, coverGlass: true };
    this.items = [];
    const ro = new ResizeObserver(() => this.resize()); ro.observe(el); this.resize();
    // render on demand: only when the camera moves, the design/state changes or the animation runs
    this.renderer.setAnimationLoop(() => {
      const moving = this.controls.update();
      const animating = this.onFrame?.() === true;
      if (this.dirty || moving || animating) { this.renderer.render(this.scene, this.camera); this.dirty = false; this.frames = (this.frames ?? 0) + 1; }
    });
  }
  invalidate() { this.dirty = true; }
  resize() { const w = this.el.clientWidth || 800, h = this.el.clientHeight || 500; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h); this.invalidate(); }
  dispose() { this.renderer.setAnimationLoop(null); disposeTree(this.root); this.controls.dispose(); this.renderer.dispose(); }
  partGroup(part) {
    const g = new THREE.Group();
    if (part.kind === 'spring' && part.spring) {
      const mesh = new THREE.Mesh(springGeometry(part.spring), material(part.mat, { color: '#b9c2cc' })); mesh.userData.partId = part.id; g.add(mesh); return g;
    }
    if (part.kind === 'worm' && part.worm) {
      const mesh = new THREE.Mesh(wormGeometry(part.worm), material(part.mat)); mesh.userData.partId = part.id; g.add(mesh); return g;
    }
    const byMat = new Map();
    for (const f of part.features) {
      const isTransparent = part.id === 'cover' && this.state.coverGlass;
      const mat = material(part.mat, { transparent: isTransparent, color: f.pin ? '#9aa3ad' : undefined });
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(featureGeometry(f));
      if (f.drum && part.drum) {
        const band = new THREE.Mesh(bandGeometry(f.drum.Rd + 0.02, f.z0 + 0.05, f.z1 - 0.05), new THREE.MeshStandardMaterial({ map: digitTexture(part.drum.hc / (TAU * part.drum.Rd / 10)), roughness: 0.6, side: THREE.FrontSide }));
        band.userData.partId = part.id; g.add(band);
      }
      if (part.dials && f.name === 'Plate') {
        const xs = f.outer.map(p => p[0]), ys = f.outer.map(p => p[1]);
        const bb = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(bb.x1 - bb.x0, bb.y1 - bb.y0), new THREE.MeshStandardMaterial({ map: dialTexture(part.dials, bb), roughness: 0.7, transparent: false }));
        pl.position.set((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, f.z1 + 0.02); g.add(pl);
      }
    }
    for (const [mat, geos] of byMat) {                 // one draw call per part and material
      const merged = geos.length > 1 ? mergeGeometries(geos.map(q => q.index ? q.toNonIndexed() : q), false) : geos[0];
      if (geos.length > 1) geos.forEach(q => q.dispose());
      const mesh = new THREE.Mesh(merged, mat); mesh.userData.partId = part.id; g.add(mesh);
    }
    return g;
  }
  setDesign(design) {
    this.design = design;
    disposeTree(this.root); this.root.clear(); this.items = []; matCache.clear();
    const partsById = Object.fromEntries(design.parts.map(p => [p.id, p]));
    const cache = {};
    for (const it of design.insts) {
      const part = partsById[it.part]; if (!part) continue;
      const wrap = new THREE.Group();                       // explode translation (global)
      const frame = new THREE.Group();                      // drive frame
      if (it.frame) { frame.matrixAutoUpdate = false; frame.matrix.copy(basisMatrix(it.frame.basis, it.frame.origin)); }
      const orbit = new THREE.Group();                      // rotation about drive-frame z (e.g. pawl on lever)
      const slide = new THREE.Group();                      // translation in the drive frame (plunger)
      const place = new THREE.Group(); place.matrixAutoUpdate = false; place.matrix.copy(basisMatrix(it.basis, it.pos));
      const spin = new THREE.Group();
      const body = (cache[part.id] ??= this.partGroup(part)).clone();
      spin.add(body); place.add(spin); slide.add(place); orbit.add(slide); frame.add(orbit); wrap.add(frame); this.root.add(wrap);
      this.items.push({ it, part, wrap, orbit, slide, spin, isFrame: ['Frame'].includes(part.group) });
    }
    this.bounds = null; this.update(); this.root.updateMatrixWorld(true); this.bounds = new THREE.Box3().setFromObject(this.root); this.applyClipping(); this.fit(); this.invalidate();
  }
  fit() {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.root); const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
    this.controls.target.copy(c); this.camera.position.copy(c).add(new THREE.Vector3(0.55, 0.42, 1).normalize().multiplyScalar(s * 1.25)); this.camera.near = s / 200; this.camera.far = s * 20; this.camera.updateProjectionMatrix();
  }
  view(dir) {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.root); const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
    const v = { front: [0, 0, 1], top: [0, 1, 0.001], side: [1, 0, 0], iso: [0.55, 0.42, 1], back: [-0.4, 0.3, -1] }[dir];
    this.controls.target.copy(c); this.camera.position.copy(c).add(new THREE.Vector3(...v).normalize().multiplyScalar(s * 1.25)); this.invalidate();
  }
  setState(s) { Object.assign(this.state, s); if ('coverGlass' in s && this.design) { this.setDesign(this.design); return; } this.update(); this.applyClipping(); }
  applyClipping() {
    let planes = [];
    if (this.state.cut === 'half') { this.clip.set(new THREE.Vector3(0, 0, -1), 0); planes = [this.clip]; }
    else if (this.state.cut === 'cross' && this.design) {
      const ax = this.design.axis === 'Z' ? 'z' : 'x';
      if (!this.bounds) { const sv = this.state.explode; this.bounds = new THREE.Box3().setFromObject(this.root); }
      const lo = this.bounds.min[ax], hi = this.bounds.max[ax], c = lo + (hi - lo) * this.state.cutPos;
      this.clip.set(ax === 'x' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1), c); planes = [this.clip];
    }
    this.root.traverse(o => { if (o.material) { o.material.clippingPlanes = planes; o.material.needsUpdate = true; } });
    this.invalidate();
  }
  update() {
    if (!this.design) return;
    const { angles } = this.design.kin(this.state.count);
    const e = this.state.explode;
    for (const x of this.items) {
      const { it } = x;
      x.spin.rotation.z = (it.spin ? angles[it.spin] ?? 0 : 0) + (it.rot0 ?? 0);
      x.orbit.rotation.z = it.orbit ? angles[it.orbit.key] ?? 0 : 0;
      if (it.slide) { const s = angles[it.slide.key] ?? 0, d = it.slide.dir; x.slide.position.set(d[0] * s, d[1] * s, d[2] * s); }
      if (it.squash) x.spin.scale.z = angles[it.squash.key] ?? 1;
      const ex = it.explode ?? [0, 0, 0];
      x.wrap.position.set(ex[0] * e, ex[1] * e, ex[2] * e);
      x.wrap.visible = this.state.showFrame || !x.isFrame;
    }
    this.invalidate();
  }
  exportSTL(partId) {
    const ex = new STLExporter();
    let obj;
    if (partId) { const p = this.design.parts.find(q => q.id === partId); obj = this.partGroup(p); obj.updateMatrixWorld(true); }
    else { obj = this.root; }
    return ex.parse(obj, { binary: true });
  }
  snapshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
}
/** Helical compression spring with closed ends, modelled at its installed length L1 (base at z = 0). */
function springGeometry(s) {
  const L = s.L1, r = s.D / 2, nt = s.Nt, na = s.na, pts = [], seg = 24;
  const endT = (nt - na) / 2;                                 // closed turns at each end
  const pitch = (L - s.d * (2 * endT + 1)) / na;
  const total = nt * seg;
  for (let i = 0; i <= total; i++) {
    const t = i / seg;                                        // turns
    let z;
    if (t <= endT) z = s.d / 2 + s.d * t;
    else if (t >= nt - endT) z = L - s.d / 2 - s.d * (nt - t);
    else z = s.d / 2 + s.d * endT + pitch * (t - endT);
    pts.push(new THREE.Vector3(r * Math.cos(TAU * t), r * Math.sin(TAU * t), z));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), total * 2, s.d / 2, 8, false);
}
function basisMatrix(B, p) {
  const m = new THREE.Matrix4();
  m.set(B[0][0], B[1][0], B[2][0], p[0], B[0][1], B[1][1], B[2][1], p[1], B[0][2], B[1][2], B[2][2], p[2], 0, 0, 0, 1);
  return m;
}

/** Free every GPU resource under obj (geometries, materials, textures). Clones share geometry, so dispose once. */
function disposeTree(obj) {
  const seen = new Set();
  obj.traverse(o => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) { if (seen.has(m)) continue; seen.add(m); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap']) if (m[k] && !seen.has(m[k])) { seen.add(m[k]); m[k].dispose(); } m.dispose(); }
  });
}

/** Clean closed ring: drop repeated points and the closing duplicate; orient (ccw = true → counter-clockwise). */
function cleanRing(pts, ccw) {
  const r = [];
  for (const p of pts) { const q = r[r.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5) r.push(p); }
  while (r.length > 3 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-5) r.pop();
  return (signedArea(r) > 0) === ccw ? r : r.reverse();
}
/** Watertight extrusion of one feature (indexed, shared vertices), for STL export. */
function solidExtrude(f) {
  const outer = cleanRing(f.outer, true);
  const holes = (f.holes ?? []).map(h => cleanRing(h.pts ?? circlePts(h.c?.[0] ?? 0, h.c?.[1] ?? 0, h.r, Math.max(24, Math.min(96, Math.round(h.r * 40)))), false));
  const rings = [outer, ...holes], flat = rings.flat(), N = flat.length;
  const nz = f.twist ? 12 : 1, z0 = f.z0, z1 = Math.max(f.z0 + 0.01, f.z1), zm = (z1 - z0) / 2;
  const pos = [];
  for (let k = 0; k <= nz; k++) {
    const z = z0 + (z1 - z0) * k / nz, a = f.twist ? f.twist * (z - z0 - zm) : 0, c = Math.cos(a), sn = Math.sin(a);
    for (const [x, y] of flat) pos.push(x * c - y * sn, x * sn + y * c, z);
  }
  const idx = [];
  const tri = THREE.ShapeUtils.triangulateShape(outer.map(p => new THREE.Vector2(p[0], p[1])), holes.map(h => h.map(p => new THREE.Vector2(p[0], p[1]))));
  for (const [a, b, c] of tri) {
    const A = flat[a], B = flat[b], C = flat[c], ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
    const [i, j, k] = ccw ? [a, b, c] : [a, c, b];
    idx.push(nz * N + i, nz * N + j, nz * N + k);       // top, facing +z
    idx.push(k, j, i);                                    // bottom, facing −z
  }
  let base = 0;
  for (const r of rings) {
    for (let k = 0; k < nz; k++) for (let i = 0; i < r.length; i++) {
      const j = (i + 1) % r.length, b0 = k * N + base, b1 = (k + 1) * N + base;
      idx.push(b0 + i, b0 + j, b1 + j, b0 + i, b1 + j, b1 + i);
    }
    base += r.length;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
/**
 * Solid of a single part for manufacturing (no digit bands, no textures, no pressed pins),
 * in part coordinates moved so it rests on z = 0, optionally scaled (mould shrinkage).
 * Returns { stl: Uint8Array (binary STL), vol: mm³ }.
 */
// ---------------------------------------------------------------- manufacturing solids
let MF = null, MF_WASM = null;
/** Provide the manifold-3d WebAssembly binary (bundled by main.js; read from disk in node tests). */
export function setManifoldWasm(bin) { MF_WASM = bin; }
async function manifold() {
  if (!MF) { const { default: Module } = await import('manifold-3d'); MF = await Module(MF_WASM ? { wasmBinary: MF_WASM, locateFile: f => f } : {}); MF.setup(); }
  return MF;
}
/** Shell geometries of a part (each closed), before boolean union. */
function partShells(part) {
  if (part.kind === 'worm' && part.worm) return [wormGeometry(part.worm)];
  return part.features.filter(f => !f.pin).map(solidExtrude);
}
function stlFromTris(pos, tri, name) {
  const nt = tri.length / 3, buf = new ArrayBuffer(84 + 50 * nt), dv = new DataView(buf);
  const hdr = `MCD ${name}`.slice(0, 79); for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i) & 127);
  dv.setUint32(80, nt, true);
  let off = 84;
  for (let t = 0; t < nt; t++) {
    const A = 3 * tri[3 * t], B = 3 * tri[3 * t + 1], C = 3 * tri[3 * t + 2];
    const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2], vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const v of [[nx, ny, nz], [pos[A], pos[A + 1], pos[A + 2]], [pos[B], pos[B + 1], pos[B + 2]], [pos[C], pos[C + 1], pos[C + 2]]]) { dv.setFloat32(off, v[0], true); dv.setFloat32(off + 4, v[1], true); dv.setFloat32(off + 8, v[2], true); off += 12; }
    dv.setUint16(off, 0, true); off += 2;
  }
  return new Uint8Array(buf);
}
/**
 * One watertight, manifold solid per part for manufacturing: the feature shells are
 * boolean-unioned (manifold-3d), pressed pins and textures are left out, the part rests
 * on z = 0 and is optionally scaled (mould shrinkage).
 * Returns { stl: Uint8Array (binary STL), vol: mm³, manifold: boolean, bodies }.
 */
export async function partSTL(part, scale = 1, name = part.id, comp = null) {
  const shells = partShells(part);
  try {
    const { Manifold, Mesh, CrossSection } = await manifold();
    const dOut = comp?.dOut ?? 0, dHole = comp?.dHole ?? 0, made = [];
    let parts;
    if (part.kind === 'worm' && part.worm) {
      const g = shells[0], mesh = new Mesh({ numProp: 3, vertProperties: new Float32Array(g.attributes.position.array), triVerts: new Uint32Array(g.index.array) });
      mesh.merge(); let wm = new Manifold(mesh);
      if (part.worm.rb > 0) { const bore = Manifold.cylinder(part.worm.L + 2, part.worm.rb + dHole, part.worm.rb + dHole, 48).translate([0, 0, -1]); const w2 = wm.subtract(bore); bore.delete(); wm.delete(); wm = w2; }
      parts = [wm];
    } else {
      // 2D booleans (Clipper2 inside manifold): offsets can never self-intersect.
      const holeRings = f => (f.holes ?? []).map(h => cleanRing(h.pts ?? circlePts(h.c?.[0] ?? 0, h.c?.[1] ?? 0, h.r, Math.max(24, Math.min(96, Math.round(h.r * 40)))), true));
      const region = f => { const o = new CrossSection([cleanRing(f.outer, true)], 'Positive'); made.push(o); const hr = holeRings(f); if (!hr.length) return o; const hc = new CrossSection(hr, 'Positive'); made.push(hc); const r = o.subtract(hc); made.push(r); return r; };
      /** compensate the OUTSIDE boundary of a (possibly merged) region: outer contours by dOut, holes by dHole */
      const compensate = cs => {
        if (!dOut && !dHole) return cs;
        const res = [];
        for (const comp of cs.decompose()) {             // one outer contour + its own holes per component (islands stay separate)
          made.push(comp);
          const rings = comp.toPolygons().map(r => r.map(p => [p[0], p[1]]));
          const outs = rings.filter(r => signedArea(r) > 0), hs = rings.filter(r => signedArea(r) < 0).map(r => r.slice().reverse());
          let o = new CrossSection(outs, 'Positive'); made.push(o);
          if (dOut) { o = o.offset(dOut, 'Miter', 2); made.push(o); }
          if (hs.length) { let h = new CrossSection(hs, 'Positive'); made.push(h); if (dHole) { h = h.offset(dHole, 'Round', 2, 64); made.push(h); } o = o.subtract(h); made.push(o); }
          res.push(o);
        }
        if (res.length === 1) return res[0];
        const u = CrossSection.union(res); made.push(u); return u;
      };
      // Helical (twisted) features are split into a straight core, which joins the slab merge below with every other
      // feature, and a twisted toothed ring that overlaps the core.  The part then stays one solid after compensation
      // (a drum band can no longer come loose from its web) and no sliver cavities are left round the bore.
      const feats = [], rings = [];
      for (const f of part.features.filter(q => !q.pin)) {
        if (!f.twist) { feats.push(f); continue; }
        const hs = f.holes ?? [], h0 = hs.length === 1 && !hs[0].pts && Math.hypot(hs[0].c?.[0] ?? 0, hs[0].c?.[1] ?? 0) < 1e-9 ? hs[0] : null;
        const rC = Math.min(...f.outer.map(p => Math.hypot(p[0], p[1]))) - 0.02, rH = (h0 ? h0.r : 0) + dHole;
        if ((h0 || !hs.length) && rC + dOut - rH >= 0.1) { feats.push({ ...f, twist: 0, outer: circlePts(0, 0, rC, 96) }); rings.push({ f, rI: Math.max(rH + 0.02, (rH + rC + dOut) / 2) }); }
        else rings.push({ f, rI: 0 });
      }
      parts = [];
      for (const { f, rI } of rings) {
        let cs = rI ? new CrossSection([cleanRing(f.outer, true)], 'Positive') : region(f); if (rI) made.push(cs);
        cs = compensate(cs).simplify(1e-4); made.push(cs);
        if (rI) { const core = new CrossSection([circlePts(0, 0, rI, 96)], 'Positive'); made.push(core); cs = cs.subtract(core); made.push(cs); }
        const h = Math.max(0.01, f.z1 - f.z0), tw = f.twist * h * 180 / PI;
        cs = cs.rotate(-tw / 2); made.push(cs);
        const ex = cs.extrude(h, 12, tw); parts.push(ex.translate([0, 0, f.z0])); ex.delete();
      }
      {
        // straight features: merge them slab by slab, so compensation acts only on the real outside surface
        const zs = [...new Set(feats.flatMap(f => [f.z0, f.z1]).map(z => Math.round(z * 1e5) / 1e5))].sort((x, y) => x - y);
        for (let i = 0; i < zs.length - 1; i++) {
          const za = zs[i], zb = zs[i + 1], act = feats.filter(f => f.z0 <= za + 1e-5 && f.z1 >= zb - 1e-5);
          if (!act.length || zb - za < 1e-4) continue;
          let reg = act.map(region); let u0 = reg.length > 1 ? CrossSection.union(reg) : reg[0]; if (reg.length > 1) made.push(u0);
          if (reg.length > 1) { const a = u0.offset(2e-3, 'Miter', 2); made.push(a); u0 = a.offset(-2e-3, 'Miter', 2); made.push(u0); }   // close hairline seams between touching features
          const cs = compensate(u0); if (cs.area() < 1e-6) continue;
          const top = 0;          // slabs overlap slightly so the union has no kissing edges
          const ex = cs.extrude(zb - za + top); parts.push(ex.translate([0, 0, za])); ex.delete();
        }
      }
    }
    const u = parts.length > 1 ? Manifold.union(parts) : parts[0];
    const us = u.simplify(1e-3);                              // collapse sliver triangles left by the booleans
    const bb = us.boundingBox(); let w = us.translate([0, 0, -bb.min[2]]); us.delete(); if (scale !== 1) { const w2 = w.scale([scale, scale, scale]); w.delete(); w = w2; }
    const out = w.getMesh(), vol = w.volume(), bodies = w.decompose().length;
    const stl = stlFromTris(out.vertProperties, out.triVerts, name);
    parts.forEach(m => m.delete()); if (parts.length > 1) u.delete(); w.delete(); made.forEach(c => c.delete());
    shells.forEach(g => g.dispose());
    return { stl, vol, manifold: true, bodies };
  } catch (e) {
    // fallback: separate closed shells (slicers merge them)
    console.warn('manifold union failed for', part.id, e);
    const pos = [], tri = []; let zmin = Infinity;
    for (const g of shells) { const p = g.attributes.position.array; for (let i = 2; i < p.length; i += 3) zmin = Math.min(zmin, p[i]); }
    for (const g of shells) { const base = pos.length / 3, p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) pos.push(p[i] * scale, p[i + 1] * scale, (p[i + 2] - zmin) * scale); for (const k of g.index.array) tri.push(base + k); g.dispose(); }
    return { stl: stlFromTris(pos, tri, name), vol: NaN, manifold: false, bodies: shells.length };
  }
}
