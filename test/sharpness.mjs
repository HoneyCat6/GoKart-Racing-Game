// Plays frame times from different machines through the resolution controller. Screens only show a frame on a refresh,
// so work that takes 17 ms on a 60 Hz screen is seen as 33 ms.
import { Sharpness } from '../src/sharpness.js'; let bad = 0;
const run = (name, full, floor, cost, want, beat = 1 / 60, races = 4) => { const q = new Sharpness(full, floor); let changes = 0, late = 0, all = 0; for (let r = 0; r < races; r++) { q.race(beat); for (let t = 0; t < 90; ) { const work = t < 0.8 ? 0.1 : cost(q.now) * (0.93 + Math.random() * 0.14) * (Math.random() < 0.01 ? 2.5 : 1), dt = Math.ceil(work / beat - 1e-6) * beat; t += dt; if (r) { all++; if (dt > beat * 1.45) late++; } if (q.frame(dt)) changes++; } } const ok = want(q.now, changes, late / all); if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(36), `${q.now.ratio.toFixed(2)} of ${full} (floor ${floor})${q.now.rich ? '' : ', extras off'}, ${changes} changes, ${(late / all * 100).toFixed(1)}% late frames after the first race`); };
const px = (base, per) => (s) => (base + per * s.ratio ** 2) * (s.rich ? 1 : 0.88);
run('fast desktop', 1, 1, px(0.003, 0.004), (s, c) => s.ratio === 1 && s.rich && !c);
run('high-density laptop', 2, 1.5, px(0.003, 0.002), (s, c) => s.ratio === 2 && s.rich && !c);
run('fast phone in battery saver, 30 Hz', 2, 1.4, px(0.003, 0.002), (s, c) => s.ratio === 2 && s.rich && !c, 1 / 30);
run('phone slightly over budget at 60 Hz', 2, 1.4, px(0.005, 0.0034), (s, c, l) => s.ratio < 2 && s.ratio >= 1.4 && c < 9 && l < 0.08);
run('phone well over budget', 2, 1.4, px(0.007, 0.0052), (s, c) => s.ratio === 1.4 && c < 12);
run('120 Hz screen', 2, 1.5, px(0.003, 0.0012), (s, c) => s.ratio === 2 && s.rich && !c, 1 / 120);
process.exit(bad ? 1 : 0);
