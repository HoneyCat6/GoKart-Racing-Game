// Kart dynamics on four tyres. What makes a kart a kart is modelled directly:
//   - one solid rear axle: both rear wheels turn at one speed (k.w), so in a corner they drag against each other and push
//     the kart straight on, until the inside one is light enough to slip
//   - no suspension: cornering, braking and the steering geometry move load between the four tyres, and lift the inside rear
//   - tyres share one grip budget between cornering and braking or driving, grip a little less per kilo when loaded
//     harder, take a moment to build force, and need heat
// Figures from real karts, with their sources, are in the README. test/physics.mjs checks against them.
import { clamp, lerp, mod, wrapAngle, locate, sample, surfaceAt, pointAt } from './track.js';

export const G = 9.81, STEP = 1 / 240;
const WB = 1.05, CG_F = 0.6, CG_R = 0.45, CG_H = 0.25, TF = 1.04, TR = 1.15, R = 0.142; // metres: wheelbase, centre of mass, front and rear track, rear tyre
export const HALF_W = 0.66;
const PEAK_A = 0.115, PEAK_K = 0.11, LONG = 1.3; // slip angle and slip ratio at peak grip; extra grip fore and aft
const TC = 1.38, TB = Math.tan(Math.PI / 2 / TC), tyre = (q) => Math.sin(TC * Math.atan(TB * q)), slope_ = (q) => Math.max(0, (TC * TB * Math.cos(TC * Math.atan(TB * q))) / (1 + (TB * q) ** 2)); // q = 1 is peak grip
const FRONT_ROLL = 0.42, JACK = 0.55; // share of cornering load carried by the front axle; load moved diagonally per radian of steering, per unit weight
const HOT = 80, COLD = 48; // tyre temperatures, Celsius: where grip peaks, and where a race starts
export const heatGrip = (t, best = HOT) => Math.max(0.86, 1 - (t < best ? 8.6e-5 : 6.5e-5) * (t - best) ** 2);

// Engine torque relative to peak, x = revs / limit
const TORQUE = {
  four: (x) => 0.72 + 0.56 * x - 0.4 * x * x,
  two: (x) => (x < 0.3 ? 0.5 : x < 0.66 ? lerp(0.5, 1, (x - 0.3) / 0.36) : 1 - 1.05 * (x - 0.66) ** 2 * 2),
  electric: (x) => (x < 0.55 ? 1 : 0.55 / x),
};

export function makeKart(cls, id) {
  const v = cls.top / 3.6, x = 0.86, peak = (cls.power * 1000) / (x * v * TORQUE[cls.torque](x));
  return {
    id, cls, peakForce: peak, topV: v,
    x: 0, y: 0, z: 0, h: 0, u: 0, v: 0, r: 0, steer: 0, ax: 0, ay: 0,
    s: 0, d: 0, gear: 0, shift: 0, rpm: cls.idle, throttle: 0, brake: 0, lift: 0, slideF: 0, slideR: 0, lock: 0, spin: 0,
    surfL: 'road', surfR: 'road', off: 0, charge: 1, boosting: false, draft: 0, grip: 1, launch: 0,
    fairing: 1, hit: null, wall: 0, auto: true, assist: true, held: false, pace: 0, mass: cls.mass, inertia: cls.mass * 0.25,
    w: 0, sf: 0, sr: 0, load: [0, 0, 0, 0], heat: [COLD, COLD], best: HOT, tyre: heatGrip(COLD), // axle speed, tyre slip angles, wheel loads (FL FR RL RR), temperatures
  };
}

export function placeKart(T, k, s, d, speed = 0) {
  const p = pointAt(T, s, d);
  Object.assign(k, { x: p.x, z: p.z, y: p.y, h: p.h, s: mod(s, T.n), d, u: speed, w: speed / R, v: 0, r: 0, sf: 0, sr: 0, ax: 0, ay: 0, steer: 0, gear: 0, spin: 0, lock: 0, lift: 0 });
  if (k.auto) while (k.gear < k.cls.gears.length - 1 && speed * 3.6 > k.cls.gears[k.gear] * 0.9) k.gear++;
}

