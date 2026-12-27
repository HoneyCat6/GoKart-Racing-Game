// Small modelling kit: build shapes, colour them, and merge everything into one mesh.
import * as THREE from '../vendor/three.module.js';
let Q = 1; export const setDetail = (q) => { Q = q; }; export const seg_ = (n, lo) => Math.max(lo, Math.round(n * Q));
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// Rounded box. `bend(v)` may reshape each vertex before normals are computed.
export function rbox(w, h, d, r = 0.05, seg = 3, bend) {
  seg = bend ? seg_(seg, Q < 0.35 ? 1 : 2) : seg_(Math.min(seg, 3), 1);
  const g = new THREE.BoxGeometry(1, 1, 1, seg * 2 + 2, seg * 2 + 2, seg * 2 + 2), p = g.attributes.position, n = g.attributes.normal; r = Math.min(r, w / 2, h / 2, d / 2);
  const half = [w / 2, h / 2, d / 2], c = seg * 2 + 2, v = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    for (let a = 0; a < 3; a++) { // spread grid lines so most of them sit in the rounded edge
      const u = Math.round((p.getComponent(i, a) + 0.5) * c), k = u <= seg ? -half[a] + r * (1 - Math.cos((u / seg) * Math.PI / 2)) : u >= c - seg ? half[a] - r * (1 - Math.cos(((c - u) / seg) * Math.PI / 2)) : (u / c - 0.5) * 2 * (half[a] - r);
      v[a] = k; q[a] = Math.max(-half[a] + r, Math.min(half[a] - r, k));
    }
    const nn = new THREE.Vector3(v[0] - q[0], v[1] - q[1], v[2] - q[2]); if (nn.lengthSq() < 1e-12) nn.fromBufferAttribute(n, i); nn.normalize();
    p.setXYZ(i, q[0] + nn.x * r, q[1] + nn.y * r, q[2] + nn.z * r); n.setXYZ(i, nn.x, nn.y, nn.z);
  }
  if (bend) { const t = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { t.fromBufferAttribute(p, i); bend(t); p.setXYZ(i, t.x, t.y, t.z); } smoothNormals(g); }
  return g;
}
// Recompute normals, averaging across duplicated vertices so seams stay smooth.
export function smoothNormals(g) {
  g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, m = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = m.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); m.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = m.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
}
export const tube = (pts, r = 0.015, seg = 20, rad = 7, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), closed, 'catmullrom', 0.4), seg_(seg, 4), r, seg_(rad, 5), closed);
export function limb(a, b, r1, r2 = r1, sides = 10) {
  sides = seg_(sides, 6); const cap = seg_(4, 2);
  a = V(a); b = V(b); const l = a.distanceTo(b), prof = []; for (let i = 0; i <= cap; i++) { const t = (i / cap) * Math.PI / 2; prof.push(new THREE.Vector2(Math.sin(t) * r1, -Math.cos(t) * r1)); }
  for (let i = 0; i <= cap; i++) { const t = (i / cap) * Math.PI / 2; prof.push(new THREE.Vector2(Math.cos(t) * r2, l + Math.sin(t) * r2)); }
  const g = new THREE.LatheGeometry(prof, sides); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); g.translate(a.x, a.y, a.z); return g;
}
export const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg_(seg, 8));
export const cyl = (r1, r2, h, s = 16, open = false) => new THREE.CylinderGeometry(r1, r2, h, seg_(s, 5), 1, open);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// A curved panel from a surface function f(u, v) -> [x, y, z]. Part of the same surface, lifted a hair, makes crisp graphics on it.
export function skin(f, { u = [0, 1], v = [0, 1], nu = 12, nv = 8, lift = 0, slant = 0, lo = 3 } = {}) {
  lift *= 1 + 2.4 * (1 - Math.min(1, Q)); nu = seg_(nu, lo); nv = seg_(nv, lo); const P = new Float32Array((nu + 1) * (nv + 1) * 3), I = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const t = j / nv, V_ = v[0] + (v[1] - v[0]) * t, U_ = u[0] + (u[1] - u[0]) * (i / nu) + slant * (t - 0.5); a.fromArray(f(U_, V_));
    if (lift) { const e = 0.004; b.fromArray(f(U_ + e, V_)).sub(c.fromArray(f(U_ - e, V_))); q.fromArray(f(U_, V_ + e)).sub(c.fromArray(f(U_, V_ - e))); a.addScaledVector(b.cross(q).normalize(), lift); }
    a.toArray(P, (j * (nu + 1) + i) * 3);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; I.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length), 3)); return smoothNormals(g);
}
// A limb, body or pipe: a smooth path with an oval cross-section that changes along it. rows: [x, y, z, half-width, half-depth]
// `fold` adds creases in the cloth; `caps` rounds off the ends.
export function flesh(rows, { sides = 14, per = 5, fold = 0, side = [1, 0, 0], square = 2, caps = true } = {}) {
  sides = seg_(sides, 6); per = seg_(per, 2); const path = new THREE.CatmullRomCurve3(rows.map((r) => new THREE.Vector3(r[0], r[1], r[2])), false, 'centripetal'), n = (rows.length - 1) * per, P = [], I = [], S = new THREE.Vector3(...side), t = new THREE.Vector3(), w = new THREE.Vector3(), d = new THREE.Vector3(), c = new THREE.Vector3(), at = (k, i) => { const q = Math.min(rows.length - 1.0001, k), a = Math.floor(q), f = q - a, m = f * f * (3 - 2 * f); return rows[a][i] + (rows[Math.min(a + 1, rows.length - 1)][i] - rows[a][i]) * m; };
  const ring = (k, scale, push) => { const u = k / (rows.length - 1); path.getPoint(u, c); path.getTangent(u, t); c.addScaledVector(t, push); d.crossVectors(t, S).normalize(); w.crossVectors(d, t).normalize(); const hw = at(k, 3) * scale, hd = at(k, 4) * scale;
    for (let i = 0; i < sides; i++) { const a = (i / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), e = 2 / square, crease = fold && scale > 0.9 ? 1 + fold * (Math.sin(k * 13 + 3 * a) * Math.sin(k * 7.3 + 1) + 0.6 * Math.sin(k * 23 - 2 * a)) : 1; const X = Math.sign(x) * Math.abs(x) ** e * hw * crease, Y = Math.sign(y) * Math.abs(y) ** e * hd * crease; P.push(c.x + w.x * X + d.x * Y, c.y + w.y * X + d.y * Y, c.z + w.z * X + d.z * Y); } };
  const L = rows[0], M = rows[rows.length - 1], rings = []; if (caps) { ring(0, 0.03, -L[4] * 0.62); ring(0, 0.62, -L[4] * 0.48); } for (let j = 0; j <= n; j++) ring((j / n) * (rows.length - 1), 1, 0); if (caps) { ring(rows.length - 1, 0.62, M[4] * 0.48); ring(rows.length - 1, 0.03, M[4] * 0.62); }
  const R = P.length / 3 / sides; for (let j = 0; j < R - 1; j++) for (let i = 0; i < sides; i++) { const a = j * sides + i, b = j * sides + ((i + 1) % sides); I.push(a, b, a + sides, b, b + sides, a + sides); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length), 3)); return smoothNormals(g);
}

