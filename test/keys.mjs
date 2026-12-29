// Can a person with a keyboard drive this? A bot that only knows full left / full right / nothing,
// decides ten times a second and acts 130 ms late.
import { CLASSES, CIRCUITS } from '../src/data.js'; import { buildTrack } from '../src/track.js'; import { makeKart, placeKart, stepKart, speedProfile, STEP } from '../src/physics.js'; import { makeDriver, drive } from '../src/ai.js';
export function keyLap(c, cls, pace, assist, laps = 2) {
  const T = buildTrack(c), prof = speedProfile(T, cls), k = makeKart(cls, 0); k.assist = assist; placeKart(T, k, T.n - 40, 0, 8); const D = makeDriver(1, pace, 5); D.pace = pace; D.mistake = 1e9;
  const queue = []; let act = { steer: 0, throttle: 1, brake: 0, boost: false, analog: false, tap: true }, t = 0, last = k.s, n = 0, t0 = 0, best = 1e9, off = 0, walls = 0, spins = 0, next = 0, nose = 0;
  while (n < laps && t < 400) {
    if (t >= next) { next += 0.1; const c = drive(T, k, D, prof, [k], t, 0.1); queue.push([t + 0.13, { steer: Math.abs(c.steer) < 0.28 ? 0 : Math.sign(c.steer), throttle: c.throttle > 0.3 ? 1 : 0, brake: c.brake > 0.25 ? 1 : 0, boost: false, analog: false, tap: true }]); if (c.rescue) placeKart(T, k, k.s, 0, 3); }
    while (queue.length && queue[0][0] <= t) act = queue.shift()[1];
    stepKart(T, k, act, STEP); t += STEP; if (last > T.n * 0.8 && k.s < T.n * 0.2) { n++; if (n > 1) best = Math.min(best, t - t0); t0 = t; } last = k.s; off += k.off * STEP; if (k.hit) { if (k.hit.power > 2) walls++; k.hit = null; }
    const away = Math.abs(((k.h - T.h[Math.floor(k.s)] + 9.4248) % 6.2832) - 3.1416) > 1.2; if (away && !nose) spins++; nose = away;
  }
  return { best, off, walls, spins };
}
if (process.argv[1].endsWith('keys.mjs')) for (const c of CIRCUITS.filter((c) => !process.argv[2] || c.id === process.argv[2])) for (const cls of CLASSES.filter((c) => !process.argv[3] || c.id === process.argv[3])) console.log(c.id, cls.id, [0.8, 0.92].map((p) => [true, false].map((a) => { const r = keyLap(c, cls, p, a); return `${p}${a ? '+aid' : ' raw'} ${r.best.toFixed(1)}s off${r.off.toFixed(1)} w${r.walls} spin${r.spins}`; }).join(', ')).join(' | '));
