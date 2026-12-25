// Kart and driver models. Forward is +z, the driver's left is +x. Real proportions, in metres.
import * as THREE from '../vendor/three.module.js';
import { Bag, rbox, tube, limb, lathe, cyl, box, kitMaterial, canvasTexture, setDetail, fuse, seg_ } from './geo.js';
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
  setDetail(detail);
  const b = new Bag(), h = w / 2, r = 0.066, at = { r: [0, 0, Math.PI / 2] };
  b.add(lathe([[r + 0.004, -h * 0.82], [R * 0.78, -h * 0.98], [R * 0.93, -h * 0.94], [R * 0.985, -h * 0.78], [R, -h * 0.5], [R, h * 0.5], [R * 0.985, h * 0.78], [R * 0.93, h * 0.94], [R * 0.78, h * 0.98], [r + 0.004, h * 0.82]], 28), RUBBER, at, 0.86);
  for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(R * 0.8, 0.0035, seg_(5, 3), seg_(40, 14)), '#ffd400', { p: [s * h * 0.985, 0, 0], r: [0, Math.PI / 2, 0] }, 0.7);
  b.add(lathe([[0.022, h * 0.25], [0.05, h * 0.2], [r - 0.004, h * 0.8], [r + 0.006, h * 0.86], [r + 0.006, -h * 0.86], [r - 0.004, -h * 0.8], [0.05, -h * 0.05], [0.022, 0]], 20), rim, at, 0.32, 0.9);
  b.add(cyl(0.026, 0.026, w * 0.7, 10), DARK, at, 0.5, 0.6);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283; b.add(cyl(0.007, 0.007, w * 0.5, 6), STEEL, { p: [0, Math.cos(a) * 0.036, Math.sin(a) * 0.036], r: [0, 0, Math.PI / 2] }, 0.4, 0.8); }
  setDetail(1); return b.build();
}

export class Wheels { // every wheel in the race, drawn in two calls. Karts that are far away leave theirs out
  constructor(count, scene, lite = false) {
    this.front = new THREE.InstancedMesh(wheelGeo(FR, 0.13, '#c9a24a', lite ? 0.36 : 0.6), mat, count * 2); this.rear = new THREE.InstancedMesh(wheelGeo(RR, 0.21, '#c9a24a', lite ? 0.36 : 0.6), mat, count * 2);
    this.slots = Array.from({ length: count }, () => ({ on: false, m: Array.from({ length: 4 }, () => new THREE.Matrix4()) }));
    for (const m of [this.front, this.rear]) { m.castShadow = true; m.frustumCulled = false; scene.add(m); } this.scene = scene;
  }
  dispose() { for (const m of [this.front, this.rear]) { this.scene.remove(m); m.geometry.dispose(); m.dispose(); } }
  flush() { let n = 0; for (const s of this.slots) if (s.on) { this.front.setMatrixAt(n, s.m[0]); this.front.setMatrixAt(n + 1, s.m[1]); this.rear.setMatrixAt(n, s.m[2]); this.rear.setMatrixAt(n + 1, s.m[3]); n += 2; } this.front.count = this.rear.count = n; this.front.instanceMatrix.needsUpdate = this.rear.instanceMatrix.needsUpdate = true; }
}