export class Bag {
  constructor() { this.parts = []; }
  // at: {p:[x,y,z], r:[x,y,z], s:number|[x,y,z]}
  add(g, color, at = {}, rough = 0.6, metal = 0, glow = 0) {
    const m = new THREE.Matrix4(), s = at.s ?? 1;
    m.compose(V(at.p || [0, 0, 0]), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(at.r || [0, 0, 0]))), Array.isArray(s) ? V(s) : new THREE.Vector3(s, s, s));
    g = g.clone().applyMatrix4(m); this.parts.push({ g, c: color, rm: [rough, metal, glow], flip: m.determinant() < 0 }); return this;
  }
  pair(g, color, at, ...rest) { this.add(g, color, at, ...rest); const p = at.p || [0, 0, 0], r = at.r || [0, 0, 0], s = at.s ?? 1, q = Array.isArray(s) ? s : [s, s, s]; return this.add(g, color, { p: [-p[0], p[1], p[2]], r: [r[0], -r[1], -r[2]], s: [-q[0], q[1], q[2]] }, ...rest); }
  build() {
    let nv = 0, ni = 0; for (const { g } of this.parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), R = new Float32Array(nv * 3), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0; const col = new THREE.Color();
    for (const { g, c, rm, flip } of this.parts) {
      const n = g.attributes.position.count; P.set(g.attributes.position.array, v * 3); N.set(g.attributes.normal.array, v * 3);
      for (let i = 0; i < n; i++) { if (typeof c === 'function') c(col, g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i), i); else if (i === 0) col.set(c); C.set([col.r, col.g, col.b], (v + i) * 3); R.set(rm, (v + i) * 3); }
      const id = g.index ? g.index.array : null, m = id ? id.length : n; for (let i = 0; i < m; i += 3) { const a = id ? id[i] : i, b = id ? id[i + 1] : i + 1, d = id ? id[i + 2] : i + 2; I[k++] = v + a; I[k++] = v + (flip ? d : b); I[k++] = v + (flip ? b : d); }
      v += n;
    }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setAttribute('color', new THREE.BufferAttribute(C, 3)); o.setAttribute('rm', new THREE.BufferAttribute(R, 3)); o.setIndex(new THREE.BufferAttribute(I, 1));
    this.parts = []; return o;
  }
}

