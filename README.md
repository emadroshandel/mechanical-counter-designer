# Mechanical Counter Designer

**Free, open-source web app for designing mechanical counters: odometer (transfer-pinion) drum counters, Geneva-drive counters and utility-meter dial registers.** Enter the space you have and what the counter must do. It sizes every gear and part, explains the engineering theory step by step, draws each part as a **DXF**, and shows the assembly in an animated **3D exploded view** with **STL** export.

**[▶ Open the app](https://emadroshandel.github.io/mechanical-counter-designer/)** · runs in any modern browser · works offline · no sign-up · your data never leaves your computer

![3D exploded view of a 6-digit transfer-pinion odometer counter](docs/img/exploded-3d.png)

## What it does

| | |
|---|---|
| **Three counter topologies** | Transfer-pinion drum counter (classic odometer / Veeder-Root), Geneva-drive drum counter, and dial register (electricity, gas or water meter). All three are designed, scored and compared for your envelope. |
| **Manufacturing** | Tick moulding, FDM, SLA or SLS with a material and download tolerance-compensated, watertight STL files per process (moulding: nominal + shrink-scaled cavity), with print or mould settings and manufacturability checks. |
| **Drive options** | Direct shaft, spur-gear reduction, worm drive (self-locking check), spring-return push-button ratchet for stroke and tally counters (plunger, return spring and pawl springs all designed). Optional heart-cam zero reset. |
| **Durability audit** | Shaft deflection and stress during a carry, pin bending, spring fatigue, and the wall left round every hole of every part. A weak or unbuildable feature is flagged with the fix. |
| **Calculations with theory** | Every step shows the governing equations, figures and pass/warn/fail checks, with references to Uicker, Norton, Shigley, ISO 21771 and the original patents. |
| **Verified geometry** | Involute gears with profile shift; locking ring and slot synthesised from the swept pinion envelope; full-revolution interference scans for the pinion, Geneva and worm meshes. |
| **2D drawings** | DXF R12 at 1:1 in mm for every part, with views, dimensions, gear data, digit-band and dial artwork, and a title block. Opens in AutoCAD, FreeCAD, LibreCAD, SolidWorks, Fusion 360 and laser-cutter software. |
| **3D** | Assembly, explode slider, counting and button-press animation, "watch roll-over" demo, cross-sections, STL export. |
| **Exports** | Bill of materials (CSV), printable calculation report (HTML/PDF), a ZIP drawing pack, and a ZIP of print/mould-ready STL files per manufacturing process. |

## Screenshots

| Overview and topology comparison | Calculations and theory |
|---|---|
| ![Overview with topology comparison](docs/img/overview.png) | ![Calculation report with locking-ring figure](docs/img/calculations.png) |
| **2D part drawing (DXF)** | **Dial register (meter style)** |
| ![Transfer pinion drawing sheet](docs/img/drawings.png) | ![Dial register with alternating dials](docs/img/dial-register.png) |
| **Spring-return push-button stroke counter** | **Manufacturing plan and print files** |
| ![Push-button ratchet drive with return spring](docs/img/push-button.png) | ![Manufacturing plan with process checks](docs/img/manufacturing.png) |

## Who it is for

Mechanical and instrumentation engineers, product designers, teachers and students of machine design and theory of mechanisms, and makers building 3D-printed or laser-cut counters: revolution counters, odometers, stroke counters, tally counters, flow-meter registers and totalisers.

## How to use

1. Enter the number of digits and the available length × height × depth.
2. Choose the drive, the counts per input revolution or stroke, the maximum speed, the materials and the manufacturing process.
3. Read the **Overview**, study **Calculations & theory**, download drawings from **Parts & 2D drawings**, and explore the **3D assembly**.
4. Click **Drawing pack** to download every DXF, SVG, the BOM, the report and an STL in one ZIP.
5. Tick the processes under **Manufacturing plan (3D files)** and click **3D files** for print- or mould-ready STL files with the right tolerances.

## Engineering theory covered

- Involute spur gears: undercut limit z<sub>min</sub> = 2/sin²α, profile shift, working pressure angle, centre distance, tip topping, contact ratio
- Transfer-pinion counters: 2/20 indexing ratio, locking-ring and slot synthesis, lock play, interference scan
- Geneva mechanism: position, velocity and acceleration laws (Uicker et al., §9.14), entry jerk, slot and locking-disc geometry
- Lewis bending stress with the Barth velocity factor, carry-impact model and speed limit
- Worm drives (lead angle, efficiency, self-locking), ratchet undercut condition, heart-cam reset
- Helical compression return spring (rate, Wahl stress, Gerber fatigue, buckling, surge) and pawl torsion springs; button force
- Shaft stiffness and strength during a carry (series tooth/shaft stiffness), roller- and pawl-pin bending, wall thickness round holes
- Process tolerances: hole and contour compensation, running clearance, mould shrinkage, minimum module, hole and wall per process
- Digit legibility by visual angle, plain-bearing PV, ISO fits, component life

## Run locally or build from source

Download `dist/MechanicalCounterDesigner.html` from a release, or `index.html` from this repository, and double-click it. It is a single self-contained file.

```bash
npm install
npm test         # 75 designs + 296 print solids (calculations, kinematics, DXF, manifold STL), then 27 assemblies checked for part-to-part interference
node build.mjs   # writes index.html and dist/MechanicalCounterDesigner.html
```

Source code lives in `src/` as plain ES modules (geometry kernel, gear generator, three topologies, DXF writer, three.js viewer, UI).

## Accessibility

Keyboard-operable throughout (arrow-key tabs, skip link, visible focus), labelled and validated inputs, live announcements, WCAG 2.2 AA contrast, charts with text alternatives, phone layout without sideways scrolling. Tested with axe-core (0 violations) and Playwright.

## Cite

If this tool helps your research or teaching, please cite it (see `CITATION.cff`):

> Roshandel, E. (2026). *Mechanical Counter Designer* (v1.4.1) [Computer software]. https://github.com/emadroshandel/mechanical-counter-designer

## Acknowledgements

Designed and built by Emad Roshandel together with [Claude](https://claude.ai) (Anthropic), which wrote much of the code, calculations and tests.

## Licence

MIT © 2026 Emad Roshandel. Includes IBM Plex Sans and IBM Plex Mono (SIL Open Font License 1.1), three.js (MIT) and manifold-3d (Apache-2.0). Material data are typical screening values; verify them with your supplier before production.
