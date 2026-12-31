// Track geometry. Pure maths, no rendering, so it can be tested in Node.
//
// Conventions used everywhere in the game
//   world:   x right, y up, z towards the viewer; heading h, forward = (sin h, cos h) in (x, z)
//   lateral: d is metres from the centreline, positive to the driver's LEFT
//   curvature k and steering are positive for LEFT turns

export const mod = (a, n) => ((a % n) + n) % n;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// Seeded random numbers keep scenery and AI repeatable.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Centripetal Catmull-Rom through closed control points.
function splinePoint(P, i, t) {
  const n = P.length, p0 = P[mod(i - 1, n)], p1 = P[mod(i, n)], p2 = P[mod(i + 1, n)], p3 = P[mod(i + 2, n)];
  const kn = (a, b) => Math.max(1e-4, Math.pow(Math.hypot(a[0] - b[0], a[1] - b[1]), 0.5));
  const t0 = 0, t1 = t0 + kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3), u = lerp(t1, t2, t);
  const mix = (a, b, ta, tb, c) => ((tb - u) * a[c] + (u - ta) * b[c]) / (tb - ta);
  return [0, 1].map((c) => {
    const A1 = mix(p0, p1, t0, t1, c), A2 = mix(p1, p2, t1, t2, c), A3 = mix(p2, p3, t2, t3, c);
    const B1 = ((t2 - u) * A1 + (u - t0) * A2) / (t2 - t0), B2 = ((t3 - u) * A2 + (u - t1) * A3) / (t3 - t1);
    return ((t2 - u) * B1 + (u - t1) * B2) / (t2 - t1);
  });
}

function smoothLoop(a, r, passes = 1) {
  const n = a.length; let src = Float64Array.from(a);
  for (let p = 0; p < passes; p++) {
    const out = new Float64Array(n); let sum = 0;
    for (let j = -r; j <= r; j++) sum += src[mod(j, n)];
    for (let i = 0; i < n; i++) { out[i] = sum / (2 * r + 1); sum += src[mod(i + r + 1, n)] - src[mod(i - r, n)]; }
    src = out;
  }
  return src;
}
const minLoop = (a, r) => { const n = a.length, o = new Float64Array(n); for (let i = 0; i < n; i++) { let m = Infinity; for (let j = -r; j <= r; j++) m = Math.min(m, a[mod(i + j, n)]); o[i] = m; } return o; };

export function buildTrack(def, { plain = false } = {}) { // plain: only the centre line, for drawing a small map
  // 1. dense spline, scaled so the lap has the length the circuit asks for
  const pts = def.points, dense = [];
  for (let i = 0; i < pts.length; i++) for (let j = 0; j < 60; j++) dense.push(splinePoint(pts, i, j / 60));
  let len = 0;
  for (let i = 0; i < dense.length; i++) { const a = dense[i], b = dense[(i + 1) % dense.length]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const scale = def.length / len;
  let cx = 0, cz = 0; for (const p of dense) { cx += p[0]; cz += p[1]; } cx /= dense.length; cz /= dense.length;
  for (const p of dense) { p[0] = (p[0] - cx) * scale; p[1] = (p[1] - cz) * scale; }

  // 2. resample about once a metre
  const n = Math.round(def.length), x = new Float64Array(n), z = new Float64Array(n);
  let acc = 0, k = 0; const ds = def.length / n;
  for (let i = 0; i < dense.length && k < n; i++) {
    const a = dense[i], b = dense[(i + 1) % dense.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (k < n && k * ds <= acc + l) { const t = (k * ds - acc) / l; x[k] = lerp(a[0], b[0], t); z[k] = lerp(a[1], b[1], t); k++; }
    acc += l;
  }
  // put the start line at sample 0
  const off = Math.round((def.start || 0) * n), rot = (a) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = a[mod(i + off, n)]; return o; };
  const X = smoothLoop(rot(x), 2, 2), Z = smoothLoop(rot(z), 2, 2);

  const T = { def, n, ds, length: def.length, x: X, z: Z, y: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n), h: new Float64Array(n), k: new Float64Array(n), slope: new Float64Array(n), hw: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const a = mod(i - 1, n), b = (i + 1) % n, dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz);
    T.tx[i] = dx / l; T.tz[i] = dz / l; T.h[i] = Math.atan2(dx, dz); T.hw[i] = def.width / 2;
  }
  for (let i = 0; i < n; i++) T.k[i] = wrapAngle(T.h[(i + 1) % n] - T.h[mod(i - 1, n)]) / (2 * ds);
  T.k = smoothLoop(T.k, 2, 2); if (plain) return T;

  // 3. elevation: [lap fraction, metres] keys, cosine blended
  const E = (def.elevation || [[0, 0]]).slice().sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < n; i++) {
    const f = i / n; let a = E[E.length - 1], b = E[0], fa = a[0] - 1, fb = b[0];
    for (let j = 0; j < E.length; j++) if (E[j][0] <= f) { a = E[j]; fa = a[0]; const nx = E[(j + 1) % E.length]; b = nx; fb = j + 1 < E.length ? nx[0] : nx[0] + 1; }
    T.y[i] = lerp(a[1], b[1], smooth(fa, fb, f));
  }
  T.y = smoothLoop(T.y, 6, 2);
  for (let i = 0; i < n; i++) T.slope[i] = (T.y[(i + 1) % n] - T.y[mod(i - 1, n)]) / (2 * ds);

  findCrossing(T); buildWalls(T); buildKerbs(T); buildLine(T);
  return T;
}

