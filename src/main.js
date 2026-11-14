// ============================================================================
// main.js — user interface of Mechanical Counter Designer
// ============================================================================
import { designPinionDrum } from './topo_pinion.js';
import { designGenevaDrum } from './topo_geneva.js';
import { designDial } from './topo_dial.js';
import { partSheet, allSheets } from './drawing.js';
import { toDXF } from './dxf.js';
import { toSVG } from './svg.js';
import { MATERIALS } from './materials.js';
import { fmt } from './geom.js';
import { makeZip } from './zip.js';
import { Viewer, partSTL, setManifoldWasm } from './view3d.js';
import MANIFOLD_WASM from 'manifold-3d/manifold.wasm';
setManifoldWasm(MANIFOLD_WASM);
import { MFG, MFG_KEYS, durabilityReport, mfgReport, mfgReadme, compensatePart, isMadePart } from './manufacture.js';

const TOPOS = {
  drum_pinion: { name: 'Drum — transfer pinion (odometer)', fn: designPinionDrum, short: 'Transfer-pinion drum' },
  drum_geneva: { name: 'Drum — Geneva transfer', fn: designGenevaDrum, short: 'Geneva drum' },
  dial: { name: 'Dial register (meter style)', fn: designDial, short: 'Dial register' },
};
const PROCESS = {
  moulded: { label: 'Injection moulded', cl: 0.10, plate: 1.2 },
  cnc: { label: 'CNC machined', cl: 0.06, plate: 1.5 },
  fdm: { label: 'FDM 3D printed', cl: 0.25, plate: 2.4 },
  sla: { label: 'SLA resin printed', cl: 0.12, plate: 1.8 },
  sls: { label: 'SLS / MJF nylon printed', cl: 0.30, plate: 2.0 },
  laser: { label: 'Laser cut (plates) + printed wheels', cl: 0.18, plate: 3.0 },
};
const DEFAULTS = {
  project: 'My mechanical counter', topology: 'auto', digits: 6,
  L: 90, H: 32, W: 34, charHeight: 0,
  inputType: 'auto', countsPerRev: 1, rpm: 600, leverL: 0,
  pinionTeeth: 8, genevaSlots: 4, dialPinion: 10, reset: false,
  wheelMat: 'POM', pinionMat: 'POM', frameMat: 'AL6061',
  process: 'moulded', clearance: 0.10, plateT: 1.2, shaftD: 2,
  life: 1e7, drag: 0.3,
  mfg_mould: true, mat_mould: 'POM', mfg_fdm: false, mat_fdm: 'PLA', mfg_sla: false, mat_sla: 'RESIN', mfg_sls: false, mat_sls: 'PA12',
};
const FIELDS = [
  ['Project', [
    ['project', 'Project name', 'text'],
    ['topology', 'Counter topology', 'select', { auto: 'Auto — recommend the best fit', ...Object.fromEntries(Object.entries(TOPOS).map(([k, v]) => [k, v.name])) }, 'Auto runs all three designs and picks the best scoring one.'],
    ['digits', 'Number of digits', 'number', { min: 2, max: 9, step: 1 }, 'Capacity = 10ⁿ − 1'],
  ]],
  ['Available envelope', [
    ['L', 'Length / width (along the digits)', 'number', { min: 20, step: 1 }, null, 'mm'],
    ['H', 'Height', 'number', { min: 10, step: 1 }, null, 'mm'],
    ['W', 'Depth (front → back)', 'number', { min: 8, step: 1 }, null, 'mm'],
    ['charHeight', 'Target character height', 'number', { min: 0, step: 0.1 }, '0 = largest the envelope allows', 'mm'],
  ]],
  ['Input / drive', [
    ['inputType', 'Drive type', 'select', { auto: 'Auto (by ratio)', direct: 'Direct shaft (10 counts/rev)', spur: 'Spur gear reduction', worm: 'Worm drive', ratchet: 'Push-button ratchet (stroke / tally counter)' }],
    ['countsPerRev', 'Counts per input rev (or per stroke)', 'number', { min: 0.01, step: 0.1 }, 'e.g. 1 = one count per revolution of the input shaft', 'counts'],
    ['rpm', 'Max input speed', 'number', { min: 1, step: 10 }, null, 'rpm'],
    ['leverL', 'Push-button lever length', 'number', { min: 0, step: 1 }, '0 = sized for ≈6 mm button travel', 'mm'],
  ]],
  ['Mechanism options', [
    ['pinionTeeth', 'Transfer-pinion teeth', 'select', { 6: '6 teeth (3 locking)', 8: '8 teeth (4 locking) — standard' }],
    ['genevaSlots', 'Geneva slots', 'select', { 3: '3 slots', 4: '4 slots', 5: '5 slots', 6: '6 slots', 8: '8 slots' }],
    ['dialPinion', 'Dial-register pinion teeth', 'select', { 8: '8 : 80', 10: '10 : 100', 12: '12 : 120' }],
    ['reset', 'Zero-reset (heart cams)', 'checkbox', null, 'Drum topologies only'],
  ]],
  ['Materials & manufacturing', [
    ['wheelMat', 'Number wheels', 'select', matOptions()],
    ['pinionMat', 'Pinions / transfer parts', 'select', matOptions()],
    ['frameMat', 'Frame plates', 'select', matOptions()],
    ['process', 'Design basis process', 'select', Object.fromEntries(Object.entries(PROCESS).map(([k, v]) => [k, v.label])), 'Sets default clearance and plate thickness'],
    ['clearance', 'Running clearance', 'number', { min: 0.02, step: 0.01 }, null, 'mm'],
    ['plateT', 'Frame plate thickness', 'number', { min: 0.5, step: 0.1 }, null, 'mm'],
    ['shaftD', 'Main shaft diameter', 'number', { min: 1, step: 0.5 }, null, 'mm'],
  ]],
  ['Manufacturing plan (3D files)', [
    ['mfg_mould', 'Injection moulding', 'checkbox', null, 'Mould-ready STL: nominal + shrink-scaled cavity'],
    ['mat_mould', 'Moulding material', 'select', Object.fromEntries(MFG.mould.mats.map(m => [m, MATERIALS[m].name]))],
    ['mfg_fdm', 'FDM 3D printing', 'checkbox', null, 'Holes and gaps compensated for FDM'],
    ['mat_fdm', 'FDM filament', 'select', Object.fromEntries(MFG.fdm.mats.map(m => [m, MATERIALS[m].name]))],
    ['mfg_sla', 'SLA / MSLA resin printing', 'checkbox', null, 'Holes and gaps compensated for resin'],
    ['mat_sla', 'Resin', 'select', Object.fromEntries(MFG.sla.mats.map(m => [m, MATERIALS[m].name]))],
    ['mfg_sls', 'SLS / MJF powder printing', 'checkbox', null, 'Holes and gaps compensated for powder-bed nylon'],
    ['mat_sls', 'Powder', 'select', Object.fromEntries(MFG.sls.mats.map(m => [m, MATERIALS[m].name]))],
  ]],
  ['Duty', [
    ['life', 'Design life', 'number', { min: 1000, step: 1000 }, null, 'counts'],
    ['drag', 'Lubricant drag per wheel', 'number', { min: 0, step: 0.05 }, 'Grease/seal allowance; dominates the torque of small counters', 'N·mm'],
  ]],
];
// Help text for every input: what the parameter does in the design (role) and what to base the value on (basis).
const HELP = {
  mfg_mould: ['Adds an injection-moulding set to the 3D-file download and checks the parts against moulding limits. The files are the nominal part plus a copy enlarged by the material shrinkage, the usual starting size for the mould cavity.', 'Tick it for production quantities (thousands of counters and up) or to get a toolmaker quotation.'],
  mat_mould: ['The plastic that will be moulded. It sets the shrinkage used to scale the cavity files, and the strength compared against the tooth-stress calculation.', 'POM is the default for small gears (low friction, stable). PA66-GF for higher load. ABS/PC for frames and covers.'],
  mfg_fdm: ['Adds an FDM (filament) print set. Holes are enlarged and outer contours moved in so that parts printed on a normal desktop printer fit and turn freely.', 'Tick it for prototypes and one-offs. FDM is cheapest but the least precise: it suits counters with gear module ≥ 0.6 mm.'],
  mat_fdm: ['Filament the parts will be printed in. It is checked against the strength the calculations assumed.', 'PLA is easiest and stiff. PETG is tougher. ASA for outdoor use. PA-CF for the strongest, most wear-resistant gears (needs a hardened nozzle).'],
  mfg_sla: ['Adds a resin-printer (SLA / MSLA) set with smaller compensation, because resin printing is much more precise than FDM.', 'Tick it for small counters with fine gears (module down to ≈0.3 mm) or for presentation models.'],
  mat_sla: ['Resin type, checked against the strength the calculations assumed.', 'Tough resin for working counters. Engineering (glass-filled) resin for stiffness. Standard resin only for display models: it is brittle.'],
  mfg_sls: ['Adds a powder-bed nylon (SLS or MJF) set. These parts are strong and need no supports. They suit small production runs ordered from a print service.', 'Tick it when you want 10–500 functional counters without a mould. Module ≥ 0.5 mm.'],
  mat_sls: ['The nylon powder, checked against the strength the calculations assumed.', 'PA12 is the standard. PA11 is tougher and better for pawls and snaps. Glass-bead PA12 is stiffer.'],
  project: ['Names the design. It appears on every drawing title block, the report, the BOM and exported file names.', 'Any descriptive name, e.g. the product or the customer job number.'],
  topology: ['Chooses the counting mechanism: transfer-pinion drum (odometer), Geneva-drive drum, or dial register. Everything else (gears, layout, parts) follows from it.', 'Leave on Auto to let the program design all three and pick the best score for your inputs. Pick one yourself when the application dictates it: drums for a numeric read-out, dials for a flat, low-torque meter register.'],
  digits: ['Sets how many number wheels or dials are built, so the largest count shown is 10ⁿ − 1. More digits means a longer counter and more torque at roll-over.', 'The highest value you must display over the service life, rounded up. For example, 1 million litres at 1 count per litre needs 7 digits.'],
  L: ['The space available along the row of digits. It decides how wide each drum or how far apart the dials can be, and therefore the digit size.', 'Measure the free length in your housing or panel between walls or mounting features, minus any assembly clearance you need.'],
  H: ['The space available vertically. For drum counters it limits the drum diameter and gear module; for dial registers it limits the size of the gear wheels.', 'Measure the free height in the housing. Remember the drive (worm or lever) hangs below the drums.'],
  W: ['The space from the reading window to the back. It must hold the drums or dials plus the transfer shaft and frame behind them.', 'Measure the free depth behind the panel or window opening.'],
  charHeight: ['The height of the printed digits. The program uses the smallest gear size that still reaches this height, which saves space.', 'Set by the reading distance: about 1 mm of character height per 0.2 m of distance (16 arc-minute rule). Enter 0 to get the largest digits the envelope allows.'],
  inputType: ['How the input motion reaches the units wheel: direct shaft, spur gears, worm, or a ratchet lever pushed once per count.', 'Use Auto unless you have a reason. Direct only works at exactly 10 counts per revolution; worm gives a large exact reduction and can be self-locking; choose ratchet for a stroke or tally counter: you get a spring-returned push-button with its compression spring, pawl springs and button force all calculated.'],
  countsPerRev: ['The gear ratio between your input and the counter: how many counts one input revolution (or one lever stroke) adds.', 'From what you are measuring, e.g. a wheel of 0.5 m circumference counting metres gives 0.5; a flow meter with 1 litre per revolution counting litres gives 1. Use 1 for a ratchet stroke counter.'],
  rpm: ['The fastest the input will turn. It sets the speed of the carry impact and the gear stresses, and is checked against the calculated speed limit.', 'The maximum shaft speed of the machine driving the counter, with a margin for overspeed.'],
  leverL: ['Distance from the counter axis to the pin that the spring-returned push-button drives. Button travel = 2·L·sin(stroke/2), so a longer lever means more travel and a lighter push. Ratchet drive only.', 'Leave 0: the program aims for ≈6 mm travel (typical tally counter) and keeps the plunger clear of the shaft behind the axis. Enter a value only to match an existing button position or a machine cam that presses it.'],
  pinionTeeth: ['Teeth on the transfer pinions of the odometer topology. 8 teeth (4 locking) is the standard and gives smoother meshing; 6 teeth is smaller but needs more profile shift.', 'Keep 8 unless the space between drums is very tight.'],
  genevaSlots: ['Slots in the Geneva wheel of the Geneva topology. Fewer slots gives a shorter carry spread but higher peak acceleration; more slots is gentler but may not fit around the main shaft.', '4 is the usual compromise. Compare the slot table in the Geneva section of the report.'],
  dialPinion: ['Pinion and wheel tooth counts of the 1 : 10 dial-register train. More teeth runs more smoothly but makes the wheels and the register larger.', '10 : 100 is typical for meter registers; use 8 : 80 when space is tight.'],
  reset: ['Adds heart-shaped cams and a reset comb so all drum wheels can be returned to zero.', 'Tick it when the user must be able to zero the counter (trip counters, batch counters). Leave it off for totalisers that must never be reset.'],
  wheelMat: ['Material of the number wheels. It sets wheel mass, inertia, friction, allowable tooth stress and the plain-bearing PV limit.', 'POM (acetal) is the standard for moulded counters; brass or aluminium for machined units; PLA or PETG for 3D-printed prototypes.'],
  pinionMat: ['Material of the transfer pinions and other small gears. These are the most stressed parts, so this choice often sets the speed limit.', 'POM or PA66 for moulded parts, brass or steel for long life at high speed, a printing material for prototypes.'],
  frameMat: ['Material of the side plates, base and cover. It mainly affects stiffness and bearing hole wear.', 'Aluminium or steel sheet for machined frames, acrylic for laser-cut prototypes, the printing material for printed ones.'],
  process: ['How the parts will be made. Choosing it sets sensible defaults for running clearance and plate thickness.', 'The process you actually intend to use: injection moulding, CNC, FDM or SLA printing, or laser cutting.'],
  clearance: ['The running gap between moving parts and their neighbours (wheel to shaft, drum to transfer shaft and so on). Too small binds; too large adds play.', 'From your process accuracy: about 0.06–0.1 mm for CNC or moulding, 0.12 mm for SLA, 0.2–0.3 mm for FDM printing.'],
  plateT: ['Thickness of the frame plates. It sets the bearing length for the shafts and the overall length of the counter.', 'From stock sheet thickness or the printer: 1–1.5 mm metal, 2–3 mm printed or acrylic.'],
  shaftD: ['Diameter of the main shaft the drums turn on. It affects friction torque, bore sizes and how much room is left for the heart cams and gears.', 'A standard pin or rod size you can buy (e.g. 1.5, 2, 3 mm). Larger is stiffer but adds friction.'],
  life: ['The number of counts the counter must survive. It sets the load cycles on each gear and transfer element in the life table.', 'Expected total counts over the product life with margin, e.g. a 10-year odometer at 20,000 km per year counting 100 m steps is about 2 million counts.'],
  drag: ['Extra friction torque per wheel from grease, seals or wipers. In small counters it dominates the input torque.', 'About 0.1–0.3 N·mm for lightly greased plastic wheels, more with seals or thick grease. Measure a prototype if you can.'],
};
function matOptions() { return Object.fromEntries(Object.entries(MATERIALS).filter(([k]) => k !== 'SPRING').map(([k, v]) => [k, v.name])); }

