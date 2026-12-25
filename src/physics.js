// Kart dynamics: a bicycle model with load transfer and combined grip, plus the thing that
// makes a kart a kart. The rear axle is solid, so both rear wheels turn together and fight
// any turn until cornering load and steering lift the inside rear wheel off the road.
import { clamp, lerp, mod, wrapAngle, locate, sample, surfaceAt, pointAt } from './track.js';

export const G = 9.81, STEP = 1 / 240;
const WB = 1.05, CG_F = 0.6, CG_R = 0.45, CG_H = 0.24, REAR_TRACK = 1.15, WHEEL_R = 0.139;
export const HALF_W = 0.66;
const PEAK_SLIP = 0.12, TB = 2.32 / PEAK_SLIP, TC = 1.35;
const tyre = (a) => Math.sin(TC * Math.atan(TB * a));

// Engine torque relative to peak, x = revs / limit
const TORQUE = {
  four: (x) => 0.72 + 0.56 * x - 0.4 * x * x,
  two: (x) => (x < 0.3 ? 0.42 : x < 0.66 ? lerp(0.42, 1, (x - 0.3) / 0.36) : 1 - 1.05 * (x - 0.66) ** 2 * 2),
  electric: (x) => (x < 0.55 ? 1 : 0.55 / x),
};

export function makeKart(cls, id) {
  const v = cls.top / 3.6, x = 0.86, peak = (cls.power * 1000) / (x * v * TORQUE[cls.torque](x));
  return {
    id, cls, peakForce: peak, topV: v,
    x: 0, y: 0, z: 0, h: 0, u: 0, v: 0, r: 0, steer: 0, ax: 0, ay: 0,
    s: 0, d: 0, gear: 0, shift: 0, rpm: cls.idle, throttle: 0, brake: 0, lift: 0, slideF: 0, slideR: 0, lock: 0, spin: 0,
    surfL: 'road', surfR: 'road', off: 0, charge: 1, boosting: false, draft: 0, grip: 1, launch: 0,
    fairing: 1, hit: null, wall: 0, auto: true, assist: true, held: false, pace: 0, mass: cls.mass, inertia: cls.mass * 0.27,
  };
}

export function placeKart(T, k, s, d, speed = 0) {
  const p = pointAt(T, s, d);
  Object.assign(k, { x: p.x, z: p.z, y: p.y, h: p.h, s: mod(s, T.n), d, u: speed, v: 0, r: 0, ax: 0, ay: 0, steer: 0, gear: 0, spin: 0, lock: 0, lift: 0 });
  if (k.auto) while (k.gear < k.cls.gears.length - 1 && speed * 3.6 > k.cls.gears[k.gear] * 0.9) k.gear++;
}

// Largest useful steering angle at this speed: cornering at the grip limit plus the slip to get there.
export function maxSteer(k, u = k.u) {
  const v = Math.max(u, 3.2), a = k.cls.grip * k.grip * G;
  return Math.min(0.42, Math.atan((WB * a * 0.95) / (v * v)) + PEAK_SLIP * 0.72);
}

const GRIP = { road: 1, kerb: 0.93, off: 0.5 }, DRAG = { road: 0, kerb: 0.25, off: 1.9 };