// A flyover: two parts of the lap that share the same ground at different heights.
function findCrossing(T) {
  const { n, x, z, y } = T; T.bridge = new Uint8Array(n); T.cross = null; let best = 1e9;
  for (let i = 0; i < n; i++) for (let j = i + 60; j < n; j++) {
    if (n - (j - i) < 60) continue;
    const d = Math.hypot(x[i] - x[j], z[i] - z[j]);
    if (d < best && Math.abs(y[i] - y[j]) > 2.5) { best = d; T.cross = y[i] > y[j] ? { over: i, under: j } : { over: j, under: i }; }
  }
  if (!T.cross || best > 2) { T.cross = null; return; }
  T.bridgeSpan = 13; for (let j = -13; j <= 13; j++) T.bridge[mod(T.cross.over + j, n)] = 1;
}

// How far the run-off reaches on each side before a barrier. Never past the halfway
// line to a neighbouring piece of track, so a kart cannot cut across the infield.
function buildWalls(T) {
  const { n, x, z, y, tx, tz, hw, def } = T, run = def.runoff ?? 7;
  const side = (s) => {
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const outside = clamp(-s * T.k[i] * 60, 0, 1), limit = hw[i] + run + outside * (def.runoffCorner ?? 3); let d = hw[i] + 0.6;
      search: for (; d < limit; d += 0.4) {
        const px = x[i] + tz[i] * s * d, pz = z[i] - tx[i] * s * d;
        for (let j = 0; j < n; j += 2) { if (Math.abs(y[j] - y[i]) > 2.4) continue; const ex = px - x[j], ez = pz - z[j], r = d - 0.35; if (ex * ex + ez * ez < r * r) break search; }
      }
      w[i] = d;
      // flyover deck and the road beneath it are walled in tightly
      if (T.cross) for (const c of [T.cross.over, T.cross.under]) { const g = Math.abs(mod(i - c + n / 2, n) - n / 2); w[i] = Math.min(w[i], lerp(hw[i] + 1.15, 40, smooth(20, 60, g))); }
    }
    return smoothLoop(minLoop(w, 5), 5);
  };
  T.wallL = side(1); T.wallR = side(-1);
}

// Kerbs: inside every corner around the apex, outside where karts run wide on exit.
function buildKerbs(T) {
  const { n, k } = T; T.kerbL = new Float64Array(n); T.kerbR = new Float64Array(n); T.corners = [];
  const on = (i) => Math.abs(k[mod(i, n)]) > 1 / 48; let first = 0; while (on(first)) first++;
  for (let q = 0; q < n; q++) {
    const i = first + q; if (!on(i)) continue;
    const s = Math.sign(k[mod(i, n)]); let e = i, apex = i;
    while (on(e) && Math.sign(k[mod(e, n)]) === s) { if (Math.abs(k[mod(e, n)]) > Math.abs(k[mod(apex, n)])) apex = e; e++; }
    let turn = 0; for (let j = i; j < e; j++) turn += Math.abs(k[mod(j, n)]) * T.ds;
    if (turn > 0.35) {
      T.corners.push({ start: mod(i, n), end: mod(e, n), apex: mod(apex, n), dir: s, angle: turn, radius: 1 / Math.abs(k[mod(apex, n)]) });
      const inner = s > 0 ? T.kerbL : T.kerbR, outer = s > 0 ? T.kerbR : T.kerbL;
      for (let j = i - 1; j < e + 1; j++) inner[mod(j, n)] = 1;
      for (let j = e - 7; j < e + 15; j++) outer[mod(j, n)] = 1;
      for (let j = i - 12; j < i - 1; j++) outer[mod(j, n)] = Math.max(outer[mod(j, n)], turn > 1.2 ? 1 : 0);
    }
    q += e - i - 1;
  }
  T.kerbW = 0.85;
  T.kerbL = smoothLoop(T.kerbL, 2); T.kerbR = smoothLoop(T.kerbR, 2);
  if (T.cross) for (let i = 0; i < n; i++) if (T.bridge[i]) T.kerbL[i] = T.kerbR[i] = 0;
}

