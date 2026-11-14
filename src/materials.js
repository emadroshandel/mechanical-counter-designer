// Typical engineering values for small instrument mechanisms.  These are
// representative mid-range figures for design screening: always confirm with
// the supplier datasheet for the grade you actually buy.
//   rho  density [g/cm³]        E      Young's modulus [MPa]
//   sb   allowable bending stress for gear teeth at ~10^7 cycles, room temp [MPa]
//   mu   friction coefficient against steel (dry / lightly greased)
//   pv   limiting PV value for plain bearings [MPa·m/s]
//   alpha linear thermal expansion [1e-6/K]
export const MATERIALS = {
  POM:   { name: 'POM (acetal, e.g. Delrin 100)', rho: 1.41, E: 2900, sb: 28, mu: 0.20, pv: 0.10, alpha: 110, proc: 'Injection moulding / CNC', color: '#e9e4d6' },
  PA66:  { name: 'PA66 (nylon 6/6)', rho: 1.14, E: 2800, sb: 24, mu: 0.25, pv: 0.08, alpha: 90, proc: 'Injection moulding / CNC', color: '#f1ede3' },
  PA66GF:{ name: 'PA66-GF30 (glass filled)', rho: 1.36, E: 9000, sb: 45, mu: 0.30, pv: 0.12, alpha: 30, proc: 'Injection moulding', color: '#d9d4c7' },
  BRASS: { name: 'Brass CuZn39Pb3 (CW614N)', rho: 8.47, E: 97000, sb: 70, mu: 0.18, pv: 1.0, alpha: 20.9, proc: 'CNC / hobbing / stamping', color: '#c9a33b' },
  AL6061:{ name: 'Aluminium 6061-T6', rho: 2.70, E: 69000, sb: 60, mu: 0.33, pv: 0.4, alpha: 23.6, proc: 'CNC / wire EDM', color: '#b8bec6' },
  SPRING: { name: 'Music wire EN 10270-1 SH / ASTM A228', rho: 7.85, E: 203400, sb: 900, mu: 0.15, pv: 0, alpha: 12, proc: 'Spring coiling, stress-relieved', color: '#b9c2cc' },
  STEEL: { name: 'Steel C45 / AISI 1045', rho: 7.85, E: 206000, sb: 160, mu: 0.15, pv: 1.75, alpha: 11.5, proc: 'CNC / hobbing', color: '#8a9099' },
  SS303: { name: 'Stainless 303 (shafts, pins)', rho: 8.0, E: 193000, sb: 120, mu: 0.15, pv: 1.0, alpha: 17.3, proc: 'Turned / ground', color: '#9aa3ad' },
  PLA:   { name: 'PLA (FDM 3D print)', rho: 1.24, E: 3300, sb: 12, mu: 0.30, pv: 0.03, alpha: 68, proc: 'FDM 3D printing (0.1 mm layers)', color: '#7fb3d5' },
  PETG:  { name: 'PETG (FDM 3D print)', rho: 1.27, E: 2100, sb: 11, mu: 0.30, pv: 0.03, alpha: 60, proc: 'FDM 3D printing', color: '#82c4a5' },
  RESIN: { name: 'Tough resin (SLA 3D print)', rho: 1.18, E: 2400, sb: 14, mu: 0.30, pv: 0.03, alpha: 80, proc: 'SLA / MSLA 3D printing', color: '#c6a6d8' },
  ABS:   { name: 'ABS (FDM or moulded)', rho: 1.04, E: 2200, sb: 10, mu: 0.35, pv: 0.03, alpha: 90, proc: 'FDM 3D printing / injection moulding', color: '#e8e2d0' },
  ASA:   { name: 'ASA (FDM, UV-stable)', rho: 1.07, E: 2000, sb: 10, mu: 0.35, pv: 0.03, alpha: 95, proc: 'FDM 3D printing', color: '#d8d2c2' },
  PACF:  { name: 'PA-CF (carbon-filled nylon, FDM)', rho: 1.15, E: 5000, sb: 22, mu: 0.28, pv: 0.06, alpha: 40, proc: 'FDM 3D printing (hardened nozzle)', color: '#4a4f57' },
  PC:    { name: 'PC (polycarbonate)', rho: 1.20, E: 2350, sb: 20, mu: 0.35, pv: 0.04, alpha: 65, proc: 'Injection moulding', color: '#dfe6ea' },
  PA12:  { name: 'PA12 (SLS / MJF nylon)', rho: 1.01, E: 1700, sb: 16, mu: 0.28, pv: 0.05, alpha: 110, proc: 'SLS / MJF 3D printing', color: '#e4e1d9' },
  PA11:  { name: 'PA11 (SLS, tougher)', rho: 1.03, E: 1600, sb: 15, mu: 0.28, pv: 0.05, alpha: 110, proc: 'SLS 3D printing', color: '#e9e5dc' },
  PA12GF:{ name: 'PA12-GB (SLS glass-bead filled)', rho: 1.22, E: 3200, sb: 18, mu: 0.30, pv: 0.06, alpha: 60, proc: 'SLS 3D printing', color: '#d3d0c8' },
  RES_STD:{ name: 'Standard resin (SLA)', rho: 1.15, E: 2200, sb: 9, mu: 0.30, pv: 0.02, alpha: 80, proc: 'SLA / MSLA 3D printing', color: '#b8a8d0' },
  RES_ENG:{ name: 'Rigid engineering resin (SLA, glass-filled)', rho: 1.40, E: 4000, sb: 22, mu: 0.30, pv: 0.04, alpha: 45, proc: 'SLA 3D printing', color: '#d6d8dc' },
  ACRYLIC:{ name: 'PMMA (acrylic, laser cut)', rho: 1.19, E: 3200, sb: 15, mu: 0.40, pv: 0.02, alpha: 70, proc: 'Laser cutting', color: '#bfe3f2' },
};
export const SHAFT_MATERIAL = 'SS303';
export const STD_PINS = [0.5, 0.6, 0.8, 1.0, 1.2, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0];
export const pickPin = d => STD_PINS.reduce((b, v) => (Math.abs(v - d) < Math.abs(b - d) ? v : b), STD_PINS[0]);
export const pickPinBelow = d => [...STD_PINS].reverse().find(v => v <= d) ?? STD_PINS[0];
