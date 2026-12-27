// Kart and driver models. Forward is +z, the driver's left is +x. Real proportions, in metres.
import * as THREE from '../vendor/three.module.js';
import { Bag, rbox, tube, limb, lathe, cyl, box, kitMaterial, canvasTexture, setDetail, fuse, seg_, skin, flesh } from './geo.js';
import { DRIVERS } from './data.js';
import { clamp, lerp } from './track.js';

const BLACK = '#15171a', RUBBER = '#1b1c1e', STEEL = '#b9bec4', DARK = '#2a2d31';
let mat, matLite, plateMat, unseen; const FRONT_Z = 0.6, REAR_Z = -0.45, FX = 0.52, RX = 0.575, FR = 0.13, RR = 0.142;

function plates() { // number plates: yellow with black figures, all drivers in one texture
  return canvasTexture(1024, 768, (g) => {
    DRIVERS.forEach((d, i) => { const x = (i % 4) * 256, y = Math.floor(i / 4) * 256; g.fillStyle = '#ffd400'; g.fillRect(x, y, 256, 256); g.fillStyle = '#111'; g.font = '800 210px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(d.no, x + 128, y + 138); });
  });
}
export function initKartMaterials() { unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.BackSide }); mat = kitMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide }); matLite = kitMaterial({ side: THREE.DoubleSide, shadowSide: THREE.BackSide }, true); plateMat = new THREE.MeshStandardMaterial({ map: plates(), roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); return mat; }

function plate(id, list) { // quads on the front panel, pods and rear bumper
  const P = [], N = [], U = [], I = [], cx = (id % 4) / 4, cy = 1 - Math.floor(id / 4) / 3;
  for (const { p, r, w, h } of list) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(1, 1, 1)), b = P.length / 3, n = new THREE.Vector3(0, 0, 1).transformDirection(m), v = new THREE.Vector3();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set((sx * w) / 2, (sy * h) / 2, 0).applyMatrix4(m); P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); U.push(cx + (sx * 0.47 + 0.5) / 4, cy - 1 / 3 + (sy * 0.47 + 0.5) / 3); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}

function wheelGeo(R, w, rim, detail) {
  setDetail(detail); const b = new Bag(), h = w / 2, r = 0.066, at = { r: [0, 0, Math.PI / 2] };
  // kart tyres are low and fat: the side bulges past the tread, with a big round shoulder
  b.add(lathe([[r + 0.003, -h * 0.74], [R * 0.6, -h * 0.93], [R * 0.76, -h * 1.0], [R * 0.89, -h * 0.95], [R * 0.965, -h * 0.8], [R * 0.995, -h * 0.56], [R, -h * 0.2], [R, h * 0.2], [R * 0.995, h * 0.56], [R * 0.965, h * 0.8], [R * 0.89, h * 0.95], [R * 0.76, h * 1.0], [R * 0.6, h * 0.93], [r + 0.003, h * 0.74]], 32), RUBBER, at, 0.84);
  for (const a of [0.2, 3.34]) b.add(new THREE.TorusGeometry(R * 0.79, 0.0045, 3, seg_(12, 4), 0.85), '#b9a94a', { p: [h * 0.985, 0, 0], r: [a, Math.PI / 2, 0], s: [1, 1, 0.5] }, 0.8); // maker's name on the sidewall
  b.add(lathe([[0.02, h * 0.34], [0.046, h * 0.3], [r - 0.006, h * 0.66], [r + 0.005, h * 0.78], [r + 0.005, -h * 0.78], [r - 0.006, -h * 0.72], [0.046, -h * 0.05], [0.02, 0]], 24), rim, at, 0.3, 0.92); b.add(cyl(0.024, 0.024, w * 0.72, 10), DARK, at, 0.5, 0.6);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283; b.add(cyl(0.007, 0.007, w * 0.56, 6), STEEL, { p: [0, Math.cos(a) * 0.035, Math.sin(a) * 0.035], r: [0, 0, Math.PI / 2] }, 0.4, 0.8); }
  setDetail(1); return b.build();
}

export class Wheels { // every wheel in the race, drawn in two calls. Karts that are far away leave theirs out
  constructor(count, scene, lite = false) {
    this.front = new THREE.InstancedMesh(wheelGeo(FR, 0.13, '#8d939a', lite ? 0.36 : 0.62), mat, count * 2); this.rear = new THREE.InstancedMesh(wheelGeo(RR, 0.21, '#8d939a', lite ? 0.36 : 0.62), mat, count * 2);
    this.slots = Array.from({ length: count }, () => ({ on: false, m: Array.from({ length: 4 }, () => new THREE.Matrix4()) }));
    for (const m of [this.front, this.rear]) { m.castShadow = true; m.frustumCulled = false; scene.add(m); } this.scene = scene;
  }
  dispose() { for (const m of [this.front, this.rear]) { this.scene.remove(m); m.geometry.dispose(); m.dispose(); } }
  flush() { let n = 0; for (const s of this.slots) if (s.on) { this.front.setMatrixAt(n, s.m[0]); this.front.setMatrixAt(n + 1, s.m[1]); this.rear.setMatrixAt(n, s.m[2]); this.rear.setMatrixAt(n + 1, s.m[3]); n += 2; } this.front.count = this.rear.count = n; this.front.instanceMatrix.needsUpdate = this.rear.instanceMatrix.needsUpdate = true; }
}