export function stepKart(T, k, ctl, dt) {
  const c = k.cls, m = k.mass, speed = Math.hypot(k.u, k.v), u = k.u;

  // surface under each side of the kart
  const cosRel = Math.cos(k.h - sample(T, T.h, Math.floor(k.s))), side = HALF_W * 0.9 * Math.abs(cosRel);
  k.surfL = surfaceAt(T, k.s, k.d + side); k.surfR = surfaceAt(T, k.s, k.d - side);
  const quay = T.def.theme === 'quay', gs = (n) => (n === 'off' && quay ? 0.78 : GRIP[n]), dr = (n) => (n === 'off' && quay ? 0.5 : DRAG[n]);
  const mu = c.grip * k.grip * (gs(k.surfL) + gs(k.surfR)) / 2;
  k.off = (k.surfL === 'off' ? 0.5 : 0) + (k.surfR === 'off' ? 0.5 : 0);

  // steering: quick hands, quicker when straightening or catching a slide
  let target = clamp(ctl.steer, -1, 1) * maxSteer(k);
  if (k.assist && u > 4) { const slip = Math.atan2(k.v - CG_R * k.r, u); if (Math.abs(slip) > 0.13) target += clamp(slip - Math.sign(slip) * 0.13, -0.3, 0.3) * 0.9; }
  const rate = (ctl.analog ? 5 : lerp(2.2, 0.9, clamp(u / 26, 0, 1))) * (Math.sign(target - k.steer) !== Math.sign(k.steer) || Math.abs(target) < 0.01 ? 2 : 1);
  k.steer += clamp(target - k.steer, -rate * dt, rate * dt);

  // load on each axle
  const W = m * G, shift = clamp((m * k.ax * CG_H) / WB, -W * 0.33, W * 0.36);
  const Ff = W * (CG_R / WB) - shift, Fr = W * (CG_F / WB) + shift;

  // drive
  k.throttle = ctl.throttle; k.brake = ctl.brake;
  let drive = 0; const top = c.gears[k.gear] / 3.6; let rev = Math.max(0, u) / top;
  if (k.shift > 0) k.shift -= dt;
  if (k.auto && c.gears.length > 1 && k.shift <= 0) {
    if (rev > 0.985 && k.gear < c.gears.length - 1) { k.gear++; k.shift = 0.075; k.shifted = 1; }
    else if (k.gear > 0 && u * 3.6 < c.gears[k.gear - 1] * (ctl.brake > 0.1 ? 0.88 : 0.72)) { k.gear--; k.shift = 0.05; k.shifted = -1; }
  }
  const clutch = c.torque === 'electric' ? 0 : c.torque === 'four' ? 0.38 : k.gear ? 0.3 : 0.5, x = Math.max(rev, clutch * ctl.throttle);
  k.boosting = !!(c.boost && ctl.boost && k.charge > 0.02 && ctl.throttle > 0.1);
  if (c.boost) k.charge = clamp(k.charge + (k.boosting ? -dt / c.boost.time : dt / c.boost.refill), 0, 1);
  if (!k.held && k.shift <= 0 && ctl.throttle > 0) {
    const F = k.peakForce * (c.gears[c.gears.length - 1] / c.gears[k.gear]) * TORQUE[c.torque](Math.min(x, 1.05));
    const limit = k.boosting ? c.boost.top / c.gears[0] : 1.0 + 0.03 * k.draft;
    drive = F * ctl.throttle * clamp((limit * 1.012 - rev) * 40, 0, 1);
    if (k.boosting) drive += (c.boost.power * 1000) / Math.max(u, 6) * clamp((limit - rev) * 25, 0, 1);
    if (k.launch) { drive *= k.launch > 0 ? 1.18 : 0.62; }
  }
  const engineBrake = ctl.throttle < 0.05 && u > 1 ? k.peakForce * 0.16 * Math.min(rev, 1.2) : 0;
  const wantRpm = c.idle + (c.maxRpm - c.idle) * clamp(k.held ? ctl.throttle * 0.75 : Math.max(x, c.idle ? 0 : rev) + (k.spin ? 0.12 : 0), 0, 1.03);
  k.rpm += (wantRpm - k.rpm) * Math.min(1, dt * (k.held ? 7 : 24));

  // brakes, then share the rear tyre between slowing and cornering
  const dir = u > 0.15 ? 1 : u < -0.15 ? -1 : 0, bf = c.brake * W * ctl.brake;
  let xf = -dir * bf * c.frontBrake, xr = drive - dir * (bf * (1 - c.frontBrake) + engineBrake);
  if (ctl.reverse && u < 0.5) { xr = -W * 0.22 * clamp((u + 3.2) * 2, 0, 1); }
  const capF = mu * Ff, capR = mu * Fr * (k.assist ? 1.05 : 1.02); k.lock = 0; k.spin = 0;
  const af = k.steer - Math.atan2(k.v + CG_F * k.r, Math.max(Math.abs(u), 0.6)) * (u < 0 ? -1 : 1), ar = -Math.atan2(k.v - CG_R * k.r, Math.max(Math.abs(u), 0.6));
  xf = clamp(xf, -capF * 0.9, capF * 0.9);
  // the driving aid keeps enough rear grip in hand to follow the steering
  const need = Math.min(0.96, Math.abs(ar) / PEAK_SLIP), room = k.assist ? Math.max(0.22, Math.sqrt(1 - need * need)) : 1;
  if (Math.abs(xr) > capR * room) { if (!k.assist && Math.abs(xr) > capR) { if (xr < 0) k.lock = 1; else k.spin = 1; } xr = Math.sign(xr) * capR * (k.lock || k.spin ? 0.93 : room); }
  const latR = Math.sqrt(Math.max(0.12, 1 - (xr / capR) ** 2)), latF = Math.sqrt(Math.max(0.15, 1 - (xf / capF) ** 2));
  const yf = capF * latF * tyre(af), yr = capR * latR * tyre(ar);
  k.slideF = Math.max(0, Math.abs(af) - PEAK_SLIP * 1.15) * Math.min(1, speed / 6); k.slideR = Math.max(0, Math.abs(ar) - PEAK_SLIP * 1.15) * Math.min(1, speed / 6);

  // inside rear wheel: lifts with cornering load and steering angle
  const wantLift = clamp((Math.abs(k.ay) / (c.grip * G)) * 0.85 + Math.abs(k.steer) * 1.1 - 0.12, 0, 1);
  k.lift += (wantLift - k.lift) * Math.min(1, dt * 14);
  const scrub = clamp((k.r * REAR_TRACK) / 2 / Math.max(Math.abs(u), 1) / 0.05, -1, 1), axle = -scrub * capR * (REAR_TRACK / 2) * 0.3 * (1 - k.lift);

  // everything else that slows a kart down
  const cd = 0.43 * (1 - 0.34 * k.draft) * (k.fairing > 0.5 ? 1 : 1.12), drag = cd * u * Math.abs(u) + W * 0.018 * dir + (dr(k.surfL) + dr(k.surfR)) / 2 * m * clamp(u / 3, -1, 1) * (0.6 + Math.min(1.2, speed / 22));
  const climb = sample(T, T.slope, k.s) * W * cosRel;

  const cs = Math.cos(k.steer), sn = Math.sin(k.steer);
  let ax = (xr + xf * cs - yf * sn - drag - climb) / m, ay = (yr + yf * cs + xf * sn) / m;
  if (k.held) { ax = -k.u * 20; }
  let rAcc = (CG_F * (yf * cs + xf * sn) - CG_R * yr + axle) / k.inertia;
  // stability: resist turning faster than the steering and the tyres can justify
  if (u > 3) {
    const fair = Math.min(Math.abs((u * Math.tan(k.steer)) / WB), (mu * G * 1.04) / u) * Math.sign(k.steer), extra = k.r - fair, beta = Math.atan2(k.v, u);
    const tail = Math.sign(extra) === Math.sign(k.r) || Math.sign(k.r) !== Math.sign(k.steer) ? extra : 0;
    rAcc -= tail * (k.assist ? 13 : 3.5); const wide = Math.abs(beta) - (k.assist ? 0.1 : 0.24); if (wide > 0) rAcc += Math.sign(beta) * wide * (k.assist ? 60 : 26);
  }
  k.ax += (clamp(ax, -30, 30) - k.ax) * Math.min(1, dt * 22); k.ay += (ay - k.ay) * Math.min(1, dt * 22);
  k.u += (ax + k.v * k.r) * dt; k.v += (ay - k.u * k.r) * dt; k.r += rAcc * dt;
  if (dir && Math.sign(k.u) === -dir && !drive && !ctl.reverse) k.u = 0;

  // below walking pace tyre slip is meaningless, so roll along the steering arc instead
  const w = clamp((Math.abs(k.u) - 2.5) / 3.5, 0, 1);
  if (w < 1) { const rk = (k.u * Math.tan(k.steer)) / WB; k.r = lerp(rk, k.r, Math.max(w, 1 - dt * 40)); k.v = lerp(rk * CG_R, k.v, Math.max(w, 1 - dt * 40)); }

  if (k.pace) { k.u += (k.pace - k.u) * Math.min(1, dt * 5); }
  k.h = wrapAngle(k.h + k.r * dt);
  const sh = Math.sin(k.h), ch = Math.cos(k.h);
  k.x += (sh * k.u + ch * k.v) * dt; k.z += (ch * k.u - sh * k.v) * dt;
  const q = locate(T, k.x, k.z, k.s); k.s = q.s; k.d = q.d;
  hitWalls(T, k);
  k.y = sample(T, T.y, k.s);
}