let req = loadLocal() ?? { ...DEFAULTS };
let design = null, compare = null, viewer = null, currentPart = null;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

// ------------------------------------------------------------------- form
function buildForm() {
  const f = $('#form'); f.innerHTML = '';
  for (const [title, fields] of FIELDS) {
    const fs = document.createElement('fieldset'); fs.innerHTML = `<legend>${title}</legend>`;
    for (const [key, label, type, opt, hint, unit] of fields) {
      const row = document.createElement('div'); row.className = 'fld' + (type === 'checkbox' ? ' chk' : '');
      let input;
      if (type === 'select') { input = document.createElement('select'); for (const [v, t] of Object.entries(opt)) { const o = document.createElement('option'); o.value = v; o.textContent = t; input.appendChild(o); } }
      else { input = document.createElement('input'); input.type = type; if (opt) Object.assign(input, opt); }
      input.id = 'f_' + key; input.dataset.key = key;
      if (type === 'checkbox') input.checked = !!req[key]; else input.value = req[key];
      // label + "?" help button (outside the label, so it never becomes part of the field's name)
      const head = document.createElement('span'); head.className = 'lab';
      const lab = document.createElement('label'); lab.htmlFor = input.id; lab.textContent = label; head.appendChild(lab);
      const hb = document.createElement('button'); hb.type = 'button'; hb.className = 'qhelp'; hb.textContent = '?';
      hb.setAttribute('aria-label', `What is "${label}"?`); hb.setAttribute('aria-expanded', 'false'); hb.setAttribute('aria-controls', 'hp_' + key);
      head.appendChild(hb); row.appendChild(head);
      if (unit) { const w = document.createElement('span'); w.className = 'inp'; w.appendChild(input); const u = document.createElement('span'); u.className = 'unit'; u.setAttribute('aria-hidden', 'true'); u.textContent = unit; w.appendChild(u); row.appendChild(w); input.setAttribute('aria-label', `${label}, in ${unit}`); }
      else row.appendChild(input);
      const hp = document.createElement('div'); hp.className = 'helpbox'; hp.id = 'hp_' + key; hp.hidden = true;
      const [role, basis] = HELP[key] ?? ['', ''];
      hp.innerHTML = `<p><b>What it does.</b> ${role}</p><p><b>What to base it on.</b> ${basis}</p>`;
      hb.addEventListener('click', () => { const open = hp.hidden; hp.hidden = !open; hb.setAttribute('aria-expanded', open); });
      hp.addEventListener('keydown', e => { if (e.key === 'Escape') { hp.hidden = true; hb.setAttribute('aria-expanded', 'false'); hb.focus(); } });
      hb.addEventListener('keydown', e => { if (e.key === 'Escape' && !hp.hidden) { hp.hidden = true; hb.setAttribute('aria-expanded', 'false'); } });
      if (hint) { const h = document.createElement('small'); h.id = 'h_' + key; h.textContent = hint; row.appendChild(h); input.setAttribute('aria-describedby', h.id); }
      if (type === 'number') { const e = document.createElement('span'); e.className = 'ferr'; e.id = 'e_' + key; e.setAttribute('role', 'alert'); row.appendChild(e); }
      row.appendChild(hp);
      if (unit) input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), 'hp_' + key].filter(Boolean).join(' '));
      fs.appendChild(row);
      input.addEventListener(type === 'text' ? 'input' : 'change', () => {
        const k = input.dataset.key;
        if (type === 'number' && !validate(input, opt)) return;
        req[k] = type === 'checkbox' ? input.checked : type === 'number' ? +input.value : (['pinionTeeth', 'genevaSlots', 'dialPinion'].includes(k) ? +input.value : input.value);
        if (k === 'process') { req.clearance = PROCESS[req.process].cl; req.plateT = PROCESS[req.process].plate; $('#f_clearance').value = req.clearance; $('#f_plateT').value = req.plateT; }
        if (k.startsWith('mfg_')) syncMfg();
        if (k !== 'project') schedule(); else { saveLocal(); $('#projTitle').textContent = req.project; }
      });
    }
    f.appendChild(fs);
  }
  syncMfg();
}
function syncMfg() { for (const k of MFG_KEYS) { const sel = $('#f_mat_' + k), cb = $('#f_mfg_' + k); if (sel && cb) { sel.disabled = !cb.checked; sel.closest('.fld').classList.toggle('dim', !cb.checked); } } }
function validate(input, opt) {
  const v = +input.value, err = document.getElementById('e_' + input.dataset.key);
  let msg = '';
  if (input.value === '' || !isFinite(v)) msg = 'Enter a number.';
  else if (opt?.min !== undefined && v < opt.min) msg = `Must be at least ${opt.min}.`;
  else if (opt?.max !== undefined && v > opt.max) msg = `Must be ${opt.max} or less.`;
  else if (opt?.step === 1 && !Number.isInteger(v)) msg = 'Must be a whole number.';
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg) input.setAttribute('aria-errormessage', err.id); else input.removeAttribute('aria-errormessage');
  err.textContent = msg ? `${msg} The design was not updated.` : '';
  return !msg;
}
let timer = null;
function setBusy(on) {
  document.body.classList.toggle('busy', on);
  const b = $('#runBtn'); b.setAttribute('aria-busy', on); b.querySelector('.lbl').textContent = on ? 'Designing…' : 'Design counter';
  $('#busy').textContent = on ? 'Designing…' : '';
}
function schedule(delay = 350) { clearTimeout(timer); setBusy(true); timer = setTimeout(run, delay); }

