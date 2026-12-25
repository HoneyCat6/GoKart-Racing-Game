// Full races with nobody at the wheel. Usage: node test/sim.mjs [circuit] [class]
import { CLASSES, CIRCUITS } from '../src/data.js'; import { buildTrack } from '../src/track.js'; import { Race, qualify } from '../src/race.js'; import { STEP } from '../src/physics.js';
const [, , onlyC, onlyK] = process.argv; let bad = 0;
for (const c of CIRCUITS.filter((c) => !onlyC || c.id === onlyC)) { const track = buildTrack(c); for (const cls of CLASSES.filter((c) => !onlyK || c.id === onlyK)) {
  const ids = Array.from({ length: 12 }, (_, i) => i), q0 = performance.now(), q = qualify({ track, cls, pace: 0.92 }, ids.slice(1)), qms = performance.now() - q0;
  const r = new Race({ track, cls, mode: 'race', laps: 4, grid: ids.slice().reverse(), pace: 0.92, seed: 3 }); r.auto = true; const t0 = performance.now(); let i = 0, first = null, passes = 0, order = '', n = {};
  while (!r.over && i++ < 420 / STEP) { r.step({ steer: 0, throttle: 0, brake: 0 }); for (const e of r.events) n[e.type] = (n[e.type] || 0) + 1; r.events.length = 0; if (i % 240 === 0) { const o = r.order.map((e) => e.id).join(); if (order && o !== order) passes++; order = o; } if (r.cars.some((e) => Number.isNaN(e.k.x))) { console.log('NaN'); bad++; break; } }
  const res = r.results(), ok = r.over; if (!ok) bad++;
  console.log(c.id.padEnd(5), cls.id.padEnd(4), ok ? 'ok ' : 'NOT FINISHED', `sim ${((i * STEP) / ((performance.now() - t0) / 1000)).toFixed(0)}x realtime, quali ${qms.toFixed(0)}ms ${Math.min(...q.map((x) => x.best)).toFixed(1)}-${Math.max(...q.map((x) => x.best)).toFixed(1)}s |`, `win ${res[0].driver.code} ${res[0].time?.toFixed(1)} last +${res[11].gap?.toFixed(1) ?? res[11].down + ' lap'} | swaps ${passes}`, JSON.stringify(n));
} }
if (bad) { console.log(bad, 'problem(s)'); process.exit(1); }