// --- bodywork surfaces, measured from photographs of racing karts. u runs along the panel, v up or across it -------------------------
const bump = (x) => Math.exp(-x * x);
const NOSE = (u, v) => { const a = Math.abs(u), top = 0.265 + 0.12 * bump(u / 0.36), z = 0.985 - 0.25 * a ** 2.3; return [u * 0.535, 0.08 + (top - 0.08) * v, z + 0.03 * Math.sin(v * 2.9) - (0.05 + 0.11 * bump(u / 0.4)) * v * v]; };
const PANEL = (u, v) => { const w = 0.115 + 0.045 * v + 0.012 * Math.sin(v * 3.1); return [u * w, 0.35 + 0.285 * v + 0.018 * Math.sin(v * 3.14) - 0.022 * Math.abs(u) ** 3, 0.93 - 0.52 * v]; }; // the long number panel, from the nose up to the steering wheel
const POD = (u, v) => { const front = Math.max(0, u - 0.62) / 0.38, th = v * 1.72, rise = Math.min(1, v / 0.62), over = Math.max(0, v - 0.62) / 0.38, tall = 0.182 - 0.05 * front ** 1.6; return [0.662 - 0.02 * (1 - rise) ** 2 - 0.115 * front ** 2 - 0.16 * over ** 1.35 - 0.012 * Math.sin(th), 0.062 + tall * Math.max(0, Math.sin(Math.min(1, rise) * 1.5708)) ** 0.9 + 0.022 * Math.sin(over * 1.5708) - 0.012 * u, -0.31 + 0.7 * u - 0.03 * front * over]; };
const TAIL = (u, v) => { // hollow moulding: up the back, over the top, down the front
  const a = Math.abs(u), e = Math.min(1, Math.max(0, (a - 0.34) / 0.3)), top = 0.275 + 0.085 * e * e * (3 - 2 * e), wrap = 0.07 * a ** 5, up = Math.min(1, v / 0.6), over = Math.min(1, Math.max(0, (v - 0.6) / 0.2)), down = Math.max(0, (v - 0.8) / 0.2);
  return [u * (0.665 - 0.02 * down), 0.055 + (top - 0.055) * up + 0.018 * Math.sin(over * 3.1416) - (top - 0.1) * 0.75 * down, -0.815 - 0.035 * Math.sin(up * 3.1) - 0.012 * Math.sin(up * 9.4) + wrap + 0.075 * over + 0.012 * down]; };
const SEAT = (u, v) => { // a bucket: along v from the front lip, down, and up the back; across u the sides curl up
  const k = [[0.2, 0.115, 0.05], [0.06, 0.058, 0.09], [-0.1, 0.05, 0.13], [-0.24, 0.125, 0.165], [-0.33, 0.27, 0.15], [-0.4, 0.44, 0.1], [-0.435, 0.54, 0.05]], q = Math.min(5.999, Math.max(0, v * 6)), i = Math.floor(q), f = q - i, m = (c) => { const a = k[Math.max(0, i - 1)][c], b = k[i][c], d = k[i + 1][c], e = k[Math.min(6, i + 2)][c]; return 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f ** 3); };
  const z = m(0), y = m(1), side = m(2), n = Math.min(1, Math.max(0, (v - 0.3) / 0.45)), ny = Math.cos(n * 1.25), nz = Math.sin(n * 1.25), c = (1 - Math.cos(u * 1.35)) / 0.781, x = (Math.sin(u * 1.35) / 0.976) * (0.205 - 0.008 * v); return [x, y + ny * side * c, z + nz * side * c];
};