// Racing line: slide each point sideways to straighten the path, coarse to fine.
function buildLine(T) {
  const { n, x, z, tx, tz, hw } = T, d = new Float64Array(n);
  for (const step of [24, 12, 6, 3]) {
    const m = Math.floor(n / step), id = Array.from({ length: m }, (_, i) => Math.round((i * n) / m) % n), D = id.map((i) => d[i]);
    const px = (i) => x[id[i]] + tz[id[i]] * D[i], pz = (i) => z[id[i]] - tx[id[i]] * D[i];
    for (let it = 0; it < 700; it++) for (let i = 0; i < m; i++) {
      const q = [-2, -1, 0, 1, 2].map((o) => mod(i + o, m)), P = q.map(px), Q = q.map(pz);
      const ax = P[0] - 4 * P[1] + 6 * P[2] - 4 * P[3] + P[4], az = Q[0] - 4 * Q[1] + 6 * Q[2] - 4 * Q[3] + Q[4];
      const c = id[i], g = (tz[c] * ax - tx[c] * az) / 6, lim = hw[c] - 0.62;
      D[i] = clamp(D[i] - 1.3 * g, -lim, lim);
    }
    for (let i = 0; i < m; i++) { const a = id[i], b = i + 1 < m ? id[i + 1] : n; for (let j = a; j < b; j++) d[j] = lerp(D[i], D[(i + 1) % m], (j - a) / (b - a)); }
  }
  T.line = smoothLoop(d, 3, 2);
  const lx = new Float64Array(n), lz = new Float64Array(n), h = new Float64Array(n);
  for (let i = 0; i < n; i++) { lx[i] = x[i] + tz[i] * T.line[i]; lz[i] = z[i] - tx[i] * T.line[i]; }
  T.lineDs = new Float64Array(n); T.lineK = new Float64Array(n);
  for (let i = 0; i < n; i++) { const b = (i + 1) % n; h[i] = Math.atan2(lx[b] - lx[i], lz[b] - lz[i]); T.lineDs[i] = Math.hypot(lx[b] - lx[i], lz[b] - lz[i]); }
  for (let i = 0; i < n; i++) T.lineK[i] = wrapAngle(h[i] - h[mod(i - 1, n)]) / T.lineDs[i];
  T.lineK = smoothLoop(T.lineK, 3, 2); T.lineX = lx; T.lineZ = lz;
}

// --- queries -------------------------------------------------------------------------

export function sample(T, arr, s) { const i = Math.floor(s), f = s - i; return lerp(arr[mod(i, T.n)], arr[mod(i + 1, T.n)], f); }

// Where is a point relative to the track? `hint` keeps the search on the right piece of road.
export function locate(T, px, pz, hint, reach = 8) {
  const { n, x, z, tx, tz } = T; let bi = 0, bd = Infinity;
  const test = (i) => { const j = mod(i, n), d = (px - x[j]) ** 2 + (pz - z[j]) ** 2; if (d < bd) { bd = d; bi = j; } };
  if (hint == null) for (let i = 0; i < n; i++) test(i); else { const c = Math.round(hint); for (let o = -reach; o <= reach; o++) test(c + o); }
  const along = clamp((px - x[bi]) * tx[bi] + (pz - z[bi]) * tz[bi], -1, 1), s = mod(bi + along / T.ds, n), i = Math.floor(s), f = s - i, j = (i + 1) % n;
  const cx = lerp(x[i], x[j], f), cz = lerp(z[i], z[j], f), ux = lerp(tx[i], tx[j], f), uz = lerp(tz[i], tz[j], f);
  return { s, d: (px - cx) * uz - (pz - cz) * ux };
}

export function pointAt(T, s, d = 0) {
  const x = sample(T, T.x, s), z = sample(T, T.z, s), i = mod(Math.floor(s), T.n), j = (i + 1) % T.n, f = s - Math.floor(s);
  const tx = lerp(T.tx[i], T.tx[j], f), tz = lerp(T.tz[i], T.tz[j], f);
  return { x: x + tz * d, z: z - tx * d, y: sample(T, T.y, s), h: Math.atan2(tx, tz) };
}

// Which surface is under a wheel at lateral offset d?
export function surfaceAt(T, s, d) {
  const i = mod(Math.round(s), T.n), a = Math.abs(d), over = a - T.hw[i]; if (over < 0) return 'road';
  const kerb = d > 0 ? T.kerbL[i] : T.kerbR[i]; if (kerb > 0.4 && over < T.kerbW) return 'kerb';
  return T.bridge[i] ? 'road' : 'off';
}