// ------------------------------------------------------------------- design
function runOne(topo) { const t0 = performance.now(); const d = TOPOS[topo].fn({ ...req }); durabilityReport(d.rep, d); d.topoKey = topo; d.ms = performance.now() - t0; return d; }
function score(d) {
  const fails = d.rep.checks.filter(c => c.level === 'fail').length, warns = d.rep.checks.filter(c => c.level === 'warn').length;
  return -1000 * fails - 2 * warns + 6 * d.summary.charHeight - (d.summary.carrySpread > 1 && d.summary.carrySpread < 10 ? 6 : 0) - (d.summary.carrySpread >= 10 ? 3 : 0) + Math.min(d.summary.readDist, 2) * 2;
}
function run() {
  saveLocal();
  try {
    compare = Object.keys(TOPOS).map(k => { try { return runOne(k); } catch (e) { console.error(e); return { topoKey: k, error: e.message }; } });
    const ok = compare.filter(d => !d.error);
    ok.forEach(d => d.score = score(d));
    const best = [...ok].sort((a, b) => b.score - a.score)[0];
    design = req.topology === 'auto' ? best : compare.find(d => d.topoKey === req.topology);
    if (!design || design.error) throw new Error(design?.error ?? 'no design');
    design.recommended = best.topoKey;
    design.meta = { project: req.project, date: new Date().toISOString().slice(0, 10) };
    mfgReport(design.rep, design, req, mfgPlan());
    renderAll();
  } catch (e) {
    console.error(e);
    $('#overview').innerHTML = `<div class="errpanel" role="alert"><h2 style="margin:0 0 6px;font-size:17px">The counter could not be designed with these inputs</h2><p style="margin:0 0 8px">${e.message}. Check the highlighted fields, widen the envelope or reduce the number of digits, then press <b>Design counter</b>. <button class="mini" id="errDefaults">Restore defaults</button></p></div>`;
    $('#errDefaults')?.addEventListener('click', () => $('#resetBtn').click());
  }
  setBusy(false);
}