function bodyGeo(kind, paint, trim, suit) {
  const b = new Bag(), rental = kind !== 'sprint', frame = rental ? '#30343a' : trim === '#ffffff' ? '#c9ced3' : '#7d858d', P = 0.26, dark = '#1a1c20';
  // chassis: rails, cross members, floor tray, axle, nerf bars
  for (const s of [1, -1]) {
    b.add(tube([[s * 0.33, 0.07, -0.62], [s * 0.33, 0.07, -0.2], [s * 0.27, 0.065, 0.25], [s * 0.24, 0.065, 0.62], [s * 0.17, 0.07, 0.8]], 0.016), frame, {}, 0.32, 0.75);
    b.add(tube([[s * 0.24, 0.08, 0.56], [s * 0.36, 0.1, 0.6], [s * 0.45, 0.125, 0.6]], 0.016, 10), frame, {}, 0.32, 0.75);
    b.add(tube([[s * 0.3, 0.09, 0.36], [s * 0.5, 0.11, 0.32], [s * 0.53, 0.11, -0.18], [s * 0.33, 0.09, -0.24]], 0.012, 20), STEEL, {}, 0.3, 0.85);
    b.add(limb([s * 0.03, 0.1, 0.56], [s * 0.43, 0.12, 0.54], 0.008), STEEL, {}, 0.3, 0.9); b.add(limb([s * 0.33, 0.08, -0.36], [s * 0.2, 0.42, -0.4], 0.01), STEEL, {}, 0.3, 0.9); // seat stay
    if (!rental) b.add(tube([[s * 0.17, 0.09, 0.78], [s * 0.3, 0.19, 0.84], [s * 0.24, 0.24, 0.89], [0, 0.25, 0.905]], 0.0105, 12), STEEL, {}, 0.3, 0.9);
    b.add(rbox(0.05, 0.13, 0.014, 0.006, 1), STEEL, { p: [s * 0.13, 0.2, 0.775], r: [-0.42, 0, 0] }, 0.4, 0.8); b.add(limb([s * 0.13, 0.08, 0.74], [s * 0.13, 0.16, 0.765], 0.008), STEEL, {}, 0.4, 0.8);
  }
  for (const z of [-0.57, -0.12, 0.3, 0.7]) b.add(cyl(0.015, 0.015, z > 0.5 ? 0.42 : 0.62, 8), frame, { p: [0, 0.07, z], r: [0, 0, Math.PI / 2] }, 0.32, 0.75);
  b.add(rbox(0.54, 0.01, 0.92, 0.004, 1), DARK, { p: [0, 0.048, 0.35] }, 0.6, 0.3); b.add(cyl(0.025, 0.025, 1.1, 14), STEEL, { p: [0, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.24, 0.95);
  b.add(cyl(0.098, 0.098, 0.007, 26), STEEL, { p: [0.2, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.28, 0.95); b.add(rbox(0.05, 0.08, 0.1, 0.015), '#c81e2a', { p: [0.2, RR + 0.09, REAR_Z + 0.03] }, 0.4, 0.3);
  b.add(skin(SEAT, { u: [-1, 1], nu: 14, nv: 16 }), rental ? '#1b1d21' : '#6f757c', {}, 0.38, 0.15);
  b.add(limb([0, 0.1, 0.68], [0, 0.52, 0.31], 0.011), STEEL, {}, 0.3, 0.9); b.add(rbox(0.2, 0.17, 0.2, 0.055, 3), '#e9e4cf', { p: [0, 0.15, 0.36] }, 0.3); b.add(cyl(0.028, 0.028, 0.02, 12), '#c81e2a', { p: [0, 0.245, 0.36] }, 0.4);
  // side pods: flat sided, with angled graphics
  const pod = (o, c, r = P) => b.pair(skin(POD, o.lift ? { ...o, lift: -o.lift } : o), c, {}, r); pod({ nu: 12, nv: 12 }, paint); pod({ v: [0, 0.16], nu: 10, nv: 2, lift: 0.0025, lo: 1 }, dark, 0.4); pod({ u: [0.5, 0.62], v: [0.17, 0.98], nu: 2, nv: 8, lift: 0.002, slant: 0.22, lo: 2 }, trim); pod({ u: [0.67, 0.71], v: [0.17, 0.98], nu: 1, nv: 8, lift: 0.002, slant: 0.22, lo: 1 }, trim); pod({ u: [0.76, 0.99], v: [0.2, 0.34], nu: 5, nv: 1, lift: 0.002, lo: 1 }, trim);
  // driver's legs, bent around the tank and the steering column, feet up on the pedals
  const leg = suit === '#d9dade' ? '#d9dade' : '#1f2227', boot = trim === '#17181a' ? '#e9e9e4' : trim;
  b.pair(flesh([[0.085, 0.17, -0.14, 0.092, 0.088], [0.13, 0.27, 0.04, 0.09, 0.088], [0.178, 0.395, 0.235, 0.073, 0.072], [0.182, 0.425, 0.32, 0.066, 0.064], [0.166, 0.35, 0.42, 0.06, 0.062], [0.14, 0.235, 0.57, 0.049, 0.05], [0.132, 0.19, 0.63, 0.045, 0.046]], { sides: 14, per: 4, fold: 0.045 }), leg, {}, 0.88);
  b.pair(flesh([[0.196, 0.3, 0.05, 0.03, 0.036], [0.233, 0.385, 0.2, 0.028, 0.034], [0.233, 0.4, 0.315, 0.026, 0.032], [0.208, 0.325, 0.44, 0.024, 0.027]], { sides: 8, per: 3 }), suit, {}, 0.88);
  b.pair(flesh([[0.133, 0.165, 0.625, 0.041, 0.042], [0.132, 0.19, 0.672, 0.042, 0.05], [0.13, 0.25, 0.71, 0.043, 0.038], [0.128, 0.315, 0.735, 0.042, 0.026]], { sides: 12, per: 3 }), boot, {}, 0.55); b.pair(flesh([[0.133, 0.15, 0.652, 0.043, 0.014], [0.131, 0.235, 0.735, 0.045, 0.012], [0.128, 0.325, 0.765, 0.042, 0.011]], { sides: 8, per: 3 }), dark, {}, 0.7);
  if (kind === 'sprint') {
    // rear bumper: tall black plastic, painted at the corners
    b.add(skin(TAIL, { u: [1, -1], nu: 26, nv: 14 }), '#17191c', {}, 0.5); for (const s of [1, -1]) { b.add(skin(TAIL, { u: s > 0 ? [0.97, 0.5] : [-0.5, -0.97], v: [0.27, 0.62], nu: 7, nv: 6, lift: -0.0045, lo: 2, slant: -s * 0.1 }), paint, {}, P); b.add(skin(TAIL, { u: s > 0 ? [0.47, 0.42] : [-0.42, -0.47], v: [0.27, 0.62], nu: 1, nv: 6, lift: -0.0045, lo: 1, slant: -s * 0.1 }), trim, {}, P); }
    // two-stroke engine on the driver's right: crankcase, finned barrel, clutch, sprocket
    b.add(rbox(0.19, 0.17, 0.25, 0.035, 3), '#a3a8ae', { p: [-0.335, 0.175, -0.24] }, 0.38, 0.85); b.add(cyl(0.062, 0.062, 0.03, 20), '#c81e2a', { p: [-0.225, 0.17, -0.2], r: [0, 0, Math.PI / 2] }, 0.35, 0.5);
    b.add(cyl(0.056, 0.06, 0.19, 16), '#6e747b', { p: [-0.335, 0.345, -0.24] }, 0.45, 0.8); for (let i = 0; i < 8; i++) b.add(rbox(0.158 - Math.abs(i - 3.5) * 0.004, 0.0075, 0.178, 0.004, 1), '#8e949b', { p: [-0.335, 0.265 + i * 0.0225, -0.24] }, 0.36, 0.88);
    b.add(rbox(0.13, 0.04, 0.15, 0.018, 2), '#c81e2a', { p: [-0.335, 0.455, -0.24] }, 0.3, 0.5); b.add(cyl(0.011, 0.011, 0.06, 8), '#f1efe6', { p: [-0.335, 0.5, -0.24] }, 0.5); b.add(tube([[-0.335, 0.53, -0.24], [-0.3, 0.55, -0.32], [-0.2, 0.44, -0.42], [-0.2, 0.2, -0.5]], 0.005, 12, 5), '#d8261c', {}, 0.6);
    b.add(cyl(0.034, 0.034, 0.08, 14), STEEL, { p: [-0.335, 0.28, -0.1], r: [Math.PI / 2, 0, 0] }, 0.3, 0.9); b.add(flesh([[-0.335, 0.285, -0.05, 0.05, 0.05], [-0.35, 0.285, 0.02, 0.075, 0.07], [-0.37, 0.27, 0.13, 0.072, 0.066], [-0.38, 0.25, 0.2, 0.045, 0.042]], { sides: 14, per: 3, square: 3 }), trim === '#ffffff' ? '#1a1c20' : '#c81e2a', {}, 0.4); // airbox
    b.add(new THREE.TorusGeometry(0.093, 0.007, 5, seg_(30, 12)), '#c9a24a', { p: [-0.232, RR, REAR_Z], r: [0, Math.PI / 2, 0] }, 0.35, 0.9); b.add(cyl(0.088, 0.088, 0.006, 26), '#b18f43', { p: [-0.232, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.4, 0.9);
    // tuned exhaust, fat in the middle, sweeping behind the seat to the silencer
    b.add(flesh([[-0.335, 0.33, -0.32, 0.024, 0.024], [-0.34, 0.37, -0.41, 0.03, 0.03], [-0.28, 0.43, -0.5, 0.048, 0.048], [-0.12, 0.45, -0.56, 0.06, 0.06], [0.06, 0.42, -0.6, 0.058, 0.058], [0.18, 0.37, -0.64, 0.034, 0.034]], { sides: 16, per: 4, side: [0, 0, 1] }), '#8a7a6c', {}, 0.26, 0.92); b.add(flesh([[0.18, 0.37, -0.64, 0.045, 0.045], [0.3, 0.33, -0.69, 0.045, 0.045]], { sides: 14, per: 2, side: [0, 0, 1] }), '#b9bdc1', {}, 0.3, 0.9); b.add(limb([0.3, 0.33, -0.69], [0.35, 0.315, -0.71], 0.017), '#3a3d41', {}, 0.5, 0.7);
    // radiator on the left
    b.add(rbox(0.04, 0.3, 0.22, 0.01, 2), '#17191d', { p: [0.365, 0.3, -0.19], r: [0, 0.1, -0.2] }, 0.5, 0.4); for (let i = 0; i < 6; i++) b.add(box(0.046, 0.004, 0.205), '#4a4f55', { p: [0.365 + (i - 2.5) * 0.0082, 0.3 + (i - 2.5) * 0.041, -0.19], r: [0, 0.1, -0.2] }, 0.4, 0.8); for (const y of [-0.152, 0.152]) b.add(rbox(0.05, 0.03, 0.23, 0.013, 2), STEEL, { p: [0.365 + y * 0.2, 0.3 + y, -0.19], r: [0, 0.1, -0.2] }, 0.28, 0.9);
  } else {
    // rental karts wear a bumper all the way round
    const ring = [[0, 0.16, 1.03], [0.42, 0.16, 0.99], [0.7, 0.16, 0.74], [0.745, 0.16, 0.2], [0.745, 0.16, -0.5], [0.6, 0.16, -0.78], [0, 0.16, -0.84], [-0.6, 0.16, -0.78], [-0.745, 0.16, -0.5], [-0.745, 0.16, 0.2], [-0.7, 0.16, 0.74], [-0.42, 0.16, 0.99]];
    b.add(tube(ring, 0.062, 72, 10, true), BLACK, {}, 0.7); b.add(tube(ring.map((p) => [p[0] * 1.012, 0.17, p[2] * 1.012]), 0.056, 72, 8, true), kind === 'electric' ? trim : paint, { s: [1.012, 1, 1.012] }, 0.4);
    b.add(rbox(0.24, 0.12, 0.08, 0.035), BLACK, { p: [0, 0.6, -0.45], r: [-0.25, 0, 0] }, 0.7); b.pair(limb([0.09, 0.28, -0.44], [0.09, 0.58, -0.47], 0.012), STEEL, {}, 0.3, 0.85);
    if (kind === 'rental') {
      b.add(rbox(0.26, 0.24, 0.28, 0.04), '#8f959b', { p: [-0.37, 0.22, -0.22] }, 0.45, 0.75); b.add(rbox(0.2, 0.11, 0.22, 0.05), paint, { p: [-0.37, 0.385, -0.22] }, 0.3); b.add(cyl(0.075, 0.075, 0.08, 18), BLACK, { p: [-0.37, 0.32, -0.39], r: [Math.PI / 2, 0, 0] }, 0.6); for (let i = 0; i < 4; i++) b.add(rbox(0.05, 0.007, 0.2, 0.003, 1), '#747a81', { p: [-0.5, 0.17 + i * 0.03, -0.22] }, 0.4, 0.85);
      b.add(cyl(0.05, 0.05, 0.24, 14), '#a8aaa8', { p: [-0.34, 0.29, -0.6], r: [0, 0, Math.PI / 2] }, 0.4, 0.8);
    } else {
      b.pair(rbox(0.2, 0.2, 0.52, 0.03), DARK, { p: [0.37, 0.19, -0.05] }, 0.4, 0.35); b.pair(rbox(0.15, 0.012, 0.42, 0.005, 1), '#38c6d9', { p: [0.37, 0.296, -0.05] }, 0.4, 0, 0.5);
      b.add(cyl(0.085, 0.085, 0.22, 20), STEEL, { p: [-0.12, 0.2, -0.6], r: [0, 0, Math.PI / 2] }, 0.3, 0.9); b.add(rbox(0.7, 0.028, 0.02, 0.008, 1), '#ff2b2b', { p: [0, 0.25, -0.89] }, 0.4, 0, 1.6);
    }
  }
  return b.build();
}

function noseGeo(kind, paint, trim) { // detachable front fairing. The mesh pivots at [0, 0.16, 0.8]
  const b = new Bag(), k = kind === 'sprint' ? 1 : 0.9, f = (u, v) => { const p = NOSE(u, v); return [p[0] * k, p[1] - 0.16, (p[2] - 0.8) * k - (1 - k) * 0.5]; }, add = (o, c, r = 0.26) => b.add(skin(f, o), c, {}, r);
  add({ u: [-1, 1], nu: 26, nv: 9 }, paint); b.add(skin((u, v) => { const p = f(u, 1); return [p[0] * (1 - 0.05 * v), p[1] - 0.002 - 0.022 * v * v, p[2] - 0.04 * v]; }, { u: [-1, 1], nu: 26, nv: 2, lo: 2 }), paint, {}, 0.3); // rolled top edge
  add({ u: [-0.99, 0.99], v: [0, 0.2], nu: 22, nv: 2, lift: 0.003, lo: 2 }, '#1a1c20', 0.45); for (const s of [1, -1]) { add({ u: s > 0 ? [0.3, 0.42] : [-0.42, -0.3], v: [0.22, 0.99], nu: 2, nv: 6, lift: 0.0025, slant: s * 0.2, lo: 2 }, trim); add({ u: s > 0 ? [0.47, 0.52] : [-0.52, -0.47], v: [0.22, 0.99], nu: 1, nv: 6, lift: 0.0025, slant: s * 0.2, lo: 1 }, trim); }
  return b.build();
}
function panelGeo(paint, trim) { const b = new Bag(); b.add(skin(PANEL, { u: [1, -1], nu: 10, nv: 12 }), paint, {}, 0.26); for (const s of [1, -1]) { b.add(skin((u, v) => { const p = PANEL(s, u); return [p[0] + s * 0.004 * v, p[1] - 0.045 * v * (0.45 + 0.55 * u), p[2]]; }, { nu: 10, nv: 2, lo: 2 }), trim, {}, 0.3); b.add(skin(PANEL, { u: s > 0 ? [0.96, 0.8] : [-0.8, -0.96], v: [0.03, 0.97], nu: 1, nv: 10, lift: 0.002, lo: 1 }), trim, {}, 0.28); } b.add(skin(PANEL, { u: [0.74, -0.74], v: [0.06, 0.2], nu: 4, nv: 2, lift: 0.002, lo: 1 }), trim, {}, 0.28); return b; }

function suitGeo(suit, trim) { // upper body: reclined in the seat, broad at the shoulders, creased at the waist
  const b = new Bag(), q = 0.88, line = trim === suit ? '#17181a' : trim;
  b.add(flesh([[0, 0.17, -0.105, 0.15, 0.085], [0, 0.25, -0.15, 0.152, 0.098], [0, 0.35, -0.198, 0.166, 0.108], [0, 0.46, -0.25, 0.188, 0.118], [0, 0.55, -0.262, 0.178, 0.1], [0, 0.605, -0.258, 0.115, 0.078]], { sides: 22, per: 4, fold: 0.022, square: 2.5 }), suit, {}, q);
  b.pair(flesh([[0.1, 0.6, -0.255, 0.05, 0.06], [0.165, 0.582, -0.248, 0.062, 0.068], [0.215, 0.55, -0.235, 0.06, 0.066]], { sides: 12, per: 3, side: [0, 0, 1] }), line, {}, q); // shoulder panels
  b.add(flesh([[0, 0.21, -0.052, 0.006, 0.006], [0, 0.34, -0.09, 0.006, 0.006], [0, 0.46, -0.131, 0.006, 0.006], [0, 0.56, -0.165, 0.006, 0.006]], { sides: 6, per: 3 }), line, {}, 0.6); b.add(flesh([[-0.166, 0.2, -0.155, 0.02, 0.02], [0, 0.185, -0.045, 0.02, 0.012], [0.166, 0.2, -0.155, 0.02, 0.02]], { sides: 6, per: 5, side: [0, 1, 0] }), '#17181a', {}, 0.75); // zip and belt
  b.pair(rbox(0.07, 0.035, 0.012, 0.004, 1), '#f2f1ea', { p: [0.085, 0.47, -0.128], r: [-0.28, 0.22, 0] }, 0.7); b.add(rbox(0.2, 0.05, 0.01, 0.004, 1), '#f2f1ea', { p: [0, 0.5, -0.368], r: [0.1, 0, 0] }, 0.7); // sponsor patches
  b.add(flesh([[0, 0.6, -0.245, 0.062, 0.06], [0, 0.68, -0.215, 0.056, 0.056]], { sides: 12, per: 2 }), '#17181a', {}, 0.9);
  b.add(new THREE.TorusGeometry(0.103, 0.041, seg_(10, 5), seg_(26, 10)), '#17181a', { p: [0, 0.65, -0.222], r: [Math.PI / 2 - 0.3, 0, 0], s: [1.16, 1.0, 1.0] }, 0.92); b.add(rbox(0.09, 0.028, 0.012, 0.004, 1), line, { p: [0, 0.652, -0.352], r: [0.3, 0, 0] }, 0.7); return b.build(); // neck collar
}

// Helmet: an egg-shaped shell with a jutting chin bar and a wide visor. lon 0 is straight ahead, lat up from the eye line.
const HELM = (lon, lat) => { const c = Math.cos(lat), s = Math.sin(lat), fx = Math.sin(lon), fz = Math.cos(lon), low = Math.min(1, Math.max(0, -lat / 0.75)), front = Math.max(0, fz); let x = fx * c * 0.129 * (1 - 0.07 * low), y = s * (lat > 0 ? 0.143 : 0.15), z = fz * c * (fz > 0 ? 0.138 : 0.15); z += 0.036 * low * front ** 1.6 * Math.min(1, c * 1.6) + (fz < 0 ? -0.012 * Math.max(0, lat) * -fz : 0); y = Math.max(y, -0.128 - 0.012 * front * low); return [x, y, z]; };
function headGeo(shell, trim) {
  const b = new Bag(), add = (o, c, r = 0.16, m = 0) => b.add(skin(HELM, o), c, {}, r, m), P2 = Math.PI, second = trim === '#17181a' ? '#c81e2a' : trim;
  add({ u: [-P2, P2], v: [-1.25, P2 / 2], nu: 34, nv: 22 }, shell); b.add(skin((u, v) => { const p = HELM(u, -1.02); return [p[0] * (1 - 0.35 * v), p[1] - 0.004, p[2] * (1 - 0.35 * v)]; }, { u: [-P2, P2], nu: 24, nv: 1, lo: 1 }), '#1a1c20', {}, 0.9);
  add({ u: [-P2, P2], v: [-0.98, -0.78], nu: 30, nv: 2, lift: 0.002, lo: 2 }, '#1a1c20', 0.5); // rubber edge
  const sweep = (from, to, y0, y1, w0, w1, c) => { for (const s of [1, -1]) b.add(skin((u, v) => { const t = s > 0 ? u : 1 - u, m = t * t * (3 - 2 * t); return HELM(s * (from + (to - from) * t), y0 + (y1 - y0) * m + (v - 0.5) * (w0 + (w1 - w0) * t)); }, { nu: 18, nv: 3, lift: 0.002, lo: 3 }), c, {}, 0.16); };
  sweep(0.35, 2.95, 0.66, 0.34, 0.05, 0.3, second); sweep(0.62, 2.95, 0.86, 0.72, 0.03, 0.14, trim); sweep(0.5, 2.7, -0.6, 0.0, 0.26, 0.1, trim); sweep(1.5, 2.95, -0.62, -0.3, 0.05, 0.16, second); // stripes that rise from the chin and brow and widen towards the back
  add({ u: [-1.36, 1.36], v: [-0.3, 0.5], nu: 22, nv: 7, lift: 0.0025 }, '#0b0d10', 0.8); // eye port
  add({ u: [-1.3, 1.3], v: [-0.245, 0.47], nu: 22, nv: 8, lift: 0.0085 }, '#10161f', 0.05, 0.85); add({ u: [-1.22, 1.22], v: [0.33, 0.475], nu: 20, nv: 2, lift: 0.0102, lo: 2 }, second, 0.25); // tinted visor and sun strip
  b.pair(cyl(0.021, 0.021, 0.012, 14), DARK, { p: [0.131, 0.012, 0.022], r: [0, 0, Math.PI / 2] }, 0.35, 0.5); b.pair(cyl(0.008, 0.008, 0.016, 8), STEEL, { p: [0.133, 0.012, 0.022], r: [0, 0, Math.PI / 2] }, 0.3, 0.9);
  b.pair(rbox(0.034, 0.011, 0.012, 0.004, 1), '#0b0d10', { p: [0.036, -0.083, 0.139], r: [0.2, 0.28, 0] }, 0.8); b.pair(rbox(0.03, 0.006, 0.012, 0.003, 1), '#0b0d10', { p: [0.045, 0.1115, 0.078], r: [0.75, 0.25, -0.2] }, 0.8); // chin and brow vents
  b.add(skin((u, v) => { const p = HELM(P2 + u * 0.62, 0.5 - v * 0.2); return [p[0], p[1] + 0.012 * v, p[2] - 0.026 * v * (1 - u * u * 0.6)]; }, { u: [-1, 1], nu: 10, nv: 3, lo: 2 }), trim, {}, 0.25); return b.build(); // rear lip
}

function steerGeo(glove) { // the wheel with both hands on it, so they turn together
  const b = new Bag(), R0 = 0.15; b.add(new THREE.TorusGeometry(R0, 0.0145, seg_(10, 4), seg_(34, 12), Math.PI * 1.6), BLACK, { r: [0, 0, -Math.PI * 0.3] }, 0.85); b.add(limb([-0.088, -0.121, 0], [0.088, -0.121, 0], 0.0145), BLACK, {}, 0.85);
  b.add(rbox(0.27, 0.034, 0.007, 0.003, 1), STEEL, { p: [0, 0.012, 0] }, 0.3, 0.85); b.add(rbox(0.034, 0.12, 0.007, 0.003, 1), STEEL, { p: [0, -0.055, 0] }, 0.3, 0.85); b.add(rbox(0.13, 0.082, 0.026, 0.011, 2), '#1c1f23', { p: [0, 0.03, -0.018] }, 0.45); b.add(box(0.1, 0.046, 0.004), '#b9c4ab', { p: [0, 0.033, -0.033] }, 0.35, 0, 0.35);
  for (const s of [1, -1]) { // four fingers round the rim, thumb inside, back of the hand towards the driver
    const a0 = 0.16, X = Math.cos(a0) * R0 * s, Y = Math.sin(a0) * R0; b.add(flesh([[X + s * 0.012, Y - 0.05, -0.05, 0.026, 0.032], [X + s * 0.016, Y - 0.02, -0.036, 0.031, 0.041], [X + s * 0.012, Y + 0.022, -0.026, 0.027, 0.037]], { sides: 10, per: 3 }), glove, {}, 0.8);
    for (let i = 0; i < 4; i++) { const y = Y - 0.034 + i * 0.0205; b.add(flesh([[X + s * 0.024, y, -0.028, 0.0098, 0.0098], [X + s * 0.027, y, 0.006, 0.0098, 0.0098], [X + s * 0.006, y, 0.026, 0.0095, 0.0095], [X - s * 0.016, y, 0.013, 0.0085, 0.0085]], { sides: 7, per: 2 }), glove, {}, 0.8); }
    b.add(flesh([[X - s * 0.004, Y + 0.008, -0.034, 0.012, 0.012], [X - s * 0.024, Y + 0.036, -0.018, 0.0105, 0.0105], [X - s * 0.026, Y + 0.052, -0.004, 0.009, 0.009]], { sides: 7, per: 2 }), glove, {}, 0.8);
  } return b.build();
}
const armGeo = (c, band) => { const b = new Bag(); b.add(flesh([[0, 0, -0.02, 0.062, 0.062], [0, 0, 0.3, 0.06, 0.063], [0, 0, 0.68, 0.052, 0.054], [0, 0, 1.0, 0.047, 0.048]], { sides: 12, per: 4, fold: 0.03 }), c, {}, 0.88); b.add(flesh([[0, 0, 0.36, 0.0645, 0.067], [0, 0, 0.6, 0.0595, 0.0615]], { sides: 12, per: 2, caps: false }), band, {}, 0.85); return b.build(); };
const foreGeo = (c, glove, band) => { const b = new Bag(); b.add(flesh([[0, 0, -0.03, 0.053, 0.053], [0, 0, 0.12, 0.0525, 0.052], [0, 0, 0.4, 0.045, 0.044], [0, 0, 0.62, 0.037, 0.036]], { sides: 12, per: 4, fold: 0.03 }), c, {}, 0.88); b.add(flesh([[0, 0, 0.57, 0.049, 0.048], [0, 0, 0.7, 0.0445, 0.0435]], { sides: 12, per: 1, caps: false }), band, {}, 0.85); b.add(flesh([[0, 0, 0.64, 0.039, 0.038], [0, 0, 0.82, 0.034, 0.03], [0, 0, 0.97, 0.031, 0.027]], { sides: 10, per: 2 }), glove, {}, 0.8); return b.build(); };

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _eu = new THREE.Euler(), Z = new THREE.Vector3(0, 0, 1);

// A few hundred triangles that read as the same kart from 25 m away, wheels included.
function farGeo(kind, paint, trim, suit, shell) {
  const b = new Bag(), B1 = (w, h, d, c, x, y, z, r = 0) => b.add(box(w, h, d), c, { p: [x, y, z], r: [r, 0, 0] }, 0.6); setDetail(0.3);
  B1(0.6, 0.05, 1.5, DARK, 0, 0.08, 0.05); B1(1.0, 0.16, 0.2, paint, 0, 0.17, 0.86); B1(0.3, 0.14, 0.18, paint, 0, 0.3, 0.86); for (const s of [1, -1]) { B1(0.2, 0.18, 0.68, paint, s * 0.56, 0.155, 0.04); B1(0.205, 0.06, 0.685, '#1a1c20', s * 0.56, 0.09, 0.04); B1(0.205, 0.12, 0.09, trim, s * 0.562, 0.17, 0.09); }
  B1(0.29, 0.02, 0.56, paint, 0, 0.5, 0.66, 0.5); if (kind === 'sprint') { B1(1.32, 0.22, 0.09, '#17191c', 0, 0.17, -0.81); for (const s of [1, -1]) B1(0.34, 0.2, 0.09, paint, s * 0.46, 0.31, -0.815); B1(0.2, 0.36, 0.26, '#8a9097', -0.335, 0.28, -0.24); B1(0.4, 0.11, 0.11, '#8a7a6c', -0.05, 0.42, -0.57); B1(0.05, 0.34, 0.24, '#1f2226', 0.36, 0.33, -0.13); }
  else { const c = kind === 'electric' ? trim : paint; for (const s of [1, -1]) B1(0.12, 0.13, 1.6, c, s * 0.745, 0.17, 0.08); B1(1.4, 0.13, 0.12, c, 0, 0.17, -0.83); B1(1.2, 0.13, 0.12, c, 0, 0.17, 1.0); B1(0.28, 0.32, 0.3, kind === 'electric' ? DARK : '#8f959b', -0.37, 0.25, -0.22); }
  B1(0.18, 0.15, 0.02, '#ffd400', 0, 0.18, kind === 'sprint' ? -0.862 : -0.9); B1(0.42, 0.42, 0.09, kind === 'sprint' ? '#6f757c' : '#1b1d21', 0, 0.32, -0.36, -0.3);
  b.add(flesh([[0, 0.12, -0.13, 0.16, 0.1], [0, 0.4, -0.23, 0.18, 0.11], [0, 0.6, -0.255, 0.13, 0.08]], { sides: 8, per: 2 }), suit, {}, 0.8); for (const s of [1, -1]) { b.add(limb([s * 0.2, 0.565, -0.23], [s * 0.29, 0.45, 0.02], 0.056), suit, {}, 0.8); b.add(limb([s * 0.29, 0.45, 0.02], [s * 0.15, 0.56, 0.26], 0.043), suit, {}, 0.8); b.add(limb([s * 0.1, 0.2, -0.08], [s * 0.18, 0.41, 0.28], 0.08), '#1f2227', {}, 0.8); b.add(limb([s * 0.18, 0.41, 0.28], [s * 0.13, 0.2, 0.62], 0.055), '#1f2227', {}, 0.8); }
  b.add(new THREE.SphereGeometry(0.14, 10, 8), shell, { p: [0, 0.79, -0.165] }, 0.25); B1(0.22, 0.075, 0.1, '#10161f', 0, 0.8, -0.07); B1(0.24, 0.05, 0.22, '#17181a', 0, 0.655, -0.22);
  for (const s of [1, -1]) { b.add(new THREE.CylinderGeometry(FR, FR, 0.13, 9), RUBBER, { p: [s * FX, FR, FRONT_Z], r: [0, 0, Math.PI / 2] }, 0.9); b.add(new THREE.CylinderGeometry(RR, RR, 0.21, 9), RUBBER, { p: [s * RX, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.9); }
  setDetail(1); return b.build();
}
export const LOD = { near: 26, shadows: true }; // phones only: detailed rivals inside this distance


export class KartModel {
  constructor(cls, driver, slot, wheels, paint, { lite = false, detail = paint ? 1 : 0.42 } = {}) {
    setDetail(lite && !paint ? 0.24 : detail); this.slot = slot; this.wheels = wheels; const color = paint || driver.color, trim = color === driver.trim ? '#17181a' : driver.trim, G = (this.root = new THREE.Group()), B = (this.body = new THREE.Group()); G.add(B);
    const M = (g, p) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; (p || B).add(m); return m; };
    const dark = color === '#25282d' || color === '#17181a', suit = dark ? '#d9dade' : color, band = trim === suit ? '#17181a' : trim, glove = '#1b1d20', chassis = M(bodyGeo(cls.body, color, trim, suit)); M(panelGeo(color, trim).build()); chassis.receiveShadow = true;
    this.nose = M(noseGeo(cls.body, color, trim)); this.nose.position.set(0, 0.16, 0.8);
    const id = driver.id ?? DRIVERS.indexOf(driver), rearZ = cls.body === 'sprint' ? -0.858 : -0.915;
    const pl = new THREE.Mesh(plate(id, [{ p: [0, 0.572, 0.575], r: [-1.08, 0, 0], w: 0.17, h: 0.19 }, { p: [0.6665, 0.142, -0.13], r: [0, Math.PI / 2, 0], w: 0.18, h: 0.125 }, { p: [-0.6665, 0.142, -0.13], r: [0, -Math.PI / 2, 0], w: 0.18, h: 0.125 }, { p: [0, cls.body === 'sprint' ? 0.18 : 0.17, rearZ], r: [0, Math.PI, 0], w: 0.19, h: 0.16 }]), plateMat); B.add(pl);
    this.torso = new THREE.Group(); B.add(this.torso); M(suitGeo(suit, trim), this.torso);
    this.head = M(headGeo(driver.helmet, trim === driver.helmet ? color : trim), this.torso); this.head.position.set(0, 0.79, -0.165);
    this.steer = new THREE.Group(); this.steer.position.set(0, 0.55, 0.285); this.steer.rotation.x = 0.8; B.add(this.steer); setDetail(paint ? Math.max(detail, 0.9) : lite ? 0.24 : detail); this.wheel = M(steerGeo(glove), this.steer);
    setDetail(paint ? Math.max(detail, 0.9) : lite ? 0.24 : detail); const ag = armGeo(suit, band), fg = foreGeo(suit, glove, band); this.arms = [1, -1].map((s) => ({ s, up: M(ag), fore: M(fg) })); this.spin = [0, 0]; this.roll = 0; this.lean = 0; this.look = 0; this.drop = 0; this.bump = 0; setDetail(1);
    if (lite && !paint) this.simplify(farGeo(cls.body, color, trim, suit, driver.helmet), pl);
    else if (lite) for (const { up, fore } of this.arms) up.castShadow = fore.castShadow = this.wheel.castShadow = false;
  }
  simplify(farGeometry, plates) { // rivals on phones: one mesh up close, a simpler one far off
    const B = this.body, wheels = this.wheels; this.wheels = null; this.update({ x: 0, y: 0, z: 0, h: 0, u: 0, v: 0, r: 0, ax: 0, ay: 0, steer: 0, lift: 0, off: 0, fairing: 1, surfL: 'road', surfR: 'road', cls: { idle: 0 } }, 0, 1, 0, true); this.root.updateMatrixWorld(true); this.wheels = wheels;
    const parts = []; B.traverse((o) => { if (o.isMesh && o !== plates) parts.push({ geometry: o.geometry, matrix: o.matrixWorld.clone() }); }); const near = new THREE.Mesh(fuse(parts), matLite), far = new THREE.Mesh(farGeometry, matLite); for (const p of parts) p.geometry.dispose();
    for (const c of [...B.children]) if (c !== plates) B.remove(c); far.castShadow = true; B.add(near, far); this.simple = { near, far, plates };
  }
  dispose() { this.root.removeFromParent(); this.root.traverse((o) => o.geometry && o.geometry.dispose()); }

  // k: kart physics state, slope: road gradient at the kart
  update(k, slope, dt, time, near = true) {
    const R = this.root, B = this.body, ease = (r) => 1 - Math.exp(-dt * r), gl = clamp(k.ay / 20, -1, 1);
    const e = k.ex || 0, sh = Math.sin(k.h), ch = Math.cos(k.h); // carry the last physics step forward to this frame
    R.position.set(k.x + (sh * k.u + ch * k.v) * e, k.y + slope * k.u * e, k.z + (ch * k.u - sh * k.v) * e); R.rotation.set(-Math.atan(slope), k.h + k.r * e, 0, 'YXZ');
    // the whole kart tips onto its outside wheels: that is the inside rear lifting
    const wantRoll = -Math.sign(k.steer || k.ay) * k.lift * 0.05 * Math.min(1, Math.abs(k.u) / 6); this.roll += (wantRoll - this.roll) * ease(12);
    const kerb = (k.surfL === 'kerb' ? 1 : 0) + (k.surfR === 'kerb' ? 1 : 0), rough = kerb ? 0.008 : k.off ? 0.012 : 0.0012, sp = Math.min(1, Math.abs(k.u) / 12);
    const buzz = Math.sin(time * 61 + this.slot) * rough * sp + Math.sin(time * 97 + this.slot * 3) * rough * 0.6 * sp + (k.cls.idle ? Math.sin(time * 140) * 0.0009 : 0);
    B.rotation.z = this.roll + buzz * 0.8; B.rotation.x = clamp(-k.ax * 0.0011, -0.02, 0.02); B.position.y = Math.abs(Math.sin(this.roll)) * RX + Math.abs(buzz) + (kerb ? 0.018 * sp : 0);
    if (this.simple) { const q = this.simple; q.near.visible = q.plates.visible = near; q.far.visible = !near || LOD.shadows; q.far.material = near ? unseen : matLite; // up close the simple shape stays on, unseen, just to cast the shadow
      this.roll2(k, dt, near); return; }
    this.lean += (gl - this.lean) * ease(7); this.torso.rotation.z = this.lean * 0.11 - this.roll * 0.4; this.torso.position.x = -this.lean * 0.02; this.torso.rotation.x = clamp(-k.ax * 0.0035, -0.05, 0.07);
    this.look += (clamp(k.steer * 1.5 + k.r * 0.16, -0.7, 0.7) - this.look) * ease(9); this.head.rotation.set(-this.torso.rotation.x + 0.05, this.look, -this.lean * 0.18, 'YXZ');
    this.wheel.rotation.z = -k.steer * 2.3; // steering left (positive) turns the wheel anticlockwise as the driver sees it, about 60 degrees at full lock
    // a hard front impact knocks the fairing off its mounts
    this.drop += ((k.fairing ? 0 : 1) - this.drop) * ease(10); this.nose.rotation.set(this.drop * 0.24, 0, this.drop * 0.1); this.nose.position.set(this.drop * 0.03, 0.16 - this.drop * 0.055, 0.8 - this.drop * 0.09);
    this.steer.updateMatrix(); this.wheel.updateMatrix(); _m.multiplyMatrices(this.steer.matrix, this.wheel.matrix);
    for (const { s, up, fore } of this.arms) {
      up.visible = fore.visible = near; if (!near) continue;
      _a.set(s * 0.205, 0.555, -0.235).applyAxisAngle(Z, this.torso.rotation.z); _h.set(s * 0.163, -0.012, -0.052).applyMatrix4(_m); // shoulder, wrist
      const L1 = 0.275, L2 = 0.262, d = Math.min(_a.distanceTo(_h), L1 + L2 - 0.005), h = Math.sqrt(Math.max(0, L1 * L1 - (d / 2) ** 2)); _e.addVectors(_a, _h).multiplyScalar(0.5); _v.set(s * 0.62, -0.76, -0.04).normalize(); _e.addScaledVector(_v, h);
      up.position.copy(_a); up.quaternion.setFromUnitVectors(Z, _v.subVectors(_e, _a).normalize()); up.scale.set(1, 1, _a.distanceTo(_e)); fore.position.copy(_e); fore.quaternion.setFromUnitVectors(Z, _v.subVectors(_h, _e).normalize()); fore.scale.set(1, 1, _e.distanceTo(_h));
    }
    this.roll2(k, dt, true);
  }
  roll2(k, dt, show) { // wheels
    const R = this.root, B = this.body, W = this.wheels; if (!W) return; const slot = W.slots[this.slot]; slot.on = show; if (!show) return;
    this.spin[0] += (k.u / FR) * dt; this.spin[1] += (k.w ?? k.u / RR) * dt; // the axle's own speed: it locks and spins for real
    R.updateMatrix(); B.updateMatrix(); _m.multiplyMatrices(R.matrix, B.matrix);
    for (const [n, s] of [[0, 1], [1, -1]]) {
      const inner = Math.sign(k.steer) === s ? 1.18 : 0.88; _eu.set(this.spin[0], k.steer * inner, 0, 'YXZ'); slot.m[n].compose(_v.set(s * FX, FR, FRONT_Z), _q.setFromEuler(_eu), _s.set(s, 1, 1)).premultiply(_m);
      _eu.set(this.spin[1], 0, 0, 'YXZ'); slot.m[n + 2].compose(_v.set(s * RX, RR, REAR_Z), _q.setFromEuler(_eu), _s.set(s, 1, 1)).premultiply(_m);
    }
  }
}
export const WHEELS = { FX, RX, FRONT_Z, REAR_Z };
