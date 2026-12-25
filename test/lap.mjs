import { CLASSES, CIRCUITS } from '../src/data.js'; import { buildTrack, sample } from '../src/track.js'; import { makeKart, placeKart, stepKart, speedProfile, STEP } from '../src/physics.js'; import { makeDriver, drive } from '../src/ai.js';
const only = process.argv[3];
for (const c of CIRCUITS.filter((c) => !process.argv[2] || c.id === process.argv[2])) { const T = buildTrack(c); for (const cls of CLASSES) { if (only && only !== cls.id) continue;
  const prof = speedProfile(T, cls), ideal = prof.reduce((a, v, i) => a + T.lineDs[i] / v, 0), out = [];
  for (const pace of [0.83, 0.95, 0.99]) { const k = makeKart(cls, 1); placeKart(T, k, T.n - 40, 0, 8); const D = makeDriver(1, pace, 5); D.pace = pace; D.mistake = 1e9;
    let t = 0, last = k.s, laps = 0, t0 = 0, best = 1e9, vmax = 0, vmin = 99, maxd = 0, off = 0, res = 0, aymax = 0, walls = 0;
    while (laps < 2 && t < 400) { const ctl = drive(T, k, D, prof, [k], t, STEP * 2); if (ctl.rescue) { res++; placeKart(T, k, k.s, 0, 3); } for (let j = 0; j < 2; j++) stepKart(T, k, ctl, STEP); t += STEP * 2; if (last > T.n * 0.8 && k.s < T.n * 0.2) { laps++; if (laps > 1) best = Math.min(best, t - t0); t0 = t; } last = k.s; if (laps) { vmax = Math.max(vmax, k.u); vmin = Math.min(vmin, k.u); off += k.off; aymax = Math.max(aymax, Math.abs(k.ay)); if (k.hit) { walls++; k.hit = null; } } }
    out.push(`${pace}: ${best.toFixed(2)}s ${(vmin * 3.6).toFixed(0)}-${(vmax * 3.6).toFixed(0)}km/h ${(aymax / 9.81).toFixed(1)}g off${(off * STEP * 2).toFixed(1)}s r${res} w${walls}`); }
  console.log(c.id, cls.id, 'ideal', ideal.toFixed(1), '|', out.join(' | ')); } }