// ------------------------------------------------------------------- render
function renderAll() {
  $('#projTitle').textContent = req.project;
  renderOverview(); renderReport(); renderParts(); renderBOM();
  if (viewer) { viewer.setDesign(design); updateReadout(); }
  const cnt = design.rep.checks.reduce((a, c) => (a[c.level] = (a[c.level] ?? 0) + 1, a), {});
  $('#announce').textContent = `Design updated: ${TOPOS[design.topoKey].short}, ${design.summary.digits} digits, ${cnt.fail ?? 0} failed checks, ${cnt.warn ?? 0} warnings.`;
  $('#status').innerHTML = `<b>${TOPOS[design.topoKey].short}</b> · ${design.summary.digits} digits · ${badge('ok', cnt.ok ?? 0)} ${badge('warn', cnt.warn ?? 0)} ${badge('fail', cnt.fail ?? 0)}`;
}
const ICON = {
  ok: '<svg class="ico ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  warn: '<svg class="ico warn" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5v.01"/></svg>',
  fail: '<svg class="ico fail" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
};
const badge = (l, n) => `<span class="b b-${l}">${n} ${l === 'ok' ? 'pass' : l}</span>`;
function renderOverview() {
  const s = design.summary, e = s.env;
  const fitCls = (a, b) => a <= b + 1e-6 ? 'ok' : 'fail';
  const fails = design.rep.checks.filter(c => c.level !== 'ok');
  // numbers in Plex Mono, units and words in the sans face (monospace only for measurement)
  const val = v => { const m = String(v).match(/^((?:m\s)?[\d.,]+(?:\s*×\s*[\d.,]+)*)\s*(.*)$/); return m ? `<span class="num">${m[1]}</span>${m[2] ? ` <span class="u">${m[2]}</span>` : ''}` : `<span class="txt">${v}</span>`; };
  const card = (k, v, sub = '', cls = '') => `<div class="card ${cls}"><div class="k">${k}</div><div class="v">${val(v)}</div><div class="s">${sub}</div></div>`;
  let h = `<div class="hero"><div><h2>${s.topology}</h2><p>${req.topology === 'auto' ? `Selected automatically (best score of the three topologies).` : (design.recommended !== design.topoKey ? `Note: <b>${TOPOS[design.recommended].short}</b> scores better for these requirements.` : 'This is also the recommended topology for these requirements.')}</p></div>
    <div class="odo">${String(0).padStart(s.digits, '0').split('').map(c => `<span>${c}</span>`).join('')}</div></div>`;
  h += `<div class="cards">
    ${card('Capacity', (s.capacity).toLocaleString(), `${s.digits} digits`)}
    ${card('Character height', fmt(s.charHeight, 2) + ' mm', `readable to ≈ ${fmt(s.readDist, 2)} m`)}
    ${card('Gear module', 'm ' + fmt(s.module), s.topology.startsWith('Dial') ? `dial Ø ${fmt(s.drumD, 1)} mm` : `drum Ø ${fmt(s.drumD, 2)} mm`)}
    ${card('Envelope L × H × D', `${fmt(e.L, 1)} × ${fmt(e.H, 1)} × ${fmt(e.W, 1)}`, `available ${req.L} × ${req.H} × ${req.W}`, [fitCls(e.L, req.L), fitCls(e.H, req.H), fitCls(e.W, req.W)].includes('fail') ? 'bad' : 'good')}
    ${card('Input torque (worst case)', fmt(s.Tin, 3) + ' N·mm', `drive: ${s.drive}`)}
    ${card('Speed limit (input)', isFinite(s.rpmMax) && s.rpmMax ? fmt(s.rpmMax, 0) + ' rpm' : 'no impact limit', `requested ${req.rpm} rpm`, isFinite(s.rpmMax) && s.rpmMax < req.rpm ? 'bad' : '')}
    ${card('Carry behaviour', s.carrySpread >= 10 ? 'continuous' : s.carrySpread > 1 ? `${fmt(s.carrySpread, 2)} digit spread` : 'one-digit snap', s.carrySpread > 1 && s.carrySpread < 10 ? 'smooth, no impact' : s.carrySpread >= 10 ? 'pointers move continuously' : 'positive lock between transfers')}
    ${card('Parts (pieces)', s.partsCount, `${design.parts.length} different parts`)}
  </div>`;
  h += `<h3>Topology comparison</h3><table class="cmp"><tr><th>Topology</th><th>Score</th><th>Char. h</th><th>Envelope L×H×D</th><th>Input torque</th><th>Max input rpm</th><th>Carry</th><th>Issues</th><th><span class="sr-only">Action</span></th></tr>`;
  for (const d of compare) {
    if (d.error) { h += `<tr><td>${TOPOS[d.topoKey].name}</td><td colspan="8" class="fail">error: ${d.error}</td></tr>`; continue; }
    const f = d.rep.checks.filter(c => c.level === 'fail').length, w = d.rep.checks.filter(c => c.level === 'warn').length, ss = d.summary;
    h += `<tr class="${d.topoKey === design.topoKey ? 'sel' : ''}"><td>${TOPOS[d.topoKey].name}${d.topoKey === design.recommended ? ' <span class="rec">recommended</span>' : ''}</td><td>${fmt(d.score, 1)}</td><td>${fmt(ss.charHeight, 2)} mm</td><td>${fmt(ss.env.L, 1)}×${fmt(ss.env.H, 1)}×${fmt(ss.env.W, 1)}</td><td>${fmt(ss.Tin, 3)} N·mm</td><td>${isFinite(ss.rpmMax) ? fmt(ss.rpmMax, 0) : '—'}</td><td>${ss.carrySpread >= 10 ? 'continuous' : fmt(ss.carrySpread, 2) + ' digit'}</td><td>${f ? `<span class="b b-fail">${f} fail</span>` : ''} ${w ? `<span class="b b-warn">${w} warn</span>` : ''}${!f && !w ? '<span class="b b-ok">clean</span>' : ''}</td><td><button class="mini" data-pick="${d.topoKey}" aria-label="Use ${TOPOS[d.topoKey].name}">Use</button></td></tr>`;
  }
  h += `</table><p class="hint">Score = −1000·fails − 2·warnings + 6·character height (mm) + readability bonus − penalty for non-crisp carry. Pick any topology with “Use”.</p>`;
  h += `<h3>Design checks needing attention</h3>`;
  h += fails.length ? `<ul class="checks">${fails.map(c => `<li class="${c.level}">${ICON[c.level]}<span><b>${c.level === 'warn' ? 'Warning' : 'Fail'}</b> · <i>${c.section}</i>: ${c.text}</span></li>`).join('')}</ul>` : `<p class="okmsg">All ${design.rep.checks.length} checks pass.</p>`;
  $('#overview').innerHTML = h;
  $$('[data-pick]').forEach(b => b.onclick = () => { req.topology = b.dataset.pick; $('#f_topology').value = req.topology; run(); });
}
function cell(v, unit) { if (typeof v === 'number') return fmt(v, Math.abs(v) < 10 ? 4 : 3); return v ?? ''; }
function renderReport() {
  const toc = [], body = [];
  design.rep.sections.forEach((s, i) => {
    toc.push(`<a href="#sec_${i}">${i + 1}. ${s.title}</a>`);
    let h = `<section id="sec_${i}" class="rsec"><h3><span class="num">${i + 1}</span>${s.title}</h3>`;
    for (const b of s.blocks) {
      if (b.t === 'p') h += `<p>${b.html}</p>`;
      else if (b.t === 'eq') h += `<div class="eq"><div>${b.html}</div>${b.note ? `<span>${b.note}</span>` : ''}</div>`;
      else if (b.t === 'note') h += `<div class="note">${b.html}</div>`;
      else if (b.t === 'ref') h += `<div class="ref">${b.html}</div>`;
      else if (b.t === 'fig') h += `<figure class="fig">${b.svg}<figcaption>${b.caption}</figcaption></figure>`;
      else if (b.t === 'check') h += `<div class="chk ${b.level}">${ICON[b.level]}<span><span class="sr-only">${b.level === 'ok' ? 'Pass' : b.level === 'warn' ? 'Warning' : 'Fail'}: </span>${b.text}</span></div>`;
      else if (b.t === 'table') {
        h += `<table class="rt">${b.head ? `<tr>${b.head.map(x => `<th>${x}</th>`).join('')}</tr>` : '<tr><th>Quantity</th><th>Symbol</th><th>Value</th><th>Unit</th><th>Note / formula</th></tr>'}`;
        if (b.head) for (const r of b.rows) h += `<tr>${r.map(c => `<td>${cell(c)}</td>`).join('')}</tr>`;
        else for (const r of b.rows) h += `<tr><td>${r[0]}</td><td class="sym">${r[1] ?? ''}</td><td class="val">${cell(r[2])}</td><td>${r[3] ?? ''}</td><td class="nt">${r[4] ?? ''}</td></tr>`;
        h += `</table>`;
      }
    }
    body.push(h + '</section>');
  });
  $('#reportToc').innerHTML = toc.join('');
  $('#report').innerHTML = `<div class="rhead"><h2>${req.project}</h2><p>${design.summary.topology} · ${design.summary.digits} digits · generated ${design.meta.date}</p></div>` + body.join('');
}
function renderParts() {
  const groups = {};
  design.parts.forEach(p => (groups[p.group] ??= []).push(p));
  $('#partList').innerHTML = Object.entries(groups).map(([g, ps]) => `<div class="pg">${g}</div>` + ps.map(p => `<button type="button" class="pi" data-part="${p.id}" aria-pressed="false"><span>${p.name}</span><em aria-label="quantity ${p.qty}">×${p.qty}</em></button>`).join('')).join('');
  $$('.pi').forEach(el => el.onclick = () => showPart(el.dataset.part));
  showPart(currentPart && design.parts.find(p => p.id === currentPart) ? currentPart : design.parts[0].id);
}
function showPart(id) {
  currentPart = id; $$('.pi').forEach(el => { const on = el.dataset.part === id; el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); });
  const p = design.parts.find(q => q.id === id), sh = partSheet(p, design.meta);
  $('#sheet').innerHTML = toSVG(sh.ents); panZoom($('#sheet svg'));
  $('#sheet').setAttribute('aria-label', `Drawing sheet: ${p.name}. Use the DXF or SVG buttons to download it.`);
  $('#partInfo').innerHTML = `<b>${p.name}</b> · ${MATERIALS[p.mat]?.name ?? p.mat} · qty ${p.qty} · ${p.features.length} feature(s)`;
}
function panZoom(svg) {
  const vb0 = svg.getAttribute('viewBox').split(' ').map(Number); let vb = [...vb0];
  const set = () => svg.setAttribute('viewBox', vb.join(' '));
  svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); const k = e.deltaY > 0 ? 1.15 : 1 / 1.15; const mx = vb[0] + (e.clientX - r.left) / r.width * vb[2], my = vb[1] + (e.clientY - r.top) / r.height * vb[3]; vb = [mx - (mx - vb[0]) * k, my - (my - vb[1]) * k, vb[2] * k, vb[3] * k]; set(); }, { passive: false });
  let drag = null;
  svg.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY, [...vb]]; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => { if (!drag) return; const r = svg.getBoundingClientRect(); vb[0] = drag[2][0] - (e.clientX - drag[0]) / r.width * vb[2]; vb[1] = drag[2][1] - (e.clientY - drag[1]) / r.height * vb[3]; set(); });
  svg.addEventListener('pointerup', () => drag = null);
  svg.addEventListener('dblclick', () => { vb = [...vb0]; set(); });
}
function renderBOM() {
  let h = `<table class="bom"><tr><th>#</th><th>Part</th><th>ID</th><th>Qty</th><th>Material</th><th>Process</th><th>Key data</th><th>Notes</th></tr>`;
  design.parts.forEach((p, i) => { h += `<tr><td>${i + 1}</td><td>${p.name}</td><td><code>${p.id}</code></td><td>${p.qty}</td><td>${MATERIALS[p.mat]?.name ?? p.mat}</td><td>${MATERIALS[p.mat]?.proc ?? ''}</td><td>${(p.table ?? []).slice(0, 3).map(r => `${r[0]}: ${r[1]}`).join('<br>')}</td><td>${(p.notes ?? []).join('<br>')}</td></tr>`; });
  h += `</table><p class="hint">Standard items not drawn: M1.6 screws for the frame, retaining washers (e-clips) on shafts, return spring(s), lubricant (PTFE-filled light grease for plastics).</p>`;
  $('#bom').innerHTML = h;
}

