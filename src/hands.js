// Between a person's thumb (or gamepad stick) and the steering wheel. Rivals do not use this.
//   - small movements do little and big ones do a lot, so holding a line does not take a surgeon
//   - steering help: a feel for the road. It follows the bend and settles the kart on the racing line. Pushing across moves
//     the lane it aims for, so it goes along with you when you pull out to pass
import { clamp, lerp, sample, wrapAngle } from './track.js';
import { maxSteer, G, WB } from './physics.js';

export const REACH = 120; // points of thumb travel from straight ahead to full lock
export const HELP = { off: 0, light: 0.4, medium: 0.65, strong: 0.9 };
export const curve = (v) => { const a = Math.min(1, Math.abs(v)); return Math.sign(v) * a * (0.25 + 0.75 * a * a); };

export class Hands {
  constructor() { this.reset(); }
  reset() { this.wheel = 0; this.lane = null; this.guide = 0; this.press = 0; }
  // raw: -1..1 as moved by the thumb, left positive. Returns the steering the kart should use, -1..1 of its own range
  // opt.lane: hold this distance from the centre in place of the racing line (rolling starts)   opt.room: [right, left] limits set by karts alongside
  // opt.keys: raw comes from key presses, so ease it in the way a hand would
  // opt.bow: with help off, how gently the first movements act (1 = evenly)
  steer(raw, k, T, help, dt, { lane = null, room = null, keys = false, bow = 1.25 } = {}) {
    if (!help) { this.lane = null; this.guide = 0; this.wheel = Math.sign(raw) * Math.min(1, Math.abs(raw)) ** bow * maxSteer(k); return clamp(this.wheel / maxSteer(k), -1, 1); }
    if (keys) { this.press += clamp(raw - this.press, -dt * (raw ? 3.4 : 7), dt * (raw ? 3.4 : 7)); raw = this.press * 0.85; }
    const goal = (s) => (lane == null ? sample(T, T.line, s) : lane), bendAt = (s) => sample(T, lane == null ? T.lineK : T.k, s);
    const u = Math.max(k.u, 0), fast = clamp(u / 28, 0, 1), v = curve(raw), grip = k.cls.grip * k.grip * G, w = Math.max(u, 3.2), full = Math.min(0.42, Math.atan((WB * grip * 0.9) / (w * w)) + lerp(0.075, 0.05, fast)); // full lock stops just short of sliding the front
    let target = v * full;
    if (u > 3) {
      const mine = Math.abs(raw), i = Math.floor(k.s), edge = Math.max(0.5, T.hw[i] - 0.75), side = raw * (0.5 + 0.5 * mine) * 3.5; // pushing the thumb across moves the lane you are aiming for, up to 3.5 metres a second
      if (this.lane == null) this.lane = k.d; this.lane += side * dt; if (mine < 0.12) this.lane += (goal(k.s + u * 0.4) - this.lane) * Math.min(1, dt * 1.8); // hands still: drift back to the racing line
      this.lane = clamp(this.lane, Math.max(-edge, k.d - 2.6), Math.min(edge, k.d + 2.6)); if (room) this.lane = clamp(this.lane, Math.min(room[0], k.d), Math.max(room[1], k.d));
      const bend = bendAt(k.s + 1 + u * 0.16), road = T.h[i] + (mine < 0.12 ? (goal(k.s + 3) - goal(k.s - 1)) / 4 : 0), follow = Math.atan(WB * bend) * (1 + u * u * 0.0011);
      const across = clamp(side + (this.lane - k.d) * 2, -5, 5), turn = wrapAngle(road + Math.atan(across / Math.max(u, 7)) - k.h) * 1.6, steady = (bend * u - k.r) * 0.12;
      this.guide += (clamp(follow + turn + steady, -full, full) - this.guide) * Math.min(1, dt * 16); target += this.guide * help * (1 - 0.5 * mine * mine);
    } else { this.lane = null; this.guide = 0; }
    target = clamp(target, -full, full);
    // the wheel itself stays quick: a slow one sounds calmer but makes people overcorrect
    const quick = lerp(6, 3, fast), soft = 1 - Math.exp(-dt * lerp(40, 30, fast)); this.wheel += clamp((target - this.wheel) * soft, -quick * dt, quick * dt);
    return clamp(this.wheel / maxSteer(k), -1, 1);
  }
}
