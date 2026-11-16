# Changelog

## 1.4.1 (2026-11-16)
Engineering audit of the drawings and the 3D assembly. Every part is now built as a real solid and placed with the design's own kinematics, and every pair of parts is checked for overlap through a stroke, a carry and a full roll-over. The problems this found are fixed:
- **Ratchet and pawls (push-button drive, all three topologies).** The pawls were drawn through the tooth they sat behind, and the tooth faces leaned the wrong way for a self-engaging pawl. The ratchet now has radial faces. Each pawl has a wedge nose seated in the root, with its end face flat on the tooth face and its underside clear of the tooth back. The pivot is placed so the line from contact to pivot makes the engagement angle γe with the face normal (tan γe > μ). The report states γe, the pivot position and the pawl swing.
- **Stroke kinematics.** At rest the drive pawl now sits the overtravel (6°) behind its tooth, the wheel starts to turn only after that free travel, and both pawls ride up the real tooth back (computed from the two outlines) before they drop in. A stroke that adds more than one count (e.g. 2 counts per press on a 5-tooth ratchet) now turns the wheel by the right amount in the animation.
- **Dial register.** The ratchet, driven gear or worm wheel on the units arbor was turned 90° from the drive that meshes with it. It is now phased correctly.
- **Spur input shaft.** The shaft ran through the units drum (drum counters) and through both plates with no hole (dial register), and the plate hole was the wrong size or missing. The shaft now starts at the pinion and leaves through the plate on the drive side, and that plate has the bearing hole. A one-piece pinion shaft is one part with its journals, no longer a gear plus a separate shaft.
- **Frame.** The side plate no longer rises into the return spring, the cover moves forward when the pawl needs the room, the holding pawl keeps clear of the button cap, the reset comb fits between the side plates, and the back plate of the dial register has the hole for the holding-pawl pin.
- **Stroke lever.** It now has the hole for its pressed drive pin, and small self-crossing loops in the outline of a cranked lever are removed.
- **Heart cam.** The notch could lie inside the hub tube, which flattened it and left the zero position undefined over about ±30°. The notch radius now stays outside the hub, and the report fails clearly when there is no room for a working cam (e.g. 6 or 8 Geneva slots).
- **Honest failures instead of silent bad geometry.** New checks: spur or worm stage that does not fit beside the units member at any standard module; ratchet with fewer than 4 teeth or teeth shallower than 0.5 mm; Geneva slots that run into the countershaft bore.
- **Print files.** With a worm drive, the digit band of the units wheel came out of the FDM, SLA and SLS files as a second loose body, and the worm-wheel arbor carried sliver cavities round its bore. Helical parts are now merged like every other part: one clean solid per part.
- **Drawings.** Plates are dimensioned by width × height with a table of hole positions (X, Y from the lower-left corner); they were given a meaningless "Ø max" before, and their side view was drawn at the wrong height. Table headings no longer overflow their box. DXF text keeps Greek letters, subscripts and symbols such as → and ≥ as readable ASCII.
- CITATION.cff: `cff-version` restored to 1.2.0 (it had been overwritten with the app version, which breaks GitHub's "Cite this repository").
- New `test/interference.mjs` (27 assemblies × 11 counter positions, run by `npm test`), and the STL test now requires exactly one body per part. Every exported DXF sheet was also read back and audited with ezdxf.

## 1.4.0 (2026-11-14)
- Manufacturing plan: tick any of injection moulding, FDM, SLA/MSLA and SLS/MJF, and pick a material for each (PLA, PETG, ABS, ASA, PA-CF; standard, tough or engineering resin; PA12, PA11, glass-bead PA12; POM, PA66, PA66-GF, ABS, PC).
- "3D files" download: one STL per made part for each ticked process, lying flat with the gear axis along z. Holes are enlarged and outer contours moved in to suit each process: tooth thinning adds the backlash the process needs, and running gaps are raised to the process value. Offsets use exact 2D booleans (Clipper2), and the features of each part are merged into one watertight solid (manifold-3d). Moulding sets contain the nominal part plus a cavity copy scaled by the material shrinkage.
- Each set has a README with the compensation applied, tolerance basis, printer or mould settings, a parts list with volume and mass, parts the design specifies in metal, and bought-in parts (shafts, pins, springs). A parts_list.csv is included.
- New report section "Manufacturing plan and print files": process tolerance table, and checks of gear module, smallest hole and thinnest wall against each process. Also checks the transfer-gear tooth safety factor re-evaluated in the chosen material.
- Drum wheels now have a hub tube that ties the gear, transfer segment, ring and web into one solid. Previously the gear only touched the drum at its tooth tips.
- New materials: ABS, ASA, PA-CF, PC, PA12, PA11, PA12-GB, standard resin, engineering resin. New design-basis process: SLS/MJF.
- Engineering audit of every part and module:
  - New report section "Shaft stiffness during a carry". It checks main shaft and pinion/countershaft deflection (≤ 0.1·m) and bending stress, with the carry impact passed through the tooth and shaft stiffnesses in series. If a check fails, it gives the shaft diameter needed.
  - New report section "Part durability audit". It finds the thinnest wall left round every hole of every made part.
  - New pin checks: Geneva roller-pin bending, push-button drive pin, and pawl pivot pins.
  - The worm now prefers a self-locking lead angle when it fits, and raises its diameter quotient so the worm root clears the input shaft (otherwise it is made as a one-piece worm shaft). It fails clearly when the ratio would need fewer than 17 wheel teeth.
  - When the root circle leaves too little wall round the shaft, the input pinion becomes a one-piece pinion shaft.
  - The ratchet undercut angle follows the material friction (tan γ > μ with margin), so PLA and PETG pawls stay engaged.
  - The wall round the transfer-pinion and countershaft bores, the heart-cam bore and the Geneva roller pin is raised to ≥ 0.6 mm.
  - The side plate is enlarged so the holding-pawl pin always has 1.5 mm of plate round it.
- `npm test` regression suite (75 designs, 296 manifold print solids) and a CI workflow that runs it on every push.

## 1.3.0 (2026-11-12)
- Spring-return push-button for the ratchet (stroke / tally) drive. The button now exists as real parts: a plunger stem with a rest-stop collar, a slotted yoke driven by a pin on the lever, a guide bushing, a button cap that hides the spring, a helical compression return spring, and two pawl torsion springs. All are in the BOM, drawings, DXF, 3D model and press animation.
- Lever geometry: the pin swings symmetrically about the horizontal, so travel is the chord 2·L·sin(θs/2) and the yoke slip is the sagitta. The lever is sized for about 6 mm travel and kept clear of the pinion shaft or countershaft. When a shaft blocks the sweep, the lever is cranked round it. The drive pawl and holding pawl are placed automatically away from other shafts. A 25-position interference scan checks the lever, pawls and yoke against every shaft and pin.
- Return-spring design (Shigley ch. 10 / EN 13906-1), searched over standard music-wire sizes: rate, Wahl factor, solid stress against Ssy, Gerber fatigue with Zimmerli data, clash allowance, buckling and surge frequency. Also reported: button force at the start and end of the press, and the anti-jamming check for the guide bushing.
- Pawl torsion springs: rate, bending stress with K_i, Gerber fatigue, and coil-diameter reduction on the pin.
- Drawings for purchased springs: side view, load–deflection diagram and spring data table. The torsion spring gets an end view.

## 1.2.1 (2026-11-09)
- A "?" help button beside every input opens a short explanation of what the parameter does in the design and what to base the value on (keyboard: Enter to open, Escape to close).

## 1.2.0 (2026-11-09)
- Design polish (Impeccable critique + polish, Emil Kowalski motion rules, Taste anti-slop principles): self-hosted IBM Plex Sans/Mono (numbers and measurements in Plex Mono with tabular figures); units shown inside every input; flat summary header instead of a decorative gradient banner; SVG status icons instead of text glyphs; readable 60–66 character line length in the report; balanced headings and no single-word stragglers; themed selection, caret, scrollbars and form accents.
- Interaction: press feedback on every button (scale 0.97, 140 ms custom ease-out), colour-only hover, busy state on "Design counter" with results dimming only when a run takes longer than 160 ms, Undo for "Defaults", clear error panel with a recovery action, Ctrl/⌘+Enter to re-run and Ctrl/⌘+S to save.

## 1.1.0 (2026-11-09)
- Accessibility: keyboard-operable tabs (arrow keys), part list as buttons, skip link, labelled and validated inputs with error messages, live announcements, WCAG AA contrast, minimum 12 px text; zero axe-core violations.
- Phone layout: no sideways scrolling at 390 px; form stacks above the results.
- 3D: render on demand (no GPU work while idle), geometry merging (56 → 26 draw calls), full GPU disposal on redesign (no memory growth), AgX tone mapping, real helical worm and helical worm-wheel teeth.
- Charts: colour-blind-safe palette, line styles, accessible names and "show data" tables.
- Search and sharing: description, Open Graph image, schema.org SoftwareApplication data, About & FAQ page, robots.txt, sitemap.xml, llms.txt.

## 1.0.0 (2026-11-09)
- First release: transfer-pinion, Geneva and dial-register topologies; input stages; calculation report; DXF/SVG drawings; 3D assembly; BOM; ZIP drawing pack.