// ------------------------------------------------------------------- exports
const download = (name, data, type = 'application/octet-stream') => { const b = data instanceof Blob ? data : new Blob([data], { type }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); };
const slug = s => s.replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
function bomCSV() { return 'Item,Part,ID,Qty,Material,Process\n' + design.parts.map((p, i) => [i + 1, p.name, p.id, p.qty, MATERIALS[p.mat]?.name ?? p.mat, MATERIALS[p.mat]?.proc ?? ''].map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'); }
function reportHTML() {
  const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${req.project} — calculation report</title><style>${css}</style></head><body class="standalone"><div class="report">${$('#report').innerHTML}<h3>Bill of materials</h3>${$('#bom').innerHTML}</div></body></html>`;
}
function exportPack() {
  const files = [], base = slug(req.project);
  for (const p of design.parts) { const sh = partSheet(p, design.meta); files.push({ name: `DXF/${p.id}.dxf`, data: toDXF(sh.ents, p.name) }, { name: `SVG/${p.id}.svg`, data: toSVG(sh.ents) }); }
  const all = allSheets(design.parts, design.meta);
  files.push({ name: `${base}_ALL_PARTS.dxf`, data: toDXF(all.ents, req.project) });
  files.push({ name: `${base}_BOM.csv`, data: bomCSV() }, { name: `${base}_calculation_report.html`, data: reportHTML() }, { name: `${base}_project.json`, data: JSON.stringify(req, null, 2) });
  if (viewer) files.push({ name: `${base}_assembly.stl`, data: new Uint8Array(viewer.exportSTL().buffer) });
  download(`${base}_drawing_pack.zip`, makeZip(files));
}

function mfgPlan() { return MFG_KEYS.filter(k => req['mfg_' + k]).map(k => ({ proc: MFG[k], mat: MFG[k].mats.includes(req['mat_' + k]) ? req['mat_' + k] : MFG[k].def })); }
async function exportMfg() {
  const plan = mfgPlan(), base = slug(req.project);
  if (!plan.length) { $('#announce').textContent = 'Tick at least one process under Manufacturing plan first.'; alert('Tick at least one process under “Manufacturing plan (3D files)” first.'); return; }
  const btns = [$('#mfgBtn'), $('#mfgBtn2')]; btns.forEach(b => { b.disabled = true; b.setAttribute('aria-busy', 'true'); }); $('#busy').textContent = 'Building 3D files…';
  try {
  const files = [];
  const bought = design.parts.filter(p => !isMadePart(p)).map(p => `${p.name} ×${p.qty}${p.table?.[0] ? ' — ' + p.table.slice(0, 2).map(r => r.join(' ')).join(', ') : ''}`);
  for (const p of design.parts.filter(isMadePart)) for (const f of p.features.filter(f => f.pin)) bought.push(`Steel pin for ${p.name} (${f.name ?? 'pin'}), length ${fmt(f.z1 - f.z0, 1)} mm — use a dowel pin / cut rod`);
  for (const { proc, mat } of plan) {
    const dir = `${proc.label.split(' ')[0].replace('/', '')}_${mat}`, items = [];
    for (const p of design.parts.filter(isMadePart)) {
      const file = `${p.id}_x${p.qty}.stl`;
      if (proc.key === 'mould') {
        const nom = await partSTL(p, 1, p.name), S = 1 + (proc.shrink[mat] ?? 1) / 100;
        files.push({ name: `${dir}/nominal/${file}`, data: nom.stl }, { name: `${dir}/cavity_scaled_${fmt((S - 1) * 100, 1)}pct/${file}`, data: (await partSTL(p, S, p.name)).stl });
        items.push({ file, qty: p.qty, vol: nom.vol, mass: nom.vol * MATERIALS[mat].rho / 1000 });
      } else {
        const c = compensatePart(p, proc, req.clearance), r = await partSTL(p, 1, p.name, c);
        files.push({ name: `${dir}/${file}`, data: r.stl });
        items.push({ file, qty: p.qty, vol: r.vol, mass: r.vol * MATERIALS[mat].rho / 1000 });
      }
    }
    files.push({ name: `${dir}/README_${proc.key}.txt`, data: mfgReadme(design, req, proc, mat, items, bought) });
    files.push({ name: `${dir}/parts_list.csv`, data: 'File,Qty,Volume_cm3,Mass_g_each\n' + items.map(i => [i.file, i.qty, (i.vol / 1000).toFixed(3), i.mass.toFixed(2)].join(',')).join('\n') });
  }
  download(`${base}_3D_print_and_mould_files.zip`, makeZip(files));
  $('#announce').textContent = `3D files ready: ${plan.length} process set${plan.length > 1 ? 's' : ''}.`;
  } finally { btns.forEach(b => { b.disabled = false; b.removeAttribute('aria-busy'); }); $('#busy').textContent = ''; }
}

// ------------------------------------------------------------------- 3D
let playing = false, rate = 2, last = 0;
function init3D() {
  if (viewer) return;
  viewer = new Viewer($('#v3d'));
  viewer.onFrame = () => {
    const now = performance.now(); const dt = last ? (now - last) / 1000 : 0; last = now;
    if (playing) { viewer.state.count += rate * Math.min(dt, 0.5); if (viewer.state.count > 10 ** design.summary.digits) viewer.state.count = 0; viewer.update(); updateReadout(); return true; }
    return false;
  };
  if (design) { viewer.setDesign(design); updateReadout(); }
}
function updateReadout() {
  if (!viewer || !design) return;
  const c = viewer.state.count, n = design.summary.digits, { pos } = design.kin(c);
  $('#cnt').value = Math.floor(c);
  $('#readout').innerHTML = pos.slice().reverse().map(p => { const d = ((p % 10) + 10) % 10; const f = d - Math.floor(d); return `<span title="${fmt(d, 2)}">${Math.floor(d)}<i style="height:${(f * 100).toFixed(0)}%"></i></span>`; }).join('');
}

// ------------------------------------------------------------------- persistence
function saveLocal() { try { localStorage.setItem('mcd_req', JSON.stringify(req)); } catch (e) { } }
function loadLocal() { try { const s = localStorage.getItem('mcd_req'); return s ? { ...DEFAULTS, ...JSON.parse(s) } : null; } catch (e) { return null; } }

// ------------------------------------------------------------------- wiring
function wire() {
  const tabs = $$('.tab');
  const select = (t, focus = false) => {
    tabs.forEach(x => { const on = x === t; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; });
    $$('.pane').forEach(p => { const on = p.id === t.dataset.pane; p.classList.toggle('on', on); p.hidden = !on; });
    if (focus) t.focus();
    if (t.dataset.pane === 'p3d') { init3D(); setTimeout(() => viewer.resize(), 30); }
  };
  tabs.forEach((t, i) => {
    t.onclick = () => select(t);
    t.onkeydown = e => {
      const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); select(tabs[(i + k + tabs.length) % tabs.length], true); }
      if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
      if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
    };
  });
  $('#runBtn').onclick = () => { schedule(30); if (innerWidth < 900) $('#mainContent').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  let undoTimer, prevReq = null;
  $('#resetBtn').onclick = () => {
    prevReq = { ...req }; req = { ...DEFAULTS }; buildForm(); schedule(30);
    $('#undoBar').classList.add('on'); clearTimeout(undoTimer); undoTimer = setTimeout(() => $('#undoBar').classList.remove('on'), 10000);
  };
  $('#undoBtn').onclick = () => { if (!prevReq) return; req = prevReq; prevReq = null; buildForm(); schedule(30); $('#undoBar').classList.remove('on'); $('#runBtn').focus(); };
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); schedule(30); }
    if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); $('#saveBtn').click(); }
  });
  $('#saveBtn').onclick = () => download(slug(req.project) + '.counter.json', JSON.stringify(req, null, 2), 'application/json');
  $('#loadBtn').onclick = () => $('#loadFile').click();
  $('#loadFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; req = { ...DEFAULTS, ...JSON.parse(await f.text()) }; buildForm(); run(); };
  $('#printBtn').onclick = () => { const w = window.open('', '_blank'); if (!w) { download(slug(req.project) + '_report.html', reportHTML(), 'text/html'); return; } w.document.write(reportHTML()); w.document.close(); setTimeout(() => w.print(), 400); };
  $('#packBtn').onclick = exportPack; $('#packBtn2').onclick = exportPack; $('#mfgBtn').onclick = exportMfg; $('#mfgBtn2').onclick = exportMfg;
  $('#dxfPart').onclick = () => { const p = design.parts.find(q => q.id === currentPart); download(`${p.id}.dxf`, toDXF(partSheet(p, design.meta).ents, p.name), 'application/dxf'); };
  $('#svgPart').onclick = () => { const p = design.parts.find(q => q.id === currentPart); download(`${p.id}.svg`, toSVG(partSheet(p, design.meta).ents), 'image/svg+xml'); };
  $('#dxfAll').onclick = () => download(slug(req.project) + '_ALL_PARTS.dxf', toDXF(allSheets(design.parts, design.meta).ents, req.project), 'application/dxf');
  $('#csvBtn').onclick = () => download(slug(req.project) + '_BOM.csv', bomCSV(), 'text/csv');
  $('#repBtn').onclick = () => download(slug(req.project) + '_calculation_report.html', reportHTML(), 'text/html');
  // 3D controls
  $('#explode').oninput = e => { viewer.setState({ explode: +e.target.value }); e.target.setAttribute('aria-valuetext', +e.target.value === 0 ? 'assembled' : `exploded ${Math.round(e.target.value / 1.6 * 100)} %`); };
  const setPlay = on => { playing = on; last = 0; $('#play').setAttribute('aria-pressed', on); $('#play span').textContent = on ? 'Pause' : 'Count'; viewer?.invalidate(); };
  $('#play').onclick = () => setPlay(!playing);
  $('#rate').onchange = e => rate = +e.target.value;
  $('#cnt').onchange = e => { viewer.state.count = Math.max(0, +e.target.value); viewer.update(); updateReadout(); };
  $('#rollover').onclick = () => { const n = design.summary.digits; viewer.state.count = 10 ** Math.min(n, 6) - 2.2; rate = 0.6; $('#rate').value = '0.6'; setPlay(true); viewer.update(); updateReadout(); };
  $('#step').onclick = () => { viewer.state.count = Math.floor(viewer.state.count) + 1; viewer.update(); updateReadout(); };
  $('#tFrame').onchange = e => viewer.setState({ showFrame: e.target.checked });
  $('#tCut').onchange = e => { $('#cutPosL').style.display = e.target.value === 'cross' ? '' : 'none'; viewer.setState({ cut: e.target.value }); };
  $('#cutPos').oninput = e => viewer.setState({ cutPos: +e.target.value });
  $('#tGlass').onchange = e => viewer.setState({ coverGlass: e.target.checked });
  $$('[data-view]').forEach(b => b.onclick = () => viewer.view(b.dataset.view));
  $('#stlAll').onclick = () => download(slug(req.project) + '_assembly.stl', viewer.exportSTL(), 'model/stl');
  $('#stlPart').onclick = () => { const id = currentPart ?? design.parts[0].id; download(`${id}.stl`, viewer.exportSTL(id), 'model/stl'); };
  $('#png').onclick = () => { const url = viewer.snapshot(); const a = document.createElement('a'); a.href = url; a.download = slug(req.project) + '_3d.png'; a.click(); };
}
buildForm(); wire(); run();
window.__mcd = { get design() { return design; }, get viewer() { return viewer; }, run, req: () => req, updateReadout };