function hitWalls(T, k) {
  const i = mod(Math.round(k.s), T.n), L = T.wallL[i] - HALF_W, R = -(T.wallR[i] - HALF_W); k.wall = Math.max(0, k.wall - 0.02);
  const over = k.d > L ? k.d - L : k.d < R ? k.d - R : 0; if (!over) return;
  const nx = T.tz[i] * Math.sign(over), nz = -T.tx[i] * Math.sign(over); // outward
  k.x -= nx * Math.abs(over); k.z -= nz * Math.abs(over); k.d -= over;
  const sh = Math.sin(k.h), ch = Math.cos(k.h); let vx = sh * k.u + ch * k.v, vz = ch * k.u - sh * k.v; const vn = vx * nx + vz * nz;
  if (vn <= 0) return;
  vx -= nx * vn * 1.22; vz -= nz * vn * 1.22;
  const keep = 1 - Math.min(0.55, 0.012 + vn * 0.045); vx *= keep; vz *= keep;
  // glance along the barrier rather than stick to it
  const along = Math.sign(sh * T.tx[i] + ch * T.tz[i]) || 1, want = Math.atan2(T.tx[i] * along, T.tz[i] * along);
  k.h = wrapAngle(k.h + wrapAngle(want - k.h) * Math.min(0.35, 0.03 + vn * 0.04)); k.r *= 0.5;
  const s2 = Math.sin(k.h), c2 = Math.cos(k.h); k.u = vx * s2 + vz * c2; k.v = vx * c2 - vz * s2;
  if (vn > 1) { k.wall = Math.max(k.wall, vn); k.hit = { power: vn, front: Math.abs(wrapAngle(Math.atan2(nx, nz) - k.h)) < 0.9, with: null }; }
}

