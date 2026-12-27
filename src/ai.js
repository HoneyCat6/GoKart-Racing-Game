// Computer drivers. They use the same kart physics and the same controls as the player.
import { clamp, lerp, mod, wrapAngle, sample, pointAt, rng } from './track.js';
import { maxSteer, HALF_W, WB } from './physics.js';

export function makeDriver(id, pace, seed) {
  const r = rng(seed * 977 + id * 131);
  return { pace: pace * (1 - r() * 0.055), nerve: 0.3 + r() * 0.7, wobble: r() * 100, freq: 0.05 + r() * 0.08, off: 0, want: 0, stuck: 0, react: r() * 0.25, mistake: 14 + r() * 60, lapse: 0, r };
}

const gap = (T, a, b) => { const g = mod(b.s - a.s + T.n / 2, T.n) - T.n / 2; return g * T.ds; };

export function drive(T, k, D, prof, karts, time, dt, mode) {
  const ctl = D.ctl || (D.ctl = { steer: 0, throttle: 0, brake: 0, boost: false, analog: true }), u = Math.max(k.u, 0);
  if (mode === 'pace') return follow(T, k, D, ctl, D.lane, k.pace || 11, true);

  // look around: who is ahead, who is alongside
  const lineHere = sample(T, T.line, k.s); let near = null, nearGap = 1e9, push = 0, left = -1e9, right = 1e9;
  for (const o of karts) {
    if (o === k || Math.abs(o.y - k.y) > 1.6) continue; const g = gap(T, k, o); if (g < -4 || g > 26) continue;
    const dd = o.d - k.d;
    if (g > 1.2 && g < nearGap && Math.abs(dd) < 1.9 && k.u - o.u > -1.5) { near = o; nearGap = g; }
    if (Math.abs(g) < 2.4) { if (dd > 0) right = Math.min(right, o.d - 1.42); else left = Math.max(left, o.d + 1.42); }
  }
  const hw = sample(T, T.hw, k.s) - 0.72;
  let hold = 1e9;
  if (near && !k.blue) {
    const closing = k.u - near.u, reach = 5 + closing * 1.4 + u * 0.25;
    if (nearGap < reach) {
      // pick the side with room, preferring the inside of the next corner
      const ahead = sample(T, T.k, k.s + 14 + u * 0.9), roomL = hw - near.d, roomR = hw + near.d, bias = clamp(ahead * 60, -1, 1) * 1.6 * D.nerve;
      const canL = roomL > 1.5, canR = roomR > 1.5; let side = 0;
      if (canL && (!canR || roomL + bias > roomR - bias)) side = 1; else if (canR) side = -1;
      if (D.side && nearGap < 5 && (D.side > 0 ? canL : canR)) side = D.side; D.side = side;
      if (side) D.want = near.d + side * 1.62 - sample(T, T.line, k.s + 6);
      const overlap = 1.4 - Math.abs(near.d - k.d); if (overlap > 0 && nearGap < 2.6 + closing * 0.55) hold = near.u + (nearGap - 2.3) * 1.2;
    }
  } else { D.want *= Math.exp(-dt * 0.9); D.side = 0; }
  if (k.blue) D.want = (lineHere > 0 ? -1 : 1) * 2.2;
  D.off += clamp(D.want - D.off, -3.4 * dt, 3.4 * dt);

  // small, slow variations so nobody is a machine, and an occasional missed braking point
  D.mistake -= dt; if (D.mistake < 0) { D.lapse = 0.7; D.mistake = 25 + D.r() * 90; } D.lapse = Math.max(0, D.lapse - dt);
  const wander = Math.sin(time * D.freq * 6.28 + D.wobble) * 0.3;
  const aim = sample(T, T.line, k.s + 3 + u * 0.3) + D.off + wander, lane = clamp(clamp(aim, left, Math.max(left, right)), -hw, hw);
  const offLine = Math.abs(k.d - lineHere), target = Math.min(hold, sample(T, prof, k.s + u * (0.05 - D.lapse * 0.09)) * D.pace * Math.sqrt(k.tyre) * (1 - Math.min(0.09, offLine * 0.012)) * (D.lapse ? 1.04 : 1));
  follow(T, k, D, ctl, lane, target, false);
  ctl.boost = !!k.cls.boost && k.charge > (D.boosting ? 0.03 : 0.7) && Math.abs(sample(T, T.lineK, k.s + 14)) < 0.012 && ctl.throttle > 0.9; D.boosting = ctl.boost;

  // stuck or facing the wrong way
  if (u < 1.5 && !k.held) D.stuck += dt; else D.stuck = Math.max(0, D.stuck - dt * 2);
  ctl.rescue = D.stuck > 2.2; if (ctl.rescue) D.stuck = 0;
  return ctl;
}

function follow(T, k, D, ctl, lane, target, straight) {
  const u = Math.max(k.u, 0), look = straight ? 7 : 2.3 + u * 0.3, p = pointAt(T, k.s + look / T.ds, 0), i = T, L = lane;
  const q = pointAt(T, k.s + look / T.ds, L), dx = q.x - k.x, dz = q.z - k.z, eta = wrapAngle(Math.atan2(dx, dz) - k.h), dist = Math.hypot(dx, dz);
  const curve = (2 * Math.sin(eta)) / dist, slipGain = 1 + u * u * 0.0011, want = Math.atan(WB * curve) * slipGain * 1.12 + (curve * u - k.r) * 0.035;
  ctl.steer = clamp(want / maxSteer(k), -1, 1);
  const e = target - u;
  ctl.throttle = e > 0 ? clamp(0.25 + e * 0.9, 0, 1) : e > -0.35 ? 0.2 : 0; ctl.brake = e < -0.35 ? clamp(-e * 0.6, 0.08, 1) : 0;
  // running out of road and still drifting towards the edge: lift
  const rel = wrapAngle(k.h - sample(T, T.h, Math.floor(k.s))), drift = Math.sign(k.d) * (k.u * Math.sin(rel) + k.v), spare = sample(T, T.hw, k.s) + 0.35 - Math.abs(k.d) - Math.max(0, drift) * 0.32;
  if (!straight && spare < 0 && u > 7 && Math.abs(k.d) < sample(T, T.hw, k.s) + 0.7) { ctl.throttle *= 0.25; ctl.steer = clamp(ctl.steer - Math.sign(k.d) * 0.25, -1, 1); }
  if (!straight && Math.abs(eta) > 1.3) { ctl.throttle = 0.45; ctl.brake = 0; }
  return ctl;
}
