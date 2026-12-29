// Touch steering, tested with a simulated person: looks ahead at the racing line, reacts 0.2 s late, and the thumb shakes a little.
// Each kart is driven with several "how hard do I push" habits, because everyone pushes differently. A run is clean with at most one trip off the track.
import { CLASSES, CIRCUITS } from '../src/data.js';
import { buildTrack, sample, pointAt, wrapAngle, clamp, rng } from '../src/track.js';
import * as P from '../src/physics.js';
import { Hands, HELP } from '../src/hands.js';

function lap(T, cls, habit, map, { shake = 4, pace = 0.86, seed = 1, hook, secs = 60 } = {}) {
  const k = P.makeKart(cls, 0), prof = P.speedProfile(T, cls), r = rng(seed), q = []; P.placeKart(T, k, T.n - 40, 0, 10); k.heat.fill(72); let px = 0, want = 0, wob = 0, off = 0, err = 0, n = 0, strikes = 0, out = false, dist = 0, last = k.s, rev = 0, sg = 0, throttle = 1, brake = 0;
  for (let i = 0; i < secs * 60; i++) {
    const look = 4 + k.u * 0.55, a = pointAt(T, k.s + look, sample(T, T.line, k.s + look)), eta = wrapAngle(Math.atan2(a.x - k.x, a.z - k.z) - k.h);
    if (i % 4 === 0) { const go = eta * habit; q.push([i + 12, clamp(go, -1, 1), sample(T, prof, k.s + k.u * 0.12) * pace]); wob += (r() - 0.5) * shake * 1.3 - wob * 0.25; }
    while (q.length && q[0][0] <= i) { const [, w, v] = q.shift(); want = w; throttle = k.u < v + 0.3 ? 1 : 0; brake = k.u > v + 0.8 ? clamp((k.u - v) * 0.5, 0, 1) : 0; }
    px += (want * map.reach - px) * 0.16; const steer = map.curve(clamp((px + wob) / map.reach, -1, 1)); let c = { steer, throttle, brake, boost: false, analog: true }; if (hook) c = hook(c, k, T, 1 / 60) || c;
    for (let j = 0; j < 4; j++) P.stepKart(T, k, c, P.STEP); const e = Math.abs(k.d - sample(T, T.line, k.s)); if (i > 240) { err += e * e; n++; const o = Math.abs(k.d) - 0.55 - T.hw[0] > 0; if (o) off++; if (out && !o && k.u > 7) strikes++; out = o; const g = Math.sign(k.steer - 0); if (Math.abs(k.steer) > 0.012 && g !== sg) { rev++; sg = g; } } let ds = k.s - last; if (ds < -T.n / 2) ds += T.n; if (ds > T.n / 2) ds -= T.n; dist += ds; last = k.s;
  } return { err: Math.sqrt(err / n), off: off / 60, strikes, rev: rev / secs * 10, speed: dist / secs * 3.6 };
}

const T = buildTrack(CIRCUITS[0]), flat = (v) => v; let bad = 0; const check = (ok, text) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) bad++; };
const score = (help, reach) => { let clean = 0, n = 0; for (const cls of CLASSES) for (const habit of [1, 1.6, 2.4, 3.4, 4.8]) { const h = new Hands(), r = lap(T, cls, habit, { reach, curve: flat }, { seed: 5, hook: (c, k, T, dt) => ({ ...c, steer: h.steer(c.steer, k, T, HELP[help], dt) }) }); n++; if (r.strikes <= 1) clean++; } return [clean, n]; };
for (const [help, reach, least] of [['light', 120, 16], ['medium', 120, 17], ['medium', 72, 17], ['strong', 120, 19]]) { const [c, n] = score(help, reach); check(c >= least, `${help} help, ${reach} points of travel: ${c} of ${n} runs clean`); }
// it must go along with a deliberate move, to the correct side, then settle again
for (const way of [-1, 1]) { const k = P.makeKart(CLASSES[2], 0), h = new Hands(), s0 = T.n - 70; P.placeKart(T, k, s0, 0, 20); k.heat.fill(75); let far = 0; for (let i = 0; i < 60; i++) { const steer = h.steer(i < 42 ? way * 0.5 : 0, k, T, HELP.medium, 1 / 60); for (let j = 0; j < 4; j++) P.stepKart(T, k, { steer, throttle: 0.6, brake: 0, analog: true }, P.STEP); far = way * k.d > way * far ? k.d : far; } check(way * far > 0.9, `push ${way > 0 ? 'left' : 'right'}: moved ${Math.abs(far).toFixed(1)} m ${far > 0 ? 'left' : 'right'}`); }
process.exit(bad ? 1 : 0);