// Largest useful steering angle at this speed: cornering at the grip limit plus the slip to get there.
export function maxSteer(k, u = k.u) {
  const v = Math.max(u, 3.2), a = k.cls.grip * k.grip * G;
  return Math.min(0.44, Math.atan((WB * a * 0.95) / (v * v)) + PEAK_A * 0.8);
}

const GRIP = { road: 1, kerb: 0.93 }, DRAG = { road: 0, kerb: 0.25 };
const GROUND = { grass: [0.5, 1.9], concrete: [0.78, 0.5], sand: [0.5, 2.6], snow: [0.42, 1.5] }; // beside the road: grip, drag

export function stepKart(T, k, ctl, dt) {
  const c = k.cls, m = k.mass, speed = Math.hypot(k.u, k.v), u = k.u;

  // surface under each side of the kart
  const cosRel = Math.cos(k.h - sample(T, T.h, Math.floor(k.s))), side = HALF_W * 0.9 * Math.abs(cosRel);
  k.surfL = surfaceAt(T, k.s, k.d + side); k.surfR = surfaceAt(T, k.s, k.d - side);
  const off = GROUND[T.def.ground] || GROUND.grass, gs = (n) => (n === 'off' ? off[0] : GRIP[n]), dr = (n) => (n === 'off' ? off[1] : DRAG[n]);
  const mu = c.grip * k.grip * (gs(k.surfL) + gs(k.surfR)) / 2;
  k.off = (k.surfL === 'off' ? 0.5 : 0) + (k.surfR === 'off' ? 0.5 : 0);

  // steering: quick hands, quicker when straightening or catching a slide
  let target = clamp(ctl.steer, -1, 1) * maxSteer(k) * (ctl.analog ? 1 : 0.62); // a key is all or nothing, so it asks for less than full lock
  if (k.assist && u > 4) { const slip = Math.atan2(k.v - CG_R * k.r, u); if (Math.abs(slip) > 0.13) target += clamp(slip - Math.sign(slip) * 0.13, -0.3, 0.3) * 0.9; }
  const rate = (ctl.analog ? 5 : lerp(2, 0.85, clamp(u / 26, 0, 1))) * (Math.sign(target - k.steer) !== Math.sign(k.steer) || Math.abs(target) < 0.01 ? 2 : 1);
  k.steer += clamp(target - k.steer, -rate * dt, rate * dt);

  // load on each wheel. Nothing is sprung, so it follows acceleration almost at once
  const W = m * G, long = clamp((m * k.ax * CG_H) / WB, -W * 0.36, W * 0.4), Ff = W * (CG_R / WB) - long, Fr = W * (CG_F / WB) + long;
  const roll = m * k.ay * CG_H, jack = JACK * W * k.steer; // positive steering is left: presses the inside front down and lifts the inside rear
  let fl = Ff / 2 - (FRONT_ROLL * roll) / TF + jack, fr = Ff - fl, rl = Fr / 2 - ((1 - FRONT_ROLL) * roll) / TR - (jack * TF) / TR, rr = Fr - rl;
  if (rl < 0) { const e = (rl * TR) / TF; rl = 0; rr = Fr; fl += e; fr -= e; } else if (rr < 0) { const e = (rr * TR) / TF; rr = 0; rl = Fr; fr += e; fl -= e; } // a wheel in the air: the front takes over
  if (fl < 0) { fl = 0; fr = Ff; } else if (fr < 0) { fr = 0; fl = Ff; }
  const L = k.load; L[0] = fl; L[1] = fr; L[2] = rl; L[3] = rr;

  // engine, turning the axle
  k.throttle = ctl.throttle; k.brake = ctl.brake;
  const top = c.gears[k.gear] / 3.6; let drive = 0, rev = Math.max(0, k.w * R) / top;
  if (k.shift > 0) k.shift -= dt;
  if (k.auto && c.gears.length > 1 && k.shift <= 0) {
    const road = Math.max(0, u) / top; // change by road speed, so wheelspin does not trick the gearbox
    if (road > 0.97 && k.gear < c.gears.length - 1) { k.gear++; k.shift = 0.075; k.shifted = 1; }
    else if (k.gear > 0 && u * 3.6 < c.gears[k.gear - 1] * (ctl.brake > 0.1 ? 0.88 : 0.72)) { k.gear--; k.shift = 0.05; k.shifted = -1; }
  }
  const clutch = c.torque === 'electric' ? 0 : c.torque === 'four' ? 0.38 : k.gear ? 0.3 : 0.5, x = Math.max(rev, clutch * ctl.throttle);
  k.boosting = !!(c.boost && ctl.boost && k.charge > 0.02 && ctl.throttle > 0.1);
  if (c.boost) k.charge = clamp(k.charge + (k.boosting ? -dt / c.boost.time : dt / c.boost.refill), 0, 1);
  if (!k.held && k.shift <= 0 && ctl.throttle > 0) {
    const F = k.peakForce * (c.gears[c.gears.length - 1] / c.gears[k.gear]) * TORQUE[c.torque](Math.min(x, 1.05)), limit = k.boosting ? c.boost.top / c.gears[0] : 1.0 + 0.03 * k.draft;
    drive = F * ctl.throttle * clamp((limit * 1.012 - rev) * 40, 0, 1);
    if (k.boosting) drive += (c.boost.power * 1000) / Math.max(u, 6) * clamp((limit - rev) * 25, 0, 1);
    if (k.launch) drive *= k.launch > 0 ? 1.12 : 0.62;
  }
  if (ctl.reverse && u < 0.5) drive = -W * 0.22 * clamp((u + 3.2) * 2, 0, 1);
  const engineBrake = ctl.throttle < 0.05 && u > 1 ? k.peakForce * 0.16 * Math.min(rev, 1.2) * (c.gears[c.gears.length - 1] / c.gears[k.gear]) ** 0.5 : 0;
  const wantRpm = c.idle + (c.maxRpm - c.idle) * clamp(k.held ? ctl.throttle * 0.75 : Math.max(x, c.idle ? 0 : rev), 0, 1.03); k.rpm += (wantRpm - k.rpm) * Math.min(1, dt * (k.held ? 7 : 24));

  // slip at each tyre. Force builds as the tyre rolls, over about a fifth of a metre
  const au = Math.max(Math.abs(u), 1.2), back = u < 0 ? -1 : 1, build = Math.min(1, (dt * Math.max(speed, 3)) / 0.21), half = (k.r * TF) / 2;
  const tan = Math.tan(k.steer), dl = Math.atan(tan / (1 - (TF / 2 / WB) * tan)), dr_ = Math.atan(tan / (1 + (TF / 2 / WB) * tan)); // the inside wheel turns more
  k.sf += (Math.atan2(k.v + CG_F * k.r, au) * back - k.sf) * build; k.sr += (Math.atan2(k.v - CG_R * k.r, au) - k.sr) * build;
  const warmF = heatGrip(k.heat[0], k.best), warmR = heatGrip(k.heat[1], k.best); k.tyre = Math.min(warmF, warmR);
  const base = c.grip * k.grip * 1.075, gl = gs(k.surfL), gr = gs(k.surfR), W4 = W / 4, hold = (load) => load * clamp(1.075 - 0.075 * (load / W4), 0.72, 1.075); // a harder-pressed tyre gives less per kilo
  const cap0 = base * warmF * gl * hold(fl), cap1 = base * warmF * gr * hold(fr), cap2 = base * warmR * gl * hold(rl), cap3 = base * warmR * gr * hold(rr), capR = (cap2 + cap3) * LONG;

  // brakes. The driving aid keeps enough rear grip in hand to follow the steering
  const dir = u > 0.15 ? 1 : u < -0.15 ? -1 : 0, bf = c.brake * W * ctl.brake, needR = Math.min(0.96, Math.abs(k.sr) / PEAK_A), room = k.assist ? Math.max(0.22, Math.sqrt(1 - needR * needR)) * 0.97 : ctl.tap ? 0.92 : 9;
  let stop = bf * (1 - c.frontBrake) + engineBrake; stop = Math.min(stop, capR * room); drive = clamp(drive, -capR * room, capR * room);

  // the solid axle: one speed, two tyres whose patches of road pass at different speeds. Solved implicitly, as it is very stiff
  const vl = u - (k.r * TR) / 2, vr = u + (k.r * TR) / 2, nl = Math.max(Math.abs(vl), 1.4), nr = Math.max(Math.abs(vr), 1.4), rolling = clamp(Math.abs(u) / 2.5, 0, 1), ay2 = (-Math.tan(k.sr) / PEAK_A) * rolling, ratio = c.maxRpm / 9.55 / (top / R), J = 0.1 + 0.0013 * ratio * ratio;
  const kl = (k.w * R - vl) / nl / PEAK_K, kr = (k.w * R - vr) / nr / PEAK_K, ql = Math.hypot(kl, ay2) + 1e-6, qr = Math.hypot(kr, ay2) + 1e-6, Tl = (cap2 * tyre(ql)) / ql, Tr = (cap3 * tyre(qr)) / qr;
  let x2 = Tl * kl * LONG, x3 = Tr * kr * LONG; const y2 = Tl * ay2, y3 = Tr * ay2;
  if (k.held) k.w = 0;
  else {
    const stiff = (LONG * R / PEAK_K) * (cap2 * Math.max(slope_(ql), 0.02) / nl + cap3 * Math.max(slope_(qr), 0.02) / nr), g = dt / J / (1 + (dt * R * stiff) / J), was = k.w;
    k.w += g * R * (drive - x2 - x3 - (dir || Math.sign(was)) * stop); if (stop > 0 && !drive && was * k.w <= 0) k.w = 0;
    if (dir > 0 && k.w < 0 && drive >= 0) k.w = 0;
  }
  const slipK = (k.w * R - u) / Math.max(Math.abs(u), 1.4); k.lock = !k.assist && ctl.brake > 0.2 && slipK < -0.35 && speed > 2 ? 1 : 0; k.spin = slipK > 0.3 && ctl.throttle > 0.3 && speed > 1 ? 1 : 0;

  // front tyres roll freely, apart from the KZ's front brakes
  const fb = (bf * c.frontBrake) / 2, lim = k.assist ? 0.8 : 0.96, xl = -dir * Math.min(fb, cap0 * LONG * lim), xr = -dir * Math.min(fb, cap1 * LONG * lim), left = (f, cap) => (cap > 1 ? Math.sqrt(Math.max(0.1, 1 - (f / (cap * LONG)) ** 2)) : 1);
  const a0 = (dl * back - k.sf) * rolling, a1 = (dr_ * back - k.sf) * rolling, y0 = cap0 * left(xl, cap0) * Math.sign(a0) * tyre(Math.abs(a0) / PEAK_A), y1 = cap1 * left(xr, cap1) * Math.sign(a1) * tyre(Math.abs(a1) / PEAK_A), af = Math.abs(cap0 > cap1 ? a0 : a1);
  const cl = Math.cos(dl), sl = Math.sin(dl), cr = Math.cos(dr_), sr = Math.sin(dr_), X0 = xl * cl - y0 * sl, Y0 = y0 * cl + xl * sl, X1 = xr * cr - y1 * sr, Y1 = y1 * cr + xr * sr;
  const qR = cap2 > cap3 ? ql : qr; k.slideF = Math.max(0, af - PEAK_A * 1.2) * Math.min(1, speed / 6); k.slideR = Math.max(0, Math.min(3, Math.abs(ay2)) - 1.2) * PEAK_A * Math.min(1, speed / 6);

  // heat: working a tyre in corners and under braking warms it, sliding adds more, moving air cools it, the more so once hot
  const cool = (0.0095 + 0.00022 * speed) * (k.best < HOT ? 1.5 : 1), move = Math.min(1, speed / 8);
  for (let i = 0; i < 2; i++) { const q = i ? qR : af / PEAK_A, t = k.heat[i]; k.heat[i] += dt * (move * (1.58 * tyre(Math.min(q, 1)) + 0.5 * clamp(q - 1.2, 0, 2)) - (t - 24) * cool * (1 + Math.max(0, t - HOT) * 0.035)); }

  // how far the inside rear wheel has come up, for the eye and for tyre marks
  const inside = k.ay >= 0 ? rl : rr; k.lift += (clamp(1 - inside / (Fr * 0.5) / 0.55 + 0.35, 0, 1) - k.lift) * Math.min(1, dt * 14);

  // everything else that slows a kart down
  const cd = 0.43 * (1 - 0.34 * k.draft) * (k.fairing > 0.5 ? 1 : 1.12), drag = cd * u * Math.abs(u) + W * 0.018 * dir + (dr(k.surfL) + dr(k.surfR)) / 2 * m * clamp(u / 3, -1, 1) * (0.6 + Math.min(1.2, speed / 22));
  const climb = sample(T, T.slope, k.s) * W * cosRel;
  let ax = (x2 + x3 + X0 + X1 - drag - climb) / m; const ay = (Y0 + Y1 + y2 + y3) / m; if (k.held) ax = -k.u * 20;
  let rAcc = (CG_F * (Y0 + Y1) - CG_R * (y2 + y3) + (TF / 2) * (X1 - X0) + (TR / 2) * (x3 - x2)) / k.inertia;
  // driving aid: resist turning faster than the steering and the tyres can justify, and help the kart follow the wheel.
  // Without it a trace is left, more of it for keys, which cannot be pressed gently
  if (u > 3) {
    const fair = Math.min(Math.abs((u * tan) / WB), (base * 1.0 * G) / u) * Math.sign(k.steer), extra = k.r - fair, beta = Math.atan2(k.v, u), tail = Math.sign(extra) === Math.sign(k.r) || Math.sign(k.r) !== Math.sign(k.steer) ? extra : 0;
    rAcc -= tail * (k.assist ? 12 : ctl.tap ? 9 : 3); if (k.assist) rAcc += (fair - k.r) * 7; const wide = Math.abs(beta) - (k.assist ? 0.1 : 0.26); if (wide > 0) rAcc += Math.sign(beta) * wide * (k.assist ? 60 : 16);
  }
  k.ax += (clamp(ax, -30, 30) - k.ax) * Math.min(1, dt * 26); k.ay += (ay - k.ay) * Math.min(1, dt * 26);
  k.u += (ax + k.v * k.r) * dt; k.v += (ay - k.u * k.r) * dt; k.r += rAcc * dt;
  if (Math.abs(k.u) < 0.12 && !drive && ctl.brake > 0.1) k.u = 0;

  // below walking pace tyre slip is meaningless, so roll along the steering arc instead
  const w = clamp((Math.abs(k.u) - 2.5) / 3.5, 0, 1);
  if (w < 1) { const rk = (k.u * Math.tan(k.steer)) / WB; k.r = lerp(rk, k.r, Math.max(w, 1 - dt * 40)); k.v = lerp(rk * CG_R, k.v, Math.max(w, 1 - dt * 40)); }

  if (k.pace) { k.u += (k.pace - k.u) * Math.min(1, dt * 5); k.w = k.u / R; }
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
  const rear = mu * LONG, stop = Math.min(cls.brake, cls.frontBrake ? mu * 0.72 : (rear * CG_F) / WB / (1 + (rear * CG_H) / WB)) * 0.84;
  for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) {
    const j = (i + 1) % n, lat = (v[j] * v[j] * Math.abs(T.lineK[j])) / (mu * G), a = stop * G * Math.sqrt(Math.max(0.05, 1 - Math.min(1, lat) ** 2)) + (0.43 * v[j] * v[j]) / cls.mass + G * T.slope[i];
    v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * a * T.lineDs[i]));
  }
  return v;
}
export { WB };
