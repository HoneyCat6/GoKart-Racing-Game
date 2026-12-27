// Bench tests for the kart model: a flat, endless car park. Compares it with figures measured on real karts.
// node test/physics.mjs        (add 'raw' to print every number)
import { CLASSES } from '../src/data.js'; import { makeKart, stepKart, STEP, G } from '../src/physics.js';
const n = 4000, arr = (v) => new Float64Array(n).fill(v), flat = { def: { theme: 'lago' }, n, ds: 1, x: arr(0), z: Float64Array.from({ length: n }, (_, i) => i), y: arr(0), tx: arr(0), tz: arr(1), h: arr(0), k: arr(0), slope: arr(0), hw: arr(1e6), wallL: arr(1e6), wallR: arr(1e6), kerbL: arr(0), kerbR: arr(0), kerbW: 0.85, bridge: new Uint8Array(n), length: n };
const start = (cls, u, warm = true) => { const k = makeKart(cls, 0); Object.assign(k, { u, s: 2000, z: 2000, x: 0, assist: false }); if (k.w !== undefined) k.w = u / 0.14; if (warm && k.heat) k.heat.fill(80); while (k.gear < cls.gears.length - 1 && u * 3.6 > cls.gears[k.gear] * 0.9) k.gear++; return k; };
const run = (k, ctl, sec, see) => { for (let t = 0; t < sec; t += STEP) { k.s = 2000; k.z = 2000; k.x = 0; stepKart(flat, k, { steer: 0, throttle: 0, brake: 0, analog: true, ...(typeof ctl === 'function' ? ctl(t, k) : ctl) }, STEP); if (see && see(t, k)) return t; } return sec; };
export function bench(cls) {
  const o = {}; let k = start(cls, 0); k.assist = true; const goal = Math.min(100, cls.top * 0.9) / 3.6; o.sprint = run(k, { throttle: 1 }, 30, (t, q) => q.u >= goal); o.goal = goal * 3.6;
  k = start(cls, Math.min(cls.top * 0.85, 90) / 3.6); k.assist = true; { let d = 0, u0 = k.u; const t = run(k, { brake: 1 }, 6, (t, q) => q.u < 5); o.brakeG = (u0 - k.u) / t / G; }
  // steady cornering: hold the speed, add steering slowly, note the most it will hold
  for (const [name, v] of [['slow', 11], ['fast', 20]]) { if (v * 3.6 > cls.top) continue; k = start(cls, v); let best = 0, lift = 1, at = 0; run(k, (t, q) => ({ steer: Math.min(1, t / 6), throttle: Math.max(0, Math.min(1, (v - q.u) * 1.5 + 0.2)) }), 8, (t, q) => { if (q.u < v * 0.8 || Math.abs(q.v / q.u) > 0.45) return true; const a = Math.abs(q.ay) / G; if (t > 0.5 && a > best) { best = a; at = q.r; } if (q.load && q.load[2] < 5 && lift === 1) lift = a; }); o[name + 'G'] = best; o[name + 'Lift'] = lift === 1 ? null : lift; }
  return o;
}
if (process.argv[1].endsWith('physics.mjs')) {
  // measured or published for real karts (README has the sources); rental cornering has no source, so it is only printed
  const want = { club: { brakeG: [0.6, 0.9] }, volt: { brakeG: [0.6, 0.9] }, ok: { brakeG: [0.9, 1.1], slowG: [1.8, 2.3], slowLift: [1.4, 2.1] }, kz: { brakeG: [1.6, 1.9], slowG: [1.8, 2.3], slowLift: [1.4, 2.1], sprint: [2.9, 4] } }; let bad = 0;
  for (const c of CLASSES) { const b = bench(c), w = want[c.id]; const cell = (key, unit) => { const v = b[key], r = w[key]; const ok = !r || (v >= r[0] && v <= r[1]); if (!ok) bad++; return `${key} ${v == null ? '-' : v.toFixed(2)}${unit}${r ? ` (real ${r[0]}-${r[1]}) ${ok ? 'ok' : 'OFF'}` : ''}`; }; console.log(c.id.padEnd(5), `0-${b.goal.toFixed(0)}:`, cell('sprint', 's'), '|', cell('brakeG', 'g'), '|', cell('slowG', 'g'), '|', cell('fastG', 'g'), '| inside rear leaves the ground at', cell('slowLift', 'g')); }
  process.exit(bad ? 1 : 0);
}