function bodyGeo(kind, paint, trim) {
  const b = new Bag(), rental = kind !== 'sprint', frame = rental ? '#30343a' : trim === '#ffffff' ? '#d9dde1' : '#8d949c', P = 0.28;
  // chassis: rails, cross members, floor tray, axle
  for (const s of [1, -1]) {
    b.add(tube([[s * 0.33, 0.075, -0.6], [s * 0.33, 0.075, -0.2], [s * 0.27, 0.07, 0.25], [s * 0.24, 0.07, 0.62], [s * 0.16, 0.075, 0.82]], 0.016), frame, {}, 0.35, 0.7);
    b.add(tube([[s * 0.24, 0.08, 0.56], [s * 0.36, 0.1, 0.6], [s * 0.45, 0.125, 0.6]], 0.016, 10), frame, {}, 0.35, 0.7);
    b.add(tube([[s * 0.3, 0.09, 0.34], [s * 0.52, 0.11, 0.3], [s * 0.54, 0.11, -0.16], [s * 0.33, 0.09, -0.22]], 0.012, 20), STEEL, {}, 0.35, 0.8);
    b.add(limb([s * 0.03, 0.1, 0.56], [s * 0.43, 0.12, 0.54], 0.008), STEEL, {}, 0.3, 0.9);
  }
  for (const z of [-0.55, -0.12, 0.3, 0.7]) b.add(cyl(0.015, 0.015, z > 0.5 ? 0.42 : 0.62, 8), frame, { p: [0, 0.075, z], r: [0, 0, Math.PI / 2] }, 0.35, 0.7);
  b.add(rbox(0.54, 0.012, 0.9, 0.005, 1), DARK, { p: [0, 0.055, 0.36] }, 0.7, 0.2);
  b.add(cyl(0.025, 0.025, 1.1, 12), STEEL, { p: [0, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.28, 0.95);
  b.add(cyl(0.095, 0.095, 0.008, 24), STEEL, { p: [0.2, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.3, 0.95); b.add(rbox(0.05, 0.08, 0.1, 0.015), '#c81e2a', { p: [0.2, RR + 0.09, REAR_Z + 0.03] }, 0.4, 0.3);
  // seat and steering column
  const seat = new THREE.CylinderGeometry(0.235, 0.2, 0.46, 20, 4, true, Math.PI * 0.42, Math.PI * 1.16);
  b.add(seat, rental ? BLACK : '#3b3f45', { p: [0, 0.36, -0.17], r: [-0.24, 0, 0], s: [0.92, 1, 1.02] }, 0.42); b.add(rbox(0.36, 0.07, 0.36, 0.03), rental ? BLACK : '#3b3f45', { p: [0, 0.125, -0.12], r: [0.12, 0, 0] }, 0.5);
  b.add(limb([0, 0.1, 0.64], [0, 0.46, 0.3], 0.011), STEEL, {}, 0.35, 0.9); b.add(rbox(0.2, 0.16, 0.2, 0.05), '#e6e4d8', { p: [0, 0.15, 0.32] }, 0.35);
  for (const s of [1, -1]) b.add(rbox(0.06, 0.13, 0.02, 0.008, 1), STEEL, { p: [s * 0.15, 0.17, 0.79], r: [-0.4, 0, 0] }, 0.4, 0.8);
  // side pods, a painted upper with a trim flash
  const podBend = (v) => { const t = (v.z + 0.35) / 0.7; v.x *= 1 - 0.1 * (1 - t); v.y += v.y > 0 ? -0.06 * Math.max(0, t - 0.55) * 2 : 0; if (v.x > 0 && v.y > 0) v.y -= v.x * 0.25; };
  b.pair(rbox(0.25, 0.2, 0.7, 0.07, 4, podBend), paint, { p: [0.535, 0.18, 0.075] }, P); b.pair(rbox(0.256, 0.05, 0.705, 0.024, 2, podBend), trim, { p: [0.538, 0.125, 0.075] }, P);
  if (kind === 'sprint') {
    // rear bumper
    b.add(rbox(1.3, 0.19, 0.13, 0.055, 4, (v) => { v.z += 0.16 * (Math.abs(v.x) / 0.65) ** 3; }), BLACK, { p: [0, 0.18, -0.75] }, 0.55); b.pair(rbox(0.3, 0.1, 0.02, 0.01, 1), paint, { p: [0.4, 0.19, -0.79], r: [0, -0.18, 0] }, P);
    // two-stroke engine on the driver's right
    b.add(rbox(0.19, 0.2, 0.25, 0.035), '#a9aeb4', { p: [-0.33, 0.19, -0.24] }, 0.42, 0.8);
    for (let i = 0; i < 5; i++) b.add(rbox(0.165 - i * 0.004, 0.014, 0.185, 0.006, 1), '#8a9097', { p: [-0.33, 0.31 + i * 0.024, -0.24] }, 0.4, 0.85);
    b.add(rbox(0.14, 0.05, 0.16, 0.02), '#c81e2a', { p: [-0.33, 0.445, -0.24] }, 0.3, 0.5); b.add(cyl(0.012, 0.012, 0.07, 8), '#f1efe6', { p: [-0.33, 0.5, -0.24] }, 0.5);
    b.add(cyl(0.036, 0.036, 0.09, 14), STEEL, { p: [-0.33, 0.29, -0.4], r: [Math.PI / 2, 0, 0] }, 0.35, 0.9); b.add(rbox(0.16, 0.13, 0.22, 0.045), BLACK, { p: [-0.33, 0.33, -0.55] }, 0.6); for (const x of [-0.29, -0.37]) b.add(cyl(0.022, 0.026, 0.08, 10), BLACK, { p: [x, 0.42, -0.6], r: [0.9, 0, 0] }, 0.6);
    // tuned exhaust
    b.add(tube([[-0.35, 0.34, -0.14], [-0.4, 0.35, -0.02], [-0.48, 0.33, -0.02], [-0.5, 0.32, -0.12]], 0.024, 18, 10), '#c5c2ba', {}, 0.25, 0.95);
    b.add(lathe([[0.024, 0], [0.052, 0.12], [0.058, 0.2], [0.058, 0.27], [0.026, 0.4], [0.022, 0.42]], 18), '#c5c2ba', { p: [-0.5, 0.32, -0.11], r: [-Math.PI / 2, 0, 0] }, 0.24, 0.95); b.add(cyl(0.036, 0.036, 0.24, 14), DARK, { p: [-0.4, 0.31, -0.62], r: [0, 0, Math.PI / 2 - 0.2] }, 0.4, 0.7);
    b.add(cyl(0.085, 0.085, 0.01, 22), '#c9a24a', { p: [-0.23, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.35, 0.9);
    // radiator on the left
    b.add(rbox(0.045, 0.36, 0.25, 0.012, 2), '#1f2226', { p: [0.36, 0.34, -0.14], r: [0, 0.1, -0.16] }, 0.55, 0.5); for (const y of [-0.18, 0.18]) b.add(rbox(0.055, 0.035, 0.26, 0.015, 2), STEEL, { p: [0.36 + y * 0.16, 0.34 + y, -0.14], r: [0, 0.1, -0.16] }, 0.3, 0.9);
  } else {
    // rental karts wear a bumper all the way round
    const ring = [[0, 0.16, 1.03], [0.42, 0.16, 0.99], [0.7, 0.16, 0.74], [0.745, 0.16, 0.2], [0.745, 0.16, -0.5], [0.6, 0.16, -0.78], [0, 0.16, -0.84], [-0.6, 0.16, -0.78], [-0.745, 0.16, -0.5], [-0.745, 0.16, 0.2], [-0.7, 0.16, 0.74], [-0.42, 0.16, 0.99]];
    b.add(tube(ring, 0.062, 72, 10, true), BLACK, {}, 0.7); b.add(tube(ring.map((p) => [p[0] * 1.012, 0.17, p[2] * 1.012]), 0.056, 72, 8, true), kind === 'electric' ? trim : paint, { s: [1.012, 1, 1.012] }, 0.45);
    b.add(rbox(0.24, 0.12, 0.08, 0.035), BLACK, { p: [0, 0.68, -0.34], r: [-0.2, 0, 0] }, 0.7); b.pair(limb([0.09, 0.3, -0.42], [0.09, 0.66, -0.37], 0.012), STEEL, {}, 0.35, 0.8);
    if (kind === 'rental') {
      b.add(rbox(0.26, 0.24, 0.28, 0.04), '#8f959b', { p: [-0.36, 0.23, -0.2] }, 0.5, 0.7); b.add(rbox(0.2, 0.12, 0.22, 0.05), paint, { p: [-0.36, 0.4, -0.2] }, 0.35); b.add(cyl(0.075, 0.075, 0.08, 18), BLACK, { p: [-0.36, 0.33, -0.37], r: [Math.PI / 2, 0, 0] }, 0.6);
      b.add(cyl(0.05, 0.05, 0.24, 14), '#a8aaa8', { p: [-0.34, 0.29, -0.56], r: [0, 0, Math.PI / 2] }, 0.4, 0.8);
    } else {
      b.pair(rbox(0.2, 0.2, 0.52, 0.03), DARK, { p: [0.36, 0.2, -0.05] }, 0.45, 0.3); b.pair(rbox(0.15, 0.012, 0.42, 0.005, 1), '#38c6d9', { p: [0.36, 0.306, -0.05] }, 0.4, 0, 0.5);
      b.add(cyl(0.085, 0.085, 0.22, 20), STEEL, { p: [-0.12, 0.2, -0.58], r: [0, 0, Math.PI / 2] }, 0.35, 0.9); b.add(rbox(0.7, 0.028, 0.02, 0.008, 1), '#ff2b2b', { p: [0, 0.25, -0.89] }, 0.4, 0, 1.6);
    }
  }
  return b.build();
}

function noseGeo(paint, trim) { // detachable front fairing, pivoting at its mounts
  const b = new Bag(), bend = (v) => { const t = Math.abs(v.x) / 0.54; v.z -= 0.24 * t * t; if (v.z > 0) v.y -= (v.y + 0.1) * 0.35 * Math.min(1, v.z / 0.17); };
  b.add(rbox(1.08, 0.2, 0.32, 0.08, 5, bend), paint, { p: [0, 0.02, 0.12] }, 0.28); b.add(rbox(1.085, 0.045, 0.325, 0.02, 3, bend), trim, { p: [0, -0.05, 0.122] }, 0.3);
  b.add(rbox(0.13, 0.205, 0.324, 0.08, 4, bend), trim, { p: [0, 0.022, 0.119], s: [1, 1.05, 1.045] }, 0.28); return b.build();
}
function panelGeo(paint, trim) { const b = new Bag(), bend = (v) => { v.z -= v.x * v.x * 1.6; v.x *= 1 - (v.y + 0.18) * 0.25; }; b.add(rbox(0.33, 0.36, 0.035, 0.017, 3, bend), paint, { p: [0, 0.43, 0.5], r: [-0.55, 0, 0] }, 0.28); b.add(rbox(0.332, 0.05, 0.037, 0.017, 2, bend), trim, { p: [0, 0.31, 0.572], r: [-0.55, 0, 0] }, 0.3); return b; }

function suitGeo(suit, trim) { // seated driver, without arms and head
  const b = new Bag(), q = 0.85, legs = '#23262b';
  b.add(rbox(0.38, 0.5, 0.25, 0.115, 5, (v) => { v.x *= 1 + (v.y + 0.1) * 0.36; if (v.z < 0) v.z -= 0.02 * Math.cos(v.y * 4); }), suit, { p: [0, 0.45, -0.17], r: [-0.26, 0, 0] }, q); b.add(rbox(0.06, 0.505, 0.255, 0.02, 3, (v) => { v.z *= 1.0; }), trim, { p: [0, 0.45, -0.17], r: [-0.26, 0, 0] }, q);
  b.pair(limb([0.2, 0.655, -0.215], [0.14, 0.66, -0.215], 0.078), suit, {}, q); b.add(cyl(0.06, 0.075, 0.1, 14), BLACK, { p: [0, 0.73, -0.215] }, 0.9); b.add(new THREE.TorusGeometry(0.1, 0.045, seg_(8, 5), seg_(18, 9)), BLACK, { p: [0, 0.735, -0.21], r: [Math.PI / 2 - 0.2, 0, 0], s: [1.15, 1, 0.8] }, 0.9); // neck brace
  b.pair(limb([0.09, 0.22, -0.12], [0.185, 0.35, 0.24], 0.088, 0.068), legs, {}, q); b.pair(limb([0.185, 0.35, 0.24], [0.13, 0.15, 0.62], 0.066, 0.045), legs, {}, q); b.pair(limb([0.225, 0.345, 0.2], [0.165, 0.16, 0.6], 0.028, 0.02), trim, {}, q);
  b.pair(rbox(0.08, 0.17, 0.09, 0.03, 2), trim, { p: [0.135, 0.17, 0.69], r: [-0.35, 0, 0] }, 0.6); return b.build();
}
function headGeo(shell, trim) {
  const b = new Bag(), s = new THREE.SphereGeometry(0.136, seg_(28, 14), seg_(22, 11)), p = s.attributes.position; // helmet: a sphere with a chin bar pulled forward
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < 0) { const f = Math.min(1, -y / 0.09); if (z > 0) z += 0.045 * f; y = Math.max(y, -0.118); x *= 1 - 0.08 * f; } else z *= 1.06; p.setXYZ(i, x, y * 1.05, z); } s.computeVertexNormals();
  const a = new THREE.Color(shell), t = new THREE.Color(trim);
  b.add(s, (c, x, y, z) => { const band = Math.abs(x) < 0.03 && y > 0.02, low = y < -0.075, side = y > -0.02 && y < 0.005 && z < 0.05; c.copy(band || low || side ? t : a); }, {}, 0.2);
  b.add(new THREE.SphereGeometry(0.1395, seg_(28, 11), seg_(12, 4), Math.PI * 0.12, Math.PI * 0.76, 1.22, 0.52), '#0c1016', { p: [0, 0, 0.012] }, 0.06, 0.6); b.add(new THREE.SphereGeometry(0.1405, seg_(24, 11), 1, Math.PI * 0.12, Math.PI * 0.76, 1.2, 0.05), trim, { p: [0, 0, 0.012] }, 0.3);
  b.pair(cyl(0.018, 0.018, 0.012, 12), DARK, { p: [0.137, 0.01, 0.02], r: [0, 0, Math.PI / 2] }, 0.4, 0.5); b.add(rbox(0.05, 0.02, 0.09, 0.01, 1), trim, { p: [0, 0.142, -0.03], r: [-0.15, 0, 0] }, 0.3); return b.build();
}
function steerGeo() {
  const b = new Bag(); b.add(new THREE.TorusGeometry(0.15, 0.0145, seg_(10, 4), seg_(30, 12), Math.PI * 1.56), BLACK, { r: [0, 0, -Math.PI * 0.28] }, 0.8); b.add(limb([-0.095, -0.115, 0], [0.095, -0.115, 0], 0.0145), BLACK, {}, 0.8);
  b.add(rbox(0.26, 0.035, 0.008, 0.004, 1), STEEL, { p: [0, 0.015, 0] }, 0.35, 0.8); b.add(rbox(0.035, 0.12, 0.008, 0.004, 1), STEEL, { p: [0, -0.05, 0] }, 0.35, 0.8); b.add(rbox(0.13, 0.08, 0.025, 0.01, 2), DARK, { p: [0, 0.03, -0.018] }, 0.5); b.add(box(0.1, 0.045, 0.004), '#b9c4ab', { p: [0, 0.032, -0.032] }, 0.4, 0, 0.35); return b.build();
}
const armGeo = (c) => { const b = new Bag(); b.add(limb([0, 0, 0], [0, 0, 1], 0.055, 0.045, 10), c, {}, 0.85); return b.build(); };
const foreGeo = (c, glove) => { const b = new Bag(); b.add(limb([0, 0, 0], [0, 0, 0.8], 0.046, 0.034, 10), c, {}, 0.85); b.add(rbox(0.075, 0.085, 0.3, 0.035, 2), glove, { p: [0, 0, 0.94] }, 0.8); return b.build(); };

// A few hundred triangles that read as the same kart from 25 m away, wheels included.
function farGeo(kind, paint, trim, suit, shell) {
  const b = new Bag(), B1 = (w, h, d, c, x, y, z, r = 0) => b.add(box(w, h, d), c, { p: [x, y, z], r: [r, 0, 0] }, 0.6); setDetail(0.3);
  B1(0.6, 0.05, 1.5, DARK, 0, 0.08, 0.05); B1(1.02, 0.17, 0.28, paint, 0, 0.17, 0.86); B1(0.16, 0.18, 0.3, trim, 0, 0.175, 0.865); for (const s of [1, -1]) B1(0.24, 0.18, 0.68, paint, s * 0.535, 0.18, 0.08);
  if (kind === 'sprint') { B1(1.3, 0.18, 0.13, BLACK, 0, 0.18, -0.74); for (const s of [1, -1]) B1(0.3, 0.1, 0.02, paint, s * 0.4, 0.19, -0.812); B1(0.2, 0.34, 0.3, '#8a9097', -0.34, 0.27, -0.28); B1(0.05, 0.34, 0.24, '#1f2226', 0.36, 0.34, -0.14); }
  else { const c = kind === 'electric' ? trim : paint; for (const s of [1, -1]) B1(0.12, 0.13, 1.6, c, s * 0.745, 0.17, 0.08); B1(1.4, 0.13, 0.12, c, 0, 0.17, -0.83); B1(1.2, 0.13, 0.12, c, 0, 0.17, 1.0); B1(0.28, 0.32, 0.3, kind === 'electric' ? DARK : '#8f959b', -0.36, 0.26, -0.22); }
  B1(0.2, 0.17, 0.02, '#ffd400', 0, 0.19, kind === 'sprint' ? -0.815 : -0.9); B1(0.32, 0.34, 0.05, paint, 0, 0.43, 0.5, -0.55);
  B1(0.44, 0.42, 0.1, BLACK, 0, 0.33, -0.33, -0.24); B1(0.44, 0.5, 0.24, suit, 0, 0.47, -0.18, -0.26); for (const s of [1, -1]) { b.add(limb([s * 0.22, 0.64, -0.2], [s * 0.15, 0.48, 0.24], 0.05), suit, {}, 0.8); b.add(limb([s * 0.12, 0.26, -0.05], [s * 0.15, 0.24, 0.6], 0.075), '#23262b', {}, 0.8); }
  b.add(new THREE.SphereGeometry(0.14, 9, 7), shell, { p: [0, 0.88, -0.18] }, 0.3); B1(0.2, 0.07, 0.08, '#0c1016', 0, 0.89, -0.09);
  for (const s of [1, -1]) { b.add(new THREE.CylinderGeometry(FR, FR, 0.13, 9), RUBBER, { p: [s * FX, FR, FRONT_Z], r: [0, 0, Math.PI / 2] }, 0.9); b.add(new THREE.CylinderGeometry(RR, RR, 0.21, 9), RUBBER, { p: [s * RX, RR, REAR_Z], r: [0, 0, Math.PI / 2] }, 0.9); }
  setDetail(1); return b.build();
}
export const LOD = { near: 26, shadows: true }; // phones only: detailed rivals inside this distance

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _eu = new THREE.Euler(), Z = new THREE.Vector3(0, 0, 1);

export class KartModel {
  constructor(cls, driver, slot, wheels, paint, { lite = false, detail = paint ? 1 : 0.42 } = {}) {
    setDetail(lite && !paint ? 0.24 : detail); this.slot = slot; this.wheels = wheels; const color = paint || driver.color, trim = color === driver.trim ? '#17181a' : driver.trim, G = (this.root = new THREE.Group()), B = (this.body = new THREE.Group()); G.add(B);
    const M = (g, p) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; (p || B).add(m); return m; };
    const chassis = M(bodyGeo(cls.body, color, trim)); M(panelGeo(color, trim).build()); chassis.receiveShadow = true;
    this.nose = M(noseGeo(color, trim)); this.nose.position.set(0, 0.16, 0.8);
    const id = driver.id ?? DRIVERS.indexOf(driver), rearZ = cls.body === 'sprint' ? -0.822 : -0.915;
    const pl = new THREE.Mesh(plate(id, [{ p: [0, 0.455, 0.508], r: [0, 0, 0], w: 0.2, h: 0.2 }, { p: [0.668, 0.2, 0.08], r: [0, Math.PI / 2, 0], w: 0.2, h: 0.12 }, { p: [-0.668, 0.2, 0.08], r: [0, -Math.PI / 2, 0], w: 0.2, h: 0.12 }, { p: [0, cls.body === 'sprint' ? 0.2 : 0.17, rearZ], r: [0, Math.PI, 0], w: 0.2, h: 0.17 }].map((q, i) => (i === 0 ? { ...q, p: [0, 0.445, 0.516], r: [-0.55, 0, 0] } : q))), plateMat); B.add(pl);
    const dark = color === '#25282d' || color === '#17181a', suit = dark ? '#d9dade' : color; this.torso = new THREE.Group(); B.add(this.torso); M(suitGeo(suit, trim), this.torso);
    this.head = M(headGeo(driver.helmet, trim === driver.helmet ? color : trim), this.torso); this.head.position.set(0, 0.875, -0.185);
    this.steer = new THREE.Group(); this.steer.position.set(0, 0.475, 0.275); this.steer.rotation.x = 0.75; B.add(this.steer); this.wheel = M(steerGeo(), this.steer);
    const ag = armGeo(suit), fg = foreGeo(suit, '#1b1d20'); this.arms = [1, -1].map((s) => ({ s, up: M(ag), fore: M(fg) })); this.spin = [0, 0]; this.roll = 0; this.lean = 0; this.look = 0; this.drop = 0; this.bump = 0; setDetail(1);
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
    this.lean += (gl - this.lean) * ease(7); this.torso.rotation.z = this.lean * 0.13 - this.roll * 0.4; this.torso.position.x = -this.lean * 0.02; this.torso.rotation.x = clamp(-k.ax * 0.0035, -0.05, 0.07);
    this.look += (clamp(k.steer * 1.5 + k.r * 0.16, -0.7, 0.7) - this.look) * ease(9); this.head.rotation.set(-this.torso.rotation.x + 0.05, this.look, -this.lean * 0.18, 'YXZ');
    const turn = k.steer * 3.1; this.wheel.rotation.z = turn;
    // a hard front impact knocks the fairing off its mounts
    this.drop += ((k.fairing ? 0 : 1) - this.drop) * ease(10); this.nose.rotation.set(this.drop * 0.24, 0, this.drop * 0.1); this.nose.position.set(this.drop * 0.03, 0.16 - this.drop * 0.055, 0.8 - this.drop * 0.09);
    this.steer.updateMatrix(); this.wheel.updateMatrix(); _m.multiplyMatrices(this.steer.matrix, this.wheel.matrix);
    for (const { s, up, fore } of this.arms) {
      up.visible = fore.visible = near; if (!near) continue;
      _a.set(s * 0.215, 0.645, -0.2).applyAxisAngle(Z, this.torso.rotation.z); _h.set(s * 0.148, 0.02, -0.01).applyMatrix4(_m); // shoulder, hand
      const L1 = 0.27, L2 = 0.27, d = Math.min(_a.distanceTo(_h), L1 + L2 - 0.005), h = Math.sqrt(Math.max(0, L1 * L1 - (d / 2) ** 2)); _e.addVectors(_a, _h).multiplyScalar(0.5); _v.set(s * 0.72, -0.62, -0.05).normalize(); _e.addScaledVector(_v, h);
      up.position.copy(_a); up.quaternion.setFromUnitVectors(Z, _v.subVectors(_e, _a).normalize()); up.scale.set(1, 1, _a.distanceTo(_e)); fore.position.copy(_e); fore.quaternion.setFromUnitVectors(Z, _v.subVectors(_h, _e).normalize()); fore.scale.set(1, 1, _e.distanceTo(_h));
    }
    this.roll2(k, dt, true);
  }
  roll2(k, dt, show) { // wheels
    const R = this.root, B = this.body, W = this.wheels; if (!W) return; const slot = W.slots[this.slot]; slot.on = show; if (!show) return;
    this.spin[0] += (k.u / FR) * dt; this.spin[1] += k.lock ? 0 : (k.u / RR) * dt * (k.spin ? 1.5 : 1); R.updateMatrix(); B.updateMatrix(); _m.multiplyMatrices(R.matrix, B.matrix);
    for (const [n, s] of [[0, 1], [1, -1]]) {
      const inner = Math.sign(k.steer) === s ? 1.18 : 0.88; _eu.set(this.spin[0], k.steer * inner, 0, 'YXZ'); slot.m[n].compose(_v.set(s * FX, FR, FRONT_Z), _q.setFromEuler(_eu), _s.set(s, 1, 1)).premultiply(_m);
      _eu.set(this.spin[1], 0, 0, 'YXZ'); slot.m[n + 2].compose(_v.set(s * RX, RR, REAR_Z), _q.setFromEuler(_eu), _s.set(s, 1, 1)).premultiply(_m);
    }
  }
}
export const WHEELS = { FX, RX, FRONT_Z, REAR_Z };