// Kart to kart: each kart is two circles, nose and tail.
const RAD = 0.62, ARM = 0.4;
export function collide(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > 4.4 || Math.abs(a.y - b.y) > 1.5) return 0;
  let worst = 0, wx = 0, wz = 0, pa = 0, pb = 0; const as = Math.sin(a.h), ac = Math.cos(a.h), bs = Math.sin(b.h), bc = Math.cos(b.h);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const ex = b.x + bs * ARM * j - a.x - as * ARM * i, ez = b.z + bc * ARM * j - a.z - ac * ARM * i, l = Math.hypot(ex, ez) || 1e-3, pen = 2 * RAD - l;
    if (pen > worst) { worst = pen; wx = ex / l; wz = ez / l; pa = i; pb = j; }
  }
  if (!worst) return 0;
  const ma = 1 / a.mass, mb = 1 / b.mass, tot = ma + mb;
  a.x -= wx * worst * (ma / tot); a.z -= wz * worst * (ma / tot); b.x += wx * worst * (mb / tot); b.z += wz * worst * (mb / tot);
  const avx = as * a.u + ac * a.v, avz = ac * a.u - as * a.v, bvx = bs * b.u + bc * b.v, bvz = bc * b.u - bs * b.v, vn = (bvx - avx) * wx + (bvz - avz) * wz;
  if (vn >= 0) return 0;
  const J = (-1.18 * vn) / tot, kick = (k, s, c, arm, sg) => {
    const ix = sg * wx * J, iz = sg * wz * J, vx = s * k.u + c * k.v + ix / k.mass, vz = c * k.u - s * k.v + iz / k.mass;
    k.u = vx * s + vz * c; k.v = vx * c - vz * s;
    k.r += clamp(((ix * c - iz * s) * arm * ARM) / k.inertia * 0.35, -1.6, 1.6); // spin, softened so racing contact is survivable
  };
  kick(a, as, ac, pa, -1); kick(b, bs, bc, pb, 1);
  const p = -vn; if (p > 0.6) {
    a.hit = { power: p, front: wx * as + wz * ac > 0.6, with: b }; b.hit = { power: p, front: -(wx * bs + wz * bc) > 0.6, with: a };
  }
  return p;
}

// Speed a class can carry at every point of the racing line, with braking zones worked backwards.
export function speedProfile(T, cls, grip = 1) {
  const n = T.n, mu = cls.grip * grip, v = new Float64Array(n), k = makeKart(cls, -1);
  for (let i = 0; i < n; i++) v[i] = Math.min((cls.boost ? cls.boost.top : cls.top * 1.02) / 3.6, Math.sqrt((mu * (cls.gears.length > 1 ? 0.885 : 0.93) * G) / Math.max(1e-4, Math.abs(T.lineK[i]))));
  const rearShare = CG_F / WB / (1 + (mu * CG_H) / WB), stop = Math.min(cls.brake, cls.frontBrake ? mu * 0.68 : mu * rearShare) * 0.86;
  for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) {
    const j = (i + 1) % n, lat = (v[j] * v[j] * Math.abs(T.lineK[j])) / (mu * G), a = stop * G * Math.sqrt(Math.max(0.05, 1 - Math.min(1, lat) ** 2)) + (0.43 * v[j] * v[j]) / cls.mass + G * T.slope[i];
    v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * a * T.lineDs[i]));
  }
  return v;
}
export { WHEEL_R, REAR_TRACK, WB };