// Fuse finished meshes (already coloured) into a single geometry: one draw call in place of many.
export function fuse(list) {
  let nv = 0, ni = 0; for (const { geometry: g } of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), color: new Float32Array(nv * 3), rm: new Float32Array(nv * 3) }, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), v = new THREE.Vector3(), N = new THREE.Matrix3(); let b = 0, k = 0;
  for (const { geometry: g, matrix } of list) {
    const P = g.attributes.position, M = g.attributes.normal; N.getNormalMatrix(matrix); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(matrix).toArray(out.position, (b + i) * 3); v.fromBufferAttribute(M, i).applyMatrix3(N).normalize().toArray(out.normal, (b + i) * 3); }
    out.color.set(g.attributes.color.array, b * 3); out.rm.set(g.attributes.rm.array, b * 3); for (let i = 0; i < g.index.count; i++) I[k++] = g.index.array[i] + b; b += P.count;
  }
  const o = new THREE.BufferGeometry(); for (const n in out) o.setAttribute(n, new THREE.BufferAttribute(out[n], 3)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
}

// Sky light for the phone materials, which skip reflections. World sets the colours.
export const ambient = { up: { value: new THREE.Color() }, down: { value: new THREE.Color() } };
export function addAmbient(s) {
  s.uniforms.ambUp = ambient.up; s.uniforms.ambDown = ambient.down;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 ambUp, ambDown;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += mix(ambDown, ambUp, 0.5 + 0.5 * dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) * BRDF_Lambert(diffuseColor.rgb);');
}

// One material for almost everything: colour, roughness, metalness and glow live on the vertices.
export function kitMaterial(opt = {}, lite = false) {
  if (lite) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opt });
    m.onBeforeCompile = (s) => { addAmbient(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rm; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = rm.z;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vGlow;'); };
    m.customProgramCacheKey = () => 'kit-lite'; return m;
  }
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...opt });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rm; varying vec3 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRM;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vRM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vRM.z;');
  };
  return m;
}
export function canvasTexture(w, h, draw, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t;
}
