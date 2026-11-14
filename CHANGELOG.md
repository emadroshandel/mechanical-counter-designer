# Changelog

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
