// Builds everything around the kart: road, kerbs, barriers, terrain, sky and scenery for a circuit.
import * as THREE from '../vendor/three.module.js';
import { Bag, rbox, limb, lathe, cyl, box, tube, kitMaterial, canvasTexture, smoothNormals, addAmbient, ambient, setDetail } from './geo.js';
import { gradeUniforms } from './grade.js';
import { VENUES } from './venues.js';
import { mod, clamp, lerp, smooth, sample, pointAt, rng } from './track.js';

const col = (c) => new THREE.Color(c), TAU = Math.PI * 2;
export const THEMES = {
  lago: {
    sun: [-0.62, 0.5, -0.6], sunColor: '#ffe2b0', sunPower: 3.5, sky: ['#2f78c4', '#8fc3e6', '#fbe3c0'], ambient: ['#bcd8f2', '#8a7f52', 0.75], env: 0.55, fog: ['#dfe0d4', 130, 950], exposure: 0.95, cloud: ['#fff6e6', 0.42], ridges: ['#a9c0d2', '#86a5ba', '#6d8f8f'], ridge: 0.16,
    grass: ['#6f8f35', '#88a043'], road: '#86878b', kerb: ['#d3222a', '#f4f2ea'], blocks: ['#d3222a', '#f4f2ea'], smoke: '#f2eee6',
  },
  quay: {
    sun: [0.45, 0.74, -0.5], sunColor: '#fff2dc', sunPower: 2.1, sky: ['#17344f', '#5b7f92', '#f2a07a'], ambient: ['#8fb4cc', '#4a443e', 0.8], env: 0.5, fog: ['#a08b86', 110, 800], exposure: 1.02, cloud: ['#e58f78', 0.5], ridges: ['#7d7f8c', '#5a6674', '#394854'], ridge: 0.045, night: true,
    grass: ['#8c8a84', '#9b9890'], road: '#6b6f75', kerb: ['#e8b810', '#1d1f22'], blocks: ['#e07a18', '#ecebe6'], smoke: '#d9dde0',
  },
  fell: {
    sun: [0.7, 0.55, 0.45], sunColor: '#fff0d4', sunPower: 2.7, sky: ['#7fa6bd', '#bcd0d4', '#e9ebe0'], ambient: ['#d6e4e6', '#6a6a45', 0.95], env: 0.6, fog: ['#cfdad6', 45, 520], exposure: 0.98, cloud: ['#ffffff', 0.62], ridges: ['#b4c6c4', '#8fa9a2', '#6a8a78'], ridge: 0.24,
    grass: ['#5f8238', '#7b9440'], road: '#7c7f82', kerb: ['#1f56b8', '#f4f2ea'], blocks: ['#f4f2ea', '#1f56b8'], smoke: '#eef0ee',
  },
  mesa: {
    sun: [0.6, 0.5, -0.55], sunColor: '#ffdcae', sunPower: 3.5, sky: ['#2566ad', '#86b9dc', '#f7dcb8'], ambient: ['#c6dcf2', '#b06d45', 0.8], env: 0.5, fog: ['#ecd2b0', 150, 950], exposure: 0.92, cloud: ['#fff3e2', 0.3], ridges: ['#d3a083', '#bd7a5a', '#a35c40'], ridge: 0.1, floor: '#a8683f',
    grass: ['#c4814c', '#d99d63'], road: '#8b847f', kerb: ['#c43d28', '#f4ead8'], blocks: ['#f4ead8', '#1f9490'], smoke: '#f0e2d0', dust: '#c98f5e',
  },
  cay: {
    sun: [-0.45, 0.78, 0.42], sunColor: '#fff3da', sunPower: 3.6, sky: ['#1a78cc', '#74c4ee', '#dcf2f4'], ambient: ['#cbe7f7', '#a8a57c', 0.85], env: 0.6, fog: ['#d3ecf0', 170, 1200], exposure: 0.95, cloud: ['#ffffff', 0.4], ridges: ['#a9cfd8', '#7fb3b6', '#5c9a90'], ridge: 0.03, floor: '#8f8f66',
    grass: ['#6a8f42', '#84a350'], road: '#8c8d8e', kerb: ['#0c93a3', '#f6f3ea'], blocks: ['#ff6f52', '#f6f3ea'], smoke: '#f4f2ea', dust: '#cbb98a',
  },
  nord: {
    sun: [-0.5, 0.62, 0.55], sunColor: '#b3cbff', sunPower: 2.2, sky: ['#040b20', '#0b2140', '#1f4a66'], ambient: ['#7fa2d6', '#5a6b8a', 0.95], env: 0.7, fog: ['#25435e', 90, 720], wetFog: '#3d5068', exposure: 1.15, cloud: ['#2c4a68', 0.2], ridges: ['#33536f', '#5f86a6', '#86a9c4'], ridge: 0.26, night: true, aurora: 1, lamp: [1.42, 1.02, 0.6], floor: '#7f97b8',
    grass: ['#c9d8ea', '#e6eef8'], road: '#9aa0a8', kerb: ['#d3222a', '#f4f2ea'], blocks: ['#d3222a', '#f4f2ea'], smoke: '#dfe8f0', dust: '#eef4fb',
  },
};
// what lies beside the road: texture, its size in metres, the fine detail on top, and the colour of worn patches by the kerbs
const GROUND = { grass: { map: 'grass', uv: 3.4, grain: ['blades', 3.7, 0.5], worn: '#8d7a55' }, concrete: { map: 'concrete', uv: 6, grain: ['grit', 3.7, 0.55] }, sand: { map: 'sand', uv: 5, grain: ['grit', 3.7, 0.4], worn: '#96583a' }, snow: { map: 'snow', uv: 6, grain: ['grit', 3.1, 0.14], worn: '#9fb0c4' } };

const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
`;
const SPAN = 26; let skyMaps = null;
function skyTextures() {
  if (skyMaps) return skyMaps; const r = rng(77), L = Float32Array.from({ length: 65536 }, () => r()), at = (x, y) => L[(x & 255) | ((y & 255) << 8)];
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g; };
  const fbm = (x, y) => { let a = 0.5, q = 0; for (let i = 0; i < 4; i++) { q += a * vn(x, y); x = x * 2.03 + 7.1; y = y * 2.03 + 7.1; a *= 0.5; } return q; }, half = THREE.DataUtils.toHalfFloat;
  const make = (d, w, h, f, wrap) => { const t = new THREE.DataTexture(d, w, h, f, THREE.HalfFloatType); t.wrapS = t.wrapT = wrap; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const N = 720, C = new Uint16Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) C[j * N + i] = half(fbm(((i + 0.5) / N - 0.5) * SPAN, ((j + 0.5) / N - 0.5) * SPAN));
  const W = 2048, R = new Uint16Array(W * 4), hill = (a, f, o) => { const x = Math.cos(a) * f + o, y = Math.sin(a) * f + o; return fbm(x, y) * 0.75 + 0.25 * fbm(x * 3.7, y * 3.7); };
  for (let i = 0; i < W; i++) { const a = ((i + 0.5) / W - 0.5) * TAU; R.set([half(0.25 + hill(a, 2.1, 3) * 1.1), half(0.08 + hill(a, 2.9, 11) * 0.85), half(-0.02 + hill(a, 3.8, 23) * 0.62), half(1)], i * 4); }
  return (skyMaps = { clouds: make(C, N, N, THREE.RedFormat, THREE.MirroredRepeatWrapping), hills: make(R, W, 1, THREE.RGBAFormat, THREE.RepeatWrapping) });
}

function skyDome(th, wet) {
  const grey = (c, k) => { const q = col(c); if (!wet) return q; const l = q.r * 0.3 + q.g * 0.6 + q.b * 0.1; return q.lerp(new THREE.Color(l * 0.8, l * 0.85, l * 0.92), 0.75).multiplyScalar(k); };
  const u = { top: { value: grey(th.sky[0], 0.8) }, mid: { value: grey(th.sky[1], 0.75) }, low: { value: grey(th.sky[2], 0.7) }, sun: { value: new THREE.Vector3(...th.sun).normalize() }, sunC: { value: col(th.sunColor).multiplyScalar(wet ? 0 : th.night ? 0 : 1) }, cloudC: { value: grey(th.cloud[0], 0.75) }, cloudA: { value: wet ? 0.95 : th.cloud[1] }, r0: { value: grey(th.ridges[0], 0.8) }, r1: { value: grey(th.ridges[1], 0.8) }, r2: { value: grey(th.ridges[2], 0.8) }, ridge: { value: th.ridge }, t: { value: 0 }, night: { value: th.night && !wet ? 1 : 0 }, aurora: { value: wet ? 0 : th.aurora || 0 }, clouds: { value: skyTextures().clouds }, hills: { value: skyTextures().hills } };
  Object.assign(u, gradeUniforms);
  const m = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true,
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 top,mid,low,sun,sunC,cloudC,r0,r1,r2; uniform float cloudA,ridge,t,night,aurora; uniform sampler2D clouds,hills; ${NOISE}
    float cloud(vec2 p){ return texture2D(clouds,p/26.+.5).r; }
    void main(){ vec3 v=normalize(d); float y=v.y; vec3 c=mix(low,mid,smoothstep(0.,.2,y)); c=mix(c,top,smoothstep(.12,.75,y));
      float s=max(dot(v,sun),0.); c+=sunC*(pow(s,900.)*14.+pow(s,60.)*.35+pow(s,8.)*.16);
      if(y>.015){ vec2 q=v.xz/(y+.12); float n=cloud(q*1.1+vec2(t*.006,0.)); float k=smoothstep(1.-cloudA*.95,1.-cloudA*.95+.34,n+.22)*smoothstep(.015,.16,y); float shade=cloud(q*1.1+sun.xz*.22+vec2(t*.006,0.)); c=mix(c,cloudC*(1.12-.5*smoothstep(.35,.75,shade)),k*.86); }
      if(night>.5&&y>.1){ vec2 q=floor(v.xz/(y+.3)*140.); float r=h21(q); c+=step(.9965,r)*smoothstep(.15,.6,y)*.5; }
      if(aurora>0.&&y>.04){ float a=atan(v.z,v.x)/6.2831853+.5; for(int i=0;i<2;i++){ float f=float(i); vec3 p=texture2D(hills,vec2(a*(1.+f)+t*.0006+f*.37,.5)).rgb, q=texture2D(hills,vec2(a*(9.+f*5.)-t*.0016,.5)).rgb; float e=.2+f*.2+(p.x-.75)*.6, h=y-e; float k=smoothstep(-.01,.022,h)*exp(-max(h,0.)*(8.5-f*2.5))*(.25+.75*smoothstep(.55,1.05,q.x))*smoothstep(.2,.62,p.y+.12*f); c+=aurora*k*(.42-f*.16)*mix(vec3(.06,.95,.5),vec3(.5,.2,.9),smoothstep(.03,.26,h)); } }
      if(y<ridge*1.45){ vec3 hh=ridge*texture2D(hills,vec2(atan(v.z,v.x)/6.2831853+.5,.5)).rgb, lo=low; float h0=hh.x,h1=hh.y,h2=hh.z;
      c=mix(c,mix(mix(r0,lo,.45),r0,clamp(y/h0,0.,1.)),smoothstep(h0+.0015,h0-.0015,y)); c=mix(c,mix(mix(r1,lo,.4),r1,clamp(y/h1,0.,1.)),smoothstep(h1+.0015,h1-.0015,y)); c=mix(c,mix(mix(r2,lo,.35),r2,clamp(y/h2,0.,1.)),smoothstep(h2+.0015,h2-.0015,y)); }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m); o.frustumCulled = false; o.renderOrder = 50; return o;
}

const textures = {}; let fine = true;
function tex(name) {
  const key = name + (fine ? '' : '-light'), t = textures[key] || (textures[key] = paintTexture(name)); return t;
}
function paintTexture(name) {
  const textures = {}, D = 1024, K = fine ? 2 : 1, many = 3.4; const r = rng(name.length * 991);
  const speckle = (g, w, h, base, n, a, b, size) => { g.fillStyle = `rgb(${base},${base},${base})`; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = Math.round(lerp(a, b, r())); g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.5})`; const s = size * (0.4 + r()); g.fillRect(r() * w, r() * h, s, s); } };
  if (name === 'asphalt') textures[name] = canvasTexture(D, D, (g, w, h) => { speckle(g, w, h, 200, 26000 * many, 120, 255, 2.6); g.strokeStyle = 'rgba(95,95,95,.16)'; for (let i = 0; i < 3; i++) { g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let j = 0; j < 14; j++) { x += (r() - 0.5) * 44; y += r() * 30; g.lineTo(x, y); } g.lineWidth = 1.2; g.stroke(); } }, { repeat: true });
  if (name === 'grass') textures[name] = canvasTexture(D, D, (g, w, h) => { g.fillStyle = '#c4c4b4'; g.fillRect(0, 0, w, h); for (let i = 0; i < 15000 * many; i++) { const v = 140 + r() * 115; g.strokeStyle = `rgba(${v},${v},${v * 0.86},.5)`; g.lineWidth = 0.8 + r(); const x = r() * w, y = r() * h, a = -1.57 + (r() - 0.5) * 1.6, l = 4 + r() * 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }, { repeat: true });
  if (name === 'concrete') textures[name] = canvasTexture(D, D, (g, w, h) => { speckle(g, w, h, 215, 9000 * many, 170, 250, 4); for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, q = (20 + r() * 60) * 2, d = g.createRadialGradient(x, y, 0, x, y, q); d.addColorStop(0, 'rgba(90,86,80,.22)'); d.addColorStop(1, 'rgba(90,86,80,0)'); g.fillStyle = d; g.fillRect(0, 0, w, h); } g.strokeStyle = 'rgba(60,60,60,.55)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }, { repeat: true });
  if (name === 'sand') textures[name] = canvasTexture(D, D, (g, w, h) => { speckle(g, w, h, 212, 9000 * many, 180, 245, 2.4); for (let j = 0; j < 46; j++) { const y0 = (j / 46) * h; g.beginPath(); for (let x = 0; x <= w; x += 16) { const y = y0 + Math.sin((x / w) * TAU * 3 + j * 0.7) * 5 + Math.sin((x / w) * TAU * 7 + j * 1.9) * 2.5; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineWidth = 5; g.strokeStyle = 'rgba(120,112,104,.13)'; g.stroke(); g.translate(0, 5); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.2)'; g.stroke(); g.translate(0, -5); } }, { repeat: true });
  if (name === 'snow') textures[name] = canvasTexture(D, D, (g, w, h) => { speckle(g, w, h, 236, 5000 * many, 222, 255, 2.4); for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, q = 40 + r() * 110; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const d = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q); d.addColorStop(0, i % 2 ? 'rgba(205,214,228,.3)' : 'rgba(255,255,255,.4)'); d.addColorStop(1, 'rgba(235,240,248,0)'); g.fillStyle = d; g.fillRect(0, 0, w, h); } } }, { repeat: true });
  if (name === 'grit') textures[name] = canvasTexture(512, 512, (g, w, h) => speckle(g, w, h, 190, 30000, 70, 255, 3), { repeat: true, srgb: false, aniso: 1 });
  if (name === 'blades') textures[name] = canvasTexture(512, 512, (g, w, h) => { g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, w, h); for (let i = 0; i < 12000; i++) { const v = 90 + r() * 165, x = r() * w, y = r() * h, a = -1.57 + (r() - 0.5) * 1.6, l = 6 + r() * 14; g.strokeStyle = `rgba(${v},${v},${v},.55)`; g.lineWidth = 1 + r() * 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }, { repeat: true, srgb: false, aniso: 1 });
  if (name === 'puddle') textures[name] = canvasTexture(256, 256, (g, w, h) => { g.fillStyle = 'rgb(255,120,255)'; g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, q = 8 + r() * 34; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const d = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q); d.addColorStop(0, 'rgba(255,52,255,.7)'); d.addColorStop(0.6, 'rgba(255,60,255,.4)'); d.addColorStop(1, 'rgba(255,90,255,0)'); g.fillStyle = d; g.fillRect(0, 0, w, h); } } }, { repeat: true, srgb: false });
  if (name === 'water') textures[name] = canvasTexture(256, 256, (g, w, h) => { const im = g.createImageData(w, h), H = new Float32Array(w * h), W = Array.from({ length: 22 }, () => [Math.round((r() - 0.5) * 14), Math.round((r() - 0.5) * 14), r() * TAU, 0.3 + r()]); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (const q of W) s += Math.sin((x * q[0] + y * q[1]) / w * TAU + q[2]) * q[3] / (1 + Math.hypot(q[0], q[1]) * 0.3); H[y * w + x] = s; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = H[y * w + ((x + 1) % w)] - H[i], b = H[((y + 1) % h) * w + x] - H[i], l = Math.hypot(a, b, 1); im.data.set([127 - (a / l) * 127, 127 - (b / l) * 127, (1 / l) * 255, 255], i * 4); } g.putImageData(im, 0, 0); }, { repeat: true, srgb: false });
  if (name === 'container') textures[name] = canvasTexture(512 * K, 256 * K, (g, w, h) => { g.scale(2 * K, 2 * K); w = 256; h = 128; g.fillStyle = '#ddd'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, 6, 3, h - 12); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 4, 6, 2, h - 12); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(80,45,25,${r() * 0.25})`; g.fillRect(r() * w, r() * h, 2 + r() * 5, 4 + r() * 22); } });
  if (name === 'glow') textures[name] = canvasTexture(128, 128, (g) => { const d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(0.18, 'rgba(255,250,235,.55)'); d.addColorStop(0.5, 'rgba(255,240,210,.12)'); d.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); });
  if (name === 'ads') textures[name] = canvasTexture(1024 * K, 1024 * K, (g) => { g.scale(K, K); const A = [['TIFONE TYRES', '#ffd400', '#111'], ['Kestrel Oil', '#0c4a34', '#fff'], ['NORD CHAIN', '#f4f2ea', '#c81e2a'], ['Gelato Rossi', '#e2405a', '#fff'], ['PISTA RADIO 98.4', '#17181a', '#ffd400'], ['Halden Brakes', '#1c5fd0', '#fff'], ['CORSO KARTS', '#ff7a1a', '#111'], ['Marée Helmets', '#f4f2ea', '#1c5fd0']]; A.forEach(([t, b, f], i) => { g.fillStyle = b; g.fillRect(0, i * 128, 1024, 128); g.fillStyle = f; g.font = `${t === t.toUpperCase() ? 800 : 700} 96px "Barlow Condensed","Arial Narrow",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const x of [256, 768]) g.fillText(t, x, i * 128 + 68, 460); }); });
  return textures[name];
}

// A second, much finer texture over the ground keeps it crisp right in front of the camera. It blurs to its own average with
// distance, so it needs no costly filtering and leaves the far road unchanged.
const grains = {};
function grainOf(name) {
  if (grains[name]) return grains[name]; const map = tex(name), c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(map.image, 0, 0, 64, 64); const px = g.getImageData(0, 0, 64, 64).data; let mean = 0; for (let i = 1; i < px.length; i += 4) mean += px[i] / 255 / 4096; return (grains[name] = { map, mean });
}

// a flat white stand-in until the baked shadows are ready
const lit = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); t.needsUpdate = true; return t; };

export class World {
  constructor(scene, renderer, T, { wet = false, quality = 'high', standing = true } = {}) {
    Object.assign(this, { scene, renderer, T, wet }); const th = (this.th = THEMES[T.def.theme]); this.gd = GROUND[T.def.ground]; this.G = new THREE.Group(); scene.add(this.G); this.r = rng(T.def.seed * 17); this.placed = []; this.kit = kitMaterial(); this.kitFlat = kitMaterial({ flatShading: true }); this.anim = []; this.high = quality !== 'low'; fine = this.high; this.lite = !this.high; if (this.lite) { this.kit = kitMaterial({}, true); this.kitFlat = kitMaterial({ flatShading: true }, true); this.shade = { map: { value: lit() }, area: { value: new THREE.Vector4(0, 0, 1, 1) } }; setDetail(0.5); } this.grounds = []; this.cells = [];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < T.n; i++) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); z0 = Math.min(z0, T.z[i]); z1 = Math.max(z1, T.z[i]); } this.box = { x0, x1, z0, z1 };
    this.light(); this.terrain(); this.road(standing); this.barriers(); this.start(); this.marshals(); this[T.def.theme] ? this[T.def.theme]() : VENUES[T.def.theme].build(this); setDetail(1); if (this.lite) this.bakeShade(); this.freeze();
  }
  setRich(on) { // the first savings on a slow machine: coarser shadows, no loose grass
    if (this.rich === on) return; this.rich = on; if (this.lite) return; if (this.tuftSet) this.tuftSet.visible = on; const s = this.sun.shadow, q = !this.high ? 1024 : on ? 2048 : 1024; if (s.mapSize.x !== q) { s.mapSize.set(q, q); s.map?.dispose(); s.map = null; }
  }
  // Material for scenery. Full lighting normally; on phones a much cheaper kind, with sky light added by hand.
  //   grain: [texture, repeats, strength]   ground: darken by the baked shadows (phones)   shiny: keep reflections
  surface(opt, { grain = null, ground = false, shiny = false } = {}) {
    const lite = this.lite && !shiny, { roughness, metalness, roughnessMap, envMapIntensity, ...rest } = opt, m = lite ? new THREE.MeshLambertMaterial(rest) : new THREE.MeshStandardMaterial(opt), g = grain && grainOf(grain[0]), shade = this.lite && ground ? this.shade : null; if (!g && !lite && !shade) return m;
    m.onBeforeCompile = (s) => {
      if (lite) addAmbient(s);
      if (g) { s.uniforms.grainMap = { value: g.map }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;').replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.rgb *= mix(1.0, texture2D(grainMap, vMapUv * ${grain[1].toFixed(2)}).g / ${g.mean.toFixed(4)}, ${grain[2].toFixed(2)});`); }
      if (shade) { s.uniforms.shadeMap = shade.map; s.uniforms.shadeArea = shade.area; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 shadeArea; varying vec2 vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 wp = (modelMatrix * vec4(position, 1.0)).xyz; vShade = (wp.xz - shadeArea.xy) * shadeArea.zw;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D shadeMap; varying vec2 vShade;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 1.0 - texture2D(shadeMap, vShade).a; reflectedLight.directSpecular *= 1.0 - texture2D(shadeMap, vShade).a;'); }
    }; m.customProgramCacheKey = () => `${lite}|${g ? grain.join() : ''}|${!!shade}`; return m;
  }

  // Phones: tree, building and barrier shadows never move, so draw them once from the sun into a picture of the ground.
  bakeShade() {
    const { renderer: R, scene, G, sun, box: B } = this, sh = sun.shadow, c = sh.camera, pad = 30, w = B.x1 - B.x0 + pad * 2, h = B.z1 - B.z0 + pad * 2, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, r = Math.hypot(w, h) / 2 + 12;
    sh.mapSize.set(4096, 4096); c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 2 * r + 60; c.updateProjectionMatrix(); sun.target.position.set(cx, 0, cz); sun.position.copy(sun.target.position).addScaledVector(this.sunDir, r + 30); const nb = sh.normalBias; sh.normalBias = 0.12;
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 200), old = { target: R.getRenderTarget(), alpha: R.getClearAlpha(), color: R.getClearColor(new THREE.Color()), auto: R.shadowMap.autoUpdate }, tiny = new THREE.WebGLRenderTarget(4, 4), rt = (this.shadeRT = new THREE.WebGLRenderTarget(2048, 2048, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true })); rt.texture.anisotropy = 4;
    cam.position.set(cx, 120, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, cz); this.sky.visible = false;
    const away = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1); away.position.set(0, 5000, 0); away.lookAt(0, 6000, 1); R.setRenderTarget(tiny); R.shadowMap.autoUpdate = true; R.render(scene, away); // fills the shadow map only
    R.shadowMap.autoUpdate = false; const flat = new THREE.ShadowMaterial({ color: '#000000', opacity: 1, fog: false, blending: THREE.NoBlending, side: THREE.DoubleSide }), seen = G.children.map((o) => o.visible), mats = this.grounds.map((o) => o.material); G.children.forEach((o) => (o.visible = this.grounds.includes(o) || o === sun || o === sun.target)); this.grounds.forEach((o) => (o.material = flat));
    R.setRenderTarget(rt); R.setClearColor('#000000', 0); R.clear(); R.render(scene, cam); this.shade.map.value.dispose(); this.shade.map.value = rt.texture; this.shade.area.value.set(cx - w / 2, cz + h / 2, 1 / w, -1 / h);
    this.grounds.forEach((o, i) => (o.material = mats[i])); G.children.forEach((o, i) => (o.visible = seen[i])); this.sky.visible = true; flat.dispose(); tiny.dispose(); R.setRenderTarget(old.target); R.setClearColor(old.color, old.alpha); R.shadowMap.autoUpdate = old.auto;
    // from here on only the karts (and the bridge over them) cast live shadows, in a small, sharp area
    G.traverse((o) => { if (o.isMesh && o !== this.deck) o.castShadow = false; }); sh.map?.dispose(); sh.map = null; sh.mapSize.set(1024, 1024); sh.normalBias = nb; this.span = 15; c.left = c.bottom = -15; c.right = c.top = 15; c.near = 10; c.far = 190; c.updateProjectionMatrix();
  }
  freeze() { // nothing in the scenery moves except flags, so stop recalculating its position
    this.G.updateMatrixWorld(true); const move = new Set([this.sun, this.sun.target]); for (const p of this.posts) { move.add(p.pole); move.add(p.f); } this.G.traverse((o) => { if (!move.has(o)) o.matrixAutoUpdate = false; });
  }
  cull(at) { // phones: skip scenery cells too far off to matter
    if (this.lite) for (const q of this.cells) q.m.visible = Math.hypot(q.m.boundingSphere.center.x - at.x, q.m.boundingSphere.center.z - at.z) - q.m.boundingSphere.radius < q.far;
  }
  dispose() { this.shadeRT?.dispose(); this.scene.remove(this.G); const shared = new Set(Object.values(textures)); this.G.traverse((o) => { o.geometry?.dispose(); if (o.material) { for (const k of ['map', 'normalMap']) if (o.material[k] && !shared.has(o.material[k])) o.material[k].dispose(); o.material.dispose(); } o.dispose?.(); }); this.env?.dispose(); }

  light() {
    const { th, scene, wet } = this; this.sky = skyDome(th, wet); this.G.add(this.sky);
    const sc = new THREE.Scene(), dome = this.sky.clone(); sc.add(dome); const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshBasicMaterial({ color: col(th.floor || (th.night ? '#3a3a3c' : '#6b6a58')) })); floor.rotation.x = -Math.PI / 2; floor.position.y = -3; sc.add(floor);
    if (th.night) for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.4, 7) })); m.position.set(Math.cos(i * 0.785) * 22, 11, Math.sin(i * 0.785) * 22); sc.add(m); }
    const pm = new THREE.PMREMGenerator(this.renderer), tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; this.env = pm.fromScene(sc, 0, 0.1, 200); this.renderer.toneMapping = tm; pm.dispose(); scene.environment = this.env.texture; scene.environmentIntensity = th.env; { const k = th.env * (wet ? 0.8 : 1), up = col(th.sky[1]).lerp(col(th.sky[2]), 0.42).lerp(col(th.sky[0]), 0.1), dn = col(th.floor || (th.night ? '#3a3a3c' : '#6b6a58')); ambient.up.value.copy(up).multiplyScalar(Math.PI * k); ambient.down.value.copy(dn).multiplyScalar(Math.PI * k); }
    const s = (this.sun = new THREE.DirectionalLight(th.sunColor, th.sunPower * (wet ? 0.4 : 1))); this.sunDir = new THREE.Vector3(...th.sun).normalize(); s.castShadow = true; const q = this.high ? 2048 : 1024, c = s.shadow.camera; s.shadow.mapSize.set(q, q); this.span = 30; c.left = c.bottom = -30; c.right = c.top = 30; c.near = 10; c.far = 190; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.025; this.G.add(s, s.target);
    this.G.add(new THREE.HemisphereLight(th.ambient[0], th.ambient[1], th.ambient[2] * (wet ? 1.2 : 1))); const f = col(th.fog[0]); if (wet) f.lerp(col(th.wetFog || '#8e989c'), 0.7); scene.fog = new THREE.Fog(f, th.fog[1] * (wet ? 0.4 : 1), th.fog[2] * (wet ? 0.55 : 1)); this.renderer.toneMappingExposure = th.exposure;
  }

  // --- ground -----------------------------------------------------------------------------
  dist(x, z) { const T = this.T; let b = 1e12, bi = 0; for (let i = 0; i < T.n; i += 4) { const d = (x - T.x[i]) ** 2 + (z - T.z[i]) ** 2; if (d < b) { b = d; bi = i; } } return [Math.sqrt(b), bi]; }
  hills(x, z, d) {
    const n = (f, a, b) => Math.sin(x * f + a) * Math.cos(z * f * 1.13 + b), t = this.T.def.theme, B = this.box;
    if (t === 'quay') return z > B.z1 + 34 || x > B.x1 + 38 ? -4 : -0.02;
    if (t === 'lago') { const shore = smooth(16, 46, B.z0 - z); return lerp(0.6 + n(0.021, 1, 2) * 1.6 + n(0.05, 4, 1) * 0.5 + Math.max(0, d - 90) * 0.035, -6, shore); }
    if (VENUES[t]) return VENUES[t].hills(x, z, d, n, B);
    return 2 + n(0.018, 2, 5) * 4 + n(0.043, 1, 3) * 1.4 + Math.max(0, d - 40) * 0.13;
  }
  height(x, z) {
    const T = this.T; let sw = 0, sy = 0, dm = 1e9, cap = 1e9;
    for (let i = 0; i < T.n; i += 3) { if (T.bridge[i]) continue; const d2 = (x - T.x[i]) ** 2 + (z - T.z[i]) ** 2; if (d2 > 14400 && dm < 60) continue; const d = Math.sqrt(d2), w = 1 / (d2 + 6) ** 2; sw += w; sy += w * T.y[i]; if (d < dm) dm = d; if (d < Math.max(T.wallL[i], T.wallR[i]) + (this.lite ? 6 : 4.2)) cap = Math.min(cap, T.y[i]); }
    return Math.min(lerp(sy / sw, this.hills(x, z, dm), smooth(15, 60, dm)), cap) - 0.2;
  }
  terrain() {
    const { box: B, th, T } = this, line = (a, b, step) => { const o = []; for (let v = a; v <= b; v += step) o.push(v); let s = step; for (let i = 0; i < 9; i++) { s *= 1.7; o.push(o[o.length - 1] + s); o.unshift(o[0] - s); } return o; };
    const cell = this.lite ? 3.9 : 2.6, X = line(B.x0 - 48, B.x1 + 48, cell), Z = line(B.z0 - 48, B.z1 + 48, cell), P = [], C = [], U = [], I = [], c1 = col(th.grass[0]), c2 = col(th.grass[1]), c = new THREE.Color(), gd = this.gd, tint = VENUES[T.def.theme]?.tint; this.X = X; this.Z = Z; this.H = new Float32Array(X.length * Z.length);
    Z.forEach((z, j) => X.forEach((x, i) => { const y = this.height(x, z); this.H[j * X.length + i] = y; P.push(x, y, z); const v = 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.09 + 1); c.copy(c1).lerp(c2, v); if (T.def.theme === 'lago' && y < -1.2) c.lerp(col('#b9a878'), smooth(-1.2, -2.2, y)); tint?.(c, x, y, z); C.push(c.r, c.g, c.b); U.push(x / gd.uv, z / gd.uv); }));
    for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < X.length - 1; i++) { const a = j * X.length + i, b = a + 1, d = a + X.length; I.push(a, d, b, b, d, d + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    this.ground = this.surface({ map: tex(gd.map), vertexColors: true, roughness: this.wet ? 0.55 : 0.95, side: THREE.DoubleSide }, { ground: true, grain: gd.grain }); const m = new THREE.Mesh(g, this.ground); m.receiveShadow = true; this.G.add(m); this.grounds.push(m);
  }
  at(x, z) { // ground height by looking up the terrain mesh
    const f = (A, v) => { let lo = 0, hi = A.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (A[m] <= v) lo = m; else hi = m - 1; } return lo; }, i = f(this.X, x), j = f(this.Z, z), w = this.X.length, u = clamp((x - this.X[i]) / (this.X[i + 1] - this.X[i]), 0, 1), v = clamp((z - this.Z[j]) / (this.Z[j + 1] - this.Z[j]), 0, 1), H = this.H;
    return lerp(lerp(H[j * w + i], H[j * w + i + 1], u), lerp(H[(j + 1) * w + i], H[(j + 1) * w + i + 1], u), v);
  }

  // A strip of road-following quads. cols(i) -> [{d, y, c}]; split=true gives hard colour edges between samples.
  strip(cols, { split = false, uv = 4, from = 0, to = this.T.n, mat, shadow = true } = {}) {
    if (this.lite && from === 0 && to === this.T.n) { for (let p = 0; p < 10; p++) this.strip(cols, { split, uv, mat, shadow, from: Math.floor((to * p) / 10), to: Math.floor((to * (p + 1)) / 10) }); return null; } // phones: ten pieces, so those out of view are skipped
    const T = this.T, P = [], C = [], U = [], I = []; let w = 0;
    const put = (i, ci) => { const list = cols(ci), k = mod(i, T.n); w = list.length; for (const q of list) { const x = T.x[k] + T.tz[k] * q.d, z = T.z[k] - T.tx[k] * q.d; P.push(x, T.y[k] + q.y, z); C.push(q.c.r, q.c.g, q.c.b); U.push(x / uv, z / uv); } };
    if (split) for (let i = from; i < to; i++) { if (!cols(mod(i, T.n))) continue; const b = P.length / 3; put(i, mod(i, T.n)); put(i + 1, mod(i, T.n)); for (let j = 0; j < w - 1; j++) I.push(b + j, b + j + w, b + j + 1, b + j + 1, b + j + w, b + j + w + 1); }
    else { for (let i = from; i <= to; i++) put(i, mod(i, T.n)); for (let i = 0; i < to - from; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
    if (!I.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = shadow; this.G.add(m); if (mat === this.asphalt || mat === this.vergeMat) this.grounds.push(m); return m;
  }
  lampTint(q, x, z) { const l = this.lampLight(x, z), w = this.th.lamp; q.multiplyScalar(w ? 0.5 + l * 1.05 : 0.62 + l * 0.85); if (w) { const k = Math.min(1, l * 1.1); q.r *= lerp(1, w[0], k); q.g *= lerp(1, w[1], k); q.b *= lerp(1, w[2], k); } return q; }
  lampLight(x, z) { let s = 0; for (const l of this.lamps || []) s += 1 / (1 + ((x - l.x) ** 2 + (z - l.z) ** 2) / 90); return Math.min(1.25, s); }

  road(standing) {
    const { T, th, wet, gd } = this, quay = T.def.ground === 'concrete', base = col(th.road), dark = base.clone().multiplyScalar(0.42), c = new THREE.Color(), white = col('#efeee8'), g1 = col(th.grass[0]), g2 = col(th.grass[1]), dirt = col(gd.worn || '#8d7a55');
    if (th.night) this.placeLamps(); const lit = (q, i, d) => { if (this.lite && T.cross) q.multiplyScalar(lerp(0.42, 1, smooth(5.5, 8, Math.abs(mod(i - T.cross.under + T.n / 2, T.n) - T.n / 2)))); if (!th.night) return q; const x = T.x[i] + T.tz[i] * d, z = T.z[i] - T.tx[i] * d; return this.lampTint(q, x, z); };
    const paint = (o) => this.surface({ vertexColors: true, roughness: wet ? 0.3 : 0.7, polygonOffset: true, polygonOffsetFactor: -o, polygonOffsetUnits: -o, side: THREE.DoubleSide }, { ground: true });
    // asphalt with a rubbered-in racing line
    const N = this.lite ? 9 : 14; this.asphalt = this.surface({ map: tex('asphalt'), vertexColors: true, roughness: wet ? 1 : 0.93, roughnessMap: wet ? tex('puddle') : null, side: THREE.DoubleSide }, { ground: true, shiny: wet, grain: ['grit', 4.3, 0.7] }); if (wet) { const k = T.def.ground === 'snow' ? 0.85 : 0.55; base.multiplyScalar(k); dark.multiplyScalar(k + 0.05); this.asphalt.envMapIntensity = 1.1; }
    this.strip((i) => Array.from({ length: N + 1 }, (_, j) => { const d = T.hw[i] - (j / N) * 2 * T.hw[i], e = (d - T.line[i]) / 1.15, k = Math.exp(-e * e) * (0.45 + Math.min(0.5, Math.abs(T.lineK[i]) * 14)), v = 1 + 0.05 * Math.sin(i * 0.13 + j) * Math.sin(i * 0.031); return { d, y: 0, c: lit(c.copy(base).lerp(dark, k).multiplyScalar(v), i, d).clone() }; }), { mat: this.asphalt });
    // run-off on both sides, out to the barrier, ending in a skirt that hides the terrain edge
    this.vergeMat = this.surface({ map: tex(gd.map), vertexColors: true, roughness: wet ? 0.5 : 0.95, side: THREE.DoubleSide }, { ground: true, grain: gd.grain });
    for (const s of [1, -1]) {
      const W = s > 0 ? T.wallL : T.wallR, K = s > 0 ? T.kerbL : T.kerbR, grey = col('#9a978f'), drop = new Float64Array(T.n); for (let i = 0; i < T.n; i++) { const d = s * (W[i] + 1.3), y = this.at(T.x[i] + T.tz[i] * d, T.z[i] - T.tx[i] * d); drop[i] = T.bridge[i] ? 0.6 : Math.max(0.5, T.y[i] - y + 0.5); }
      this.strip((i) => { const out = [], near = Math.max(0, 1 - Math.abs(((i % 12) - 6) / 6)) > 0.5 ? 0.94 : 1.04; for (let j = 0; j <= 5; j++) { const f = j / 5, d = T.hw[i] + (W[i] + 1 - T.hw[i]) * f, v = 0.5 + 0.5 * Math.sin(i * 0.17 + j * 1.3) * Math.cos(i * 0.05); c.copy(g1).lerp(g2, v).multiplyScalar(quay ? 0.92 : near); if (!quay) c.lerp(dirt, clamp((K[i] * 0.75 + 0.2) * (1 - f * 1.5), 0, 0.8)); if (T.bridge[i] || drop[i] > 1.6) c.copy(grey); out.push({ d: s * d, y: -0.012 - f * 0.03, c: lit(c, i, s * d).clone() }); } const q = drop[i] > 1.2 || T.bridge[i] || quay ? grey : c; out.push({ d: s * (W[i] + (drop[i] > 1.2 ? 1.02 : 1.6)), y: -drop[i], c: q.clone() }); return s > 0 ? out.reverse() : out; }, { mat: this.vergeMat, uv: gd.uv });
      this.strip((i) => [{ d: s * T.hw[i] + 0.02, y: 0.006, c: white }, { d: s * T.hw[i] - 0.13, y: 0.006, c: white }], { mat: paint(2) });
      const ka = col(th.kerb[0]), kb = col(th.kerb[1]); if (K.some((v) => v > 0.4)) this.strip((i) => { if (K[i] <= 0.4) return null; const q = i % 2 ? ka : kb, a = T.hw[i], l = [[0, 0.008], [0.12, 0.03], [0.62, 0.05], [T.kerbW, -0.01]].map(([d, y]) => ({ d: s * (a + d), y, c: q })); return s > 0 ? l.reverse() : l; }, { split: true, mat: paint(1) });
    }
    // painted markings
    const n = T.n, H = T.hw[0], mark_ = (a, b, d0, d1, colr) => this.strip(() => [{ d: Math.max(d0, d1), y: 0.008, c: colr }, { d: Math.min(d0, d1), y: 0.008, c: colr }], { mat: this.markMat || (this.markMat = paint(3)), from: a, to: b, split: false });
    const lane = H * 0.48, side = Math.sign(sample(T, T.line, n - 6)) || 1;
    const grid = (this.gridMarks = new THREE.Group()), roll = (this.rollMarks = new THREE.Group()); this.G.add(grid, roll);
    for (let i = 0; i < 12; i++) { const s = n - 3 - i * 4 + 1, d = (i % 2 ? -side : side) * lane; this.quad(s + 0.15, d, 0.12, 1.5, white); this.quad(s - 0.35, d + 0.72, 1.0, 0.1, white); this.quad(s - 0.35, d - 0.72, 1.0, 0.1, white); }
    grid.add(this.flushQuads(paint(4)));
    { const mark = (...a) => roll.add(mark_(...a)), y = col('#f5c400'); mark(n - 25, n - 24, -H, H, y); for (let a = n - T.def.form - 20; a < n - 2; a += 6) for (const d of [0, H * 0.92, -H * 0.92]) mark(a, a + 3, d - 0.06, d + 0.06, white); }
    // chequered finish line
    const P = []; for (let a = 0; a < 3; a++) for (let j = 0; j < Math.round(H * 2 / 0.45); j++) this.quad(-0.45 + a * 0.45, H - 0.225 - j * 0.45, 0.45, 0.45, (a + j) % 2 ? white : col('#141517'));
    this.flushQuads(paint(4)); this.setStart(standing);
    if (T.cross) this.bridge();
  }
  setStart(standing) { this.gridMarks.visible = standing; this.rollMarks.visible = !standing; }
  quad(s, d, along, across, c) { (this.quads || (this.quads = [])).push([s, d, along, across, c]); }
  flushQuads(mat) {
    const P = [], C = [], I = [], T = this.T; for (const [s, d, a, w, c] of this.quads || []) { const p = pointAt(T, s, d), sx = Math.sin(p.h), cx = Math.cos(p.h), b = P.length / 3; for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { P.push(p.x + (sx * a * u + cx * w * v) / 2, p.y + 0.009, p.z + (cx * a * u - sx * w * v) / 2); C.push(c.r, c.g, c.b); } I.push(b, b + 2, b + 1, b, b + 3, b + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.G.add(m); this.quads = null; return m;
  }
  bridge() {
    const { T } = this, { over, under } = T.cross, b = new Bag(), grey = '#a5a29a', span = T.bridgeSpan; const deck = [];
    for (let j = -span; j < span; j++) { const i = mod(over + j, T.n), p = pointAt(T, i + 0.5), w = T.wallL[i] + T.wallR[i] + 2; b.add(box(w, 0.55, 1.06), grey, { p: [p.x, p.y - 0.34, p.z], r: [0, p.h, 0] }, 0.9); }
    const u = pointAt(T, under), yo = T.y[over], du = T.h[over] - T.h[under], w = (T.hw[0] + 2.6) * 2 / Math.max(0.5, Math.abs(Math.sin(du)));
    for (const s of [1, -1]) { const q = pointAt(T, under, s * (T.wallL[under] + 3.1)); b.add(box(4.2, yo - u.y + 0.2, w), '#8f8c85', { p: [q.x, (yo + u.y) / 2 - 0.35, q.z], r: [0, q.h, 0] }, 0.92); b.add(box(0.14, 0.4, w + 0.6), T.def.theme === 'fell' ? '#1f56b8' : '#d3222a', { p: [q.x - s * 2.12 * Math.cos(q.h), u.y + 1.5, q.z + s * 2.12 * Math.sin(q.h)], r: [0, q.h, 0] }, 0.6); }
    const m = (this.deck = new THREE.Mesh(b.build(), this.kit)); m.castShadow = m.receiveShadow = true; this.G.add(m);
    // banner on both faces of the deck
    for (const s of [1, -1]) { const i = mod(over, T.n), q = pointAt(T, i, s * ((s > 0 ? T.wallL[i] : T.wallR[i]) + 1.08)), a = this.board(0, 9, 0.62); a.position.set(q.x, q.y - 0.3, q.z); a.rotation.y = q.h + (s > 0 ? Math.PI / 2 : -Math.PI / 2); this.G.add(a); }
  }
  board(k, w, h) { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv, one = w / h < 8; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * (one ? 0.5 : 1), 1 - (k + 1 - u.getY(i)) / 8); return new THREE.Mesh(g, this.adMat || (this.adMat = this.surface({ map: tex('ads'), roughness: 0.6, emissive: '#ffffff', emissiveMap: tex('ads'), emissiveIntensity: this.th.night ? 0.35 : 0 }))); }

  inst(geo, list, mat = this.kit, cast = true) { // list: [{x,y,z,r,s,c}]
    if (!list.length) return null;
    if (list.length > 70) { // split big sets into 80 m squares so off-screen ones can be skipped
      const cells = new Map(); for (const q of list) { const k = `${Math.floor(q.x / 80)},${Math.floor(q.z / 80)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); } if (cells.size > 1) { for (const c of cells.values()) for (let i = 0; i < c.length; i += 4000) this.instMesh(geo, c.slice(i, i + 4000), mat, cast); return null; }
    }
    return this.instMesh(geo, list, mat, cast);
  }
  instMesh(geo, list, mat, cast) {
    const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), c = new THREE.Color(); list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.set(q.rx || 0, q.r || 0, q.rz || 0, 'YXZ'); if (Array.isArray(q.s)) o.scale.set(...q.s); else o.scale.setScalar(q.s ?? 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (q.c) m.setColorAt(i, c.set(q.c)); }); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); this.G.add(m); if (this.lite) { m.receiveShadow = false; geo.computeBoundingSphere(); this.cells.push({ m, far: 150 + geo.boundingSphere.radius * 40 }); } return m;
  }
  barriers() {
    const { T, th } = this, blocks = [], tyres = [], ads = [], used = new Map(), key = (x, z) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`, quay = T.def.ground === 'concrete';
    const clash = (x, z, y, r) => { const a = Math.floor(x / 2), b = Math.floor(z / 2); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of used.get(`${a + i},${b + j}`) || []) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < r * r && Math.abs(p[2] - y) < 1.5) return true; return false; }, put = (x, z, y) => { const k = key(x, z); if (!used.has(k)) used.set(k, []); used.get(k).push([x, z, y]); };
    for (const s of [1, -1]) {
      const W = s > 0 ? T.wallL : T.wallR; let run = 0, px, pz, n = 0, adRun = 6;
      for (let i = 0; i <= T.n * 2; i++) {
        const f = i / 2, d = s * (sample(T, W, f) + 0.28), p = pointAt(T, f, d); if (i) run += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; const k = mod(Math.floor(f), T.n), risk = Math.max(...[0, 6, 12, 18].map((o) => -s * T.k[mod(k - o, T.n)])) > 1 / 40 && !T.bridge[k] && T.wallL[k] > T.hw[k] + 1.6;
        const yaw = Math.atan2(T.tx[k], T.tz[k]);
        if (risk ? run > 0.6 : run > 2.0) {
          if (!clash(p.x, p.z, p.y, risk ? 0.5 : 1.15)) { put(p.x, p.z, p.y); if (risk) { tyres.push({ x: p.x, y: p.y - 0.03, z: p.z, r: n, s: 1, c: n % 6 < 3 ? '#ffffff' : n % 12 < 6 ? '#ff4a3c' : '#45484d' }); } else blocks.push({ x: p.x, y: p.y - 0.04, z: p.z, r: yaw, c: th.blocks[n % 2] }); n++; }
          run = 0;
        }
        adRun -= 0.5; if (adRun <= 0 && !risk && Math.abs(T.k[k]) < 1 / 90 && !T.bridge[k] && !T.bridge[mod(k + 8, T.n)] && !T.bridge[mod(k - 8, T.n)]) { const q = pointAt(T, f, s * (sample(T, W, f) + 0.95)); if (this.free(q.x, q.z, 0.25, false)) { ads.push([q.x, q.y + 1.0, q.z, yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2) + (s > 0 ? Math.PI / 1 : Math.PI), (n * 3 + (s > 0 ? 1 : 4)) % 8]); adRun = quay ? 11 : 8; } }
      }
    }
    // plastic block: a tapered profile, two metres long
    const sh = new THREE.Shape(); [[-0.24, 0], [0.24, 0], [0.24, 0.14], [0.12, 0.34], [0.1, 0.66], [-0.1, 0.66], [-0.12, 0.34], [-0.24, 0.14]].forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y))); const bg = new THREE.ExtrudeGeometry(sh, { depth: 1.94, bevelEnabled: false }); bg.translate(0, 0, -0.97);
    const b1 = new Bag().add(bg, '#ffffff', {}, 0.5); this.inst(b1.build(), blocks);
    const tg = lathe([[0.17, 0.0], [0.27, 0.01], [0.3, 0.1], [0.27, 0.2], [0.27, 0.21], [0.3, 0.31], [0.27, 0.41], [0.27, 0.42], [0.3, 0.52], [0.27, 0.62], [0.17, 0.63], [0.15, 0.5]].filter((_, i) => !this.lite || [0, 2, 3, 5, 6, 8, 10].includes(i)), 12); this.inst(new Bag().add(tg, '#d9d9d6', {}, 0.85).build(), tyres);
    const g = new THREE.BufferGeometry(), P = [], N = [], U = [], I = []; for (const [x, y, z, r, k] of ads) { const m = this.board(k, 4.6, 0.92); m.position.set(x, y, z); m.rotation.y = r; m.updateMatrix(); const q = m.geometry.applyMatrix4(m.matrix), b = P.length / 3; P.push(...q.attributes.position.array); N.push(...q.attributes.normal.array); U.push(...q.attributes.uv.array); I.push(...Array.from(q.index.array, (v) => v + b)); }
    if (ads.length) { g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const m = new THREE.Mesh(g, this.adMat); m.castShadow = true; m.receiveShadow = true; this.G.add(m, new THREE.Mesh(g, this.surface({ color: '#8b8f92', roughness: 0.8, side: THREE.BackSide }))); }
  }

  // --- scenery helpers ------------------------------------------------------------------------
  free(x, z, r, keep = true) {
    const T = this.T; for (let i = 0; i < T.n; i += 3) { const d = Math.hypot(x - T.x[i], z - T.z[i]); if (d < 24) { const s = (x - T.x[i]) * T.tz[i] - (z - T.z[i]) * T.tx[i]; if (d < (s > 0 ? T.wallL[i] : T.wallR[i]) + 0.5 + r) return false; } }
    for (const p of this.placed) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (p[2] + r) ** 2) return false; if (keep) this.placed.push([x, z, r]); return true;
  }
  scatter(count, r, near, far, make, tries = 14) { const B = this.box, out = []; if (!this.high && count > 40) count = Math.round(count * 0.55); for (let i = 0; i < count * tries && out.length < count; i++) { const x = lerp(B.x0 - far, B.x1 + far, this.r()), z = lerp(B.z0 - far, B.z1 + far, this.r()), d = this.dist(x, z)[0]; if (d < near || d > far) continue; const y = this.at(x, z); const q = make(x, y, z, d); if (!q || !this.free(x, z, r)) continue; out.push({ x, y: y - 0.05, z, r: this.r() * TAU, ...q }); } return out; }
  beside(s, side, off) { const T = this.T, i = mod(Math.round(s), T.n), p = pointAt(T, s, side * ((side > 0 ? T.wallL[i] : T.wallR[i]) + off)); return { x: p.x, z: p.z, h: p.h, y: this.at(p.x, p.z) }; }
  mesh(bag, at = {}, mat = this.kit) { const m = new THREE.Mesh(bag.build(), mat); m.castShadow = m.receiveShadow = true; m.position.set(at.x || 0, at.y || 0, at.z || 0); m.rotation.y = at.r || 0; this.G.add(m); return m; }
  blob(r, seed, squash = 1, detail = 1) { const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.16 * Math.sin(v.x * 3.1 / r + seed) * Math.cos(v.y * 2.7 / r + seed * 2) + 0.12 * Math.sin(v.z * 4.3 / r + seed * 3); p.setXYZ(i, v.x * n, v.y * n * squash, v.z * n); } return smoothNormals(g); }

  start() {
    const T = this.T, H = T.hw[0], b = new Bag(), W = T.wallL[0] + 0.9, V = T.wallR[0] + 0.9, w = W + V, cx = (W - V) / 2, steel = '#cfd3d6'; const p = pointAt(T, 0.6);
    for (const [x, s] of [[W, 1], [-V, -1]]) { for (const z of [-0.25, 0.25]) b.add(cyl(0.07, 0.07, 5.3, 8), steel, { p: [x, 2.6, z] }, 0.4, 0.8); for (let y = 0.5; y < 5; y += 0.75) b.add(box(0.05, 0.05, 0.5), steel, { p: [x, y, 0], r: [0.5, 0, 0] }, 0.4, 0.8); }
    for (const y of [4.55, 5.2]) for (const z of [-0.25, 0.25]) b.add(cyl(0.05, 0.05, w, 8), steel, { p: [cx, y, z], r: [0, 0, Math.PI / 2] }, 0.4, 0.8);
    b.add(box(w * 0.62, 0.95, 0.1), '#ffd400', { p: [cx, 4.88, -0.34] }, 0.6); b.add(box(1.86, 0.52, 0.16), '#141517', { p: [0, 4.12, -0.36] }, 0.6); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) for (const s of [-1, 1]) b.add(box(0.2, 0.2, 0.02), '#141517', { p: [cx + s * (w * 0.31 - 0.1 - i * 0.0) - s * (i % 4) * 0.2, 4.51 + j * 0.2 + Math.floor(i / 4) * 0.2 * 0 + (Math.floor(i / 4) % 2) * 0.4, -0.4] }, 0.6);
    const m = this.mesh(b, { x: p.x, y: p.y, z: p.z, r: p.h }); m.position.y -= 0.02;
    const t = canvasTexture(2048, 256, (g) => { g.scale(2, 2); g.fillStyle = '#ffd400'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#141517'; g.font = '800 108px "Barlow Condensed","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(T.def.name.toUpperCase(), 512, 70); }), sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.42, w * 0.0525), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: this.th.night ? 0.55 : 0.05 })); sign.position.set(cx, 4.88, -0.4); sign.rotation.y = Math.PI; m.add(sign);
    this.bulbs = Array.from({ length: 5 }, (_, i) => { const q = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), new THREE.MeshBasicMaterial({ color: '#3a0a0a' })); q.position.set(0.68 - i * 0.34, 4.12, -0.45); m.add(q); return q; }); this.setLights(0);
    // grandstand on the outside of the main straight
    const g = this.beside(26, 1, 6.5), st = new Bag(), rows = 6, L = 30; if (this.free(g.x, g.z, 9)) for (const o of [-10, 0, 10]) this.placed.push([g.x + Math.sin(g.h) * o, g.z + Math.cos(g.h) * o, 6]);
    for (let i = 0; i < rows; i++) st.add(box(0.95, 0.45 * (i + 1), L), i % 2 ? '#a9aca9' : '#bcbfbc', { p: [i * 0.95, 0.225 * (i + 1), 0] }, 0.9);
    for (let i = -2; i <= 2; i++) { st.add(cyl(0.07, 0.07, 6.2, 8), '#e9ebe9', { p: [rows * 0.95, 3.1, i * L / 4.2] }, 0.5, 0.4); st.add(box(6.6, 0.1, 0.12), '#e9ebe9', { p: [2.7, 5.9, i * L / 4.2], r: [0, 0, -0.07] }, 0.5, 0.4); } st.add(box(6.9, 0.07, L + 0.8), this.th.night ? '#e07a18' : '#d3222a', { p: [2.6, 6.02, 0], r: [0, 0, -0.07] }, 0.6);
    const base = Math.min(g.y, T.y[26]) + 0.05; this.mesh(st, { x: g.x, y: base, z: g.z, r: g.h }); const fan = new Bag(); fan.add(this.lite ? box(0.32, 0.5, 0.22) : rbox(0.34, 0.52, 0.24, 0.1, 2), '#ffffff', { p: [0, 0.32, 0] }, 0.9); fan.add(new THREE.SphereGeometry(0.115, this.lite ? 5 : 8, this.lite ? 3 : 6), '#c99a78', { p: [0, 0.72, 0] }, 0.8); const fans = [], C = ['#d8262c', '#1c5fd0', '#ffd400', '#f4f4f0', '#2b2f36', '#ff7a1a', '#0f8a4b', '#9aa7b3', '#e33f7f'];
    for (let i = 0; i < rows; i++) for (let j = 0; j < 44; j++) if (this.r() < 0.72) { const x = i * 0.95 + 0.05, z = (j - 21.5) * 0.66 + (this.r() - 0.5) * 0.2, c = Math.cos(g.h), s = Math.sin(g.h); fans.push({ x: g.x + x * c + z * s, y: base + 0.45 * (i + 1), z: g.z - x * s + z * c, r: g.h - Math.PI / 2 + (this.r() - 0.5) * 0.8, s: 0.92 + this.r() * 0.2, c: C[Math.floor(this.r() * C.length)] }); } this.inst(fan.build(), fans, this.kit, false);
    // paddock awnings and race control
    const tent = new Bag(); tent.add(new THREE.ConeGeometry(3.1, 1.1, 4), '#ffffff', { p: [0, 3.05, 0], r: [0, Math.PI / 4, 0] }, 0.8); tent.add(box(4.36, 0.34, 4.36), '#f0f0ec', { p: [0, 2.38, 0] }, 0.8); for (const x of [-2.1, 2.1]) for (const z of [-2.1, 2.1]) tent.add(cyl(0.04, 0.04, 2.4, 6), '#c9cdd0', { p: [x, 1.2, z] }, 0.4, 0.7); tent.add(box(1.6, 0.85, 0.7), '#d3222a', { p: [-0.9, 0.43, 1.2] }, 0.5); tent.add(box(0.9, 0.55, 1.6), '#33373d', { p: [1.1, 0.28, -0.3] }, 0.6);
    const tents = []; for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const q = this.beside(-12 - i * 5.2, s, 7 + r * 7.5); if (this.free(q.x, q.z, 2.5)) tents.push({ x: q.x, y: q.y + 0.1, z: q.z, r: q.h, c: C[(i * 2 + r * 3 + (s > 0 ? 0 : 4)) % C.length] }); } this.inst(tent.build(), tents.slice(0, 26), this.kitFlat);
    for (const s of [6, 12, 40, 52, -8]) { const q = this.beside(s, -1, 5.5); if (!this.free(q.x, q.z, 5)) continue; const rc = new Bag(); rc.add(box(6, 3, 9), '#eceae4', { p: [0, 1.5, 0] }, 0.85); rc.add(box(5, 2.6, 7), '#f6f4ee', { p: [0.3, 4.3, 0] }, 0.85); rc.add(box(0.08, 1.4, 6.6), '#203040', { p: [-2.24, 4.5, 0] }, 0.1, 0.7); rc.add(box(0.08, 1.5, 7.6), '#203040', { p: [-3.02, 1.7, 0] }, 0.1, 0.7); rc.add(box(6.4, 0.2, 9.4), '#ffd400', { p: [0, 3.05, 0] }, 0.6); rc.add(box(6, 0.22, 8), '#33373d', { p: [0.2, 5.7, 0] }, 0.7); rc.add(cyl(0.04, 0.04, 4, 6), '#dddddd', { p: [1.6, 7.6, 2.5] }, 0.4, 0.8); this.mesh(rc, { x: q.x, y: q.y + 0.1, z: q.z, r: q.h + Math.PI }, this.kitFlat); break; }
  }
  setLights(n, go) { if (this.litNow === `${n}${go}`) return; this.litNow = `${n}${go}`; this.bulbs.forEach((b, i) => b.material.color.set(i < n ? '#ff2a1a' : '#3a0a0a').multiplyScalar(i < n ? 2.2 : 1)); }

  marshals() {
    const T = this.T, man = new Bag(); man.add(limb([-0.09, 0.05, 0], [-0.08, 0.85, 0], 0.075, 0.09), '#2b3038', {}, 0.9); man.add(limb([0.09, 0.05, 0], [0.08, 0.85, 0], 0.075, 0.09), '#2b3038', {}, 0.9); man.add(rbox(0.42, 0.62, 0.26, 0.11, 3), '#ff7a1a', { p: [0, 1.15, 0] }, 0.85); man.add(rbox(0.43, 0.07, 0.27, 0.03, 2), '#f4f4ea', { p: [0, 1.08, 0] }, 0.5); man.add(new THREE.SphereGeometry(0.125, 12, 9), '#c99a78', { p: [0, 1.62, 0] }, 0.8); man.add(new THREE.SphereGeometry(0.135, 12, 6, 0, TAU, 0, 1.5), '#f4f4ea', { p: [0, 1.65, 0] }, 0.6); man.add(limb([0.2, 1.36, 0], [0.42, 1.62, 0.24], 0.06, 0.05), '#ff7a1a', {}, 0.85); man.add(limb([-0.2, 1.36, 0], [-0.3, 0.9, 0.04], 0.06, 0.05), '#ff7a1a', {}, 0.85); man.add(box(1.5, 0.45, 1.2), '#8d8f8c', { p: [0, -0.2, 0] }, 0.9);
    const posts = [], g = new THREE.PlaneGeometry(0.85, 0.62, 8, 3); g.translate(0.45, 0.1, 0); this.posts = []; this.flagMats = { yellow: new THREE.MeshStandardMaterial({ color: '#ffd400', side: THREE.DoubleSide, roughness: 0.8 }), blue: new THREE.MeshStandardMaterial({ color: '#1c5fd0', side: THREE.DoubleSide, roughness: 0.8 }), green: new THREE.MeshStandardMaterial({ color: '#0f9a4b', side: THREE.DoubleSide, roughness: 0.8 }) };
    const spots = T.corners.map((c) => [c.start - 4, -c.dir]); spots.push([38, -1]); for (const [s, side] of spots) { let q = this.beside(s, side, 1.7), sd = side; if (!this.free(q.x, q.z, 0.7)) { sd = -side; q = this.beside(s, sd, 1.7); if (!this.free(q.x, q.z, 0.7)) continue; } const y = Math.max(q.y, sample(T, T.y, s) - 0.1) + 0.35, r = q.h + Math.PI; posts.push({ x: q.x, y, z: q.z, r }); const pole = new THREE.Group(), f = new THREE.Mesh(g, this.flagMats.yellow); pole.add(f); pole.position.set(q.x + (0.42 * Math.cos(r) + 0.26 * Math.sin(r)), y + 1.8, q.z + (-0.42 * Math.sin(r) + 0.26 * Math.cos(r))); pole.rotation.y = r; pole.visible = false; this.G.add(pole); this.posts.push({ s: mod(s, T.n), pole, f }); } this.inst(man.build(), posts);
  }
  // hazardAt: lap position of an incident, blueAt: lap position of a kart being lapped
  setFlags(hazardAt, blueAt, green, time) { const n = this.T.n; for (const p of this.posts) { const d = hazardAt == null ? 1e9 : mod(hazardAt - p.s, n), b = blueAt == null ? 1e9 : mod(p.s - blueAt, n), kind = d < 90 ? 'yellow' : green ? 'green' : b < 60 ? 'blue' : null; p.pole.visible = !!kind; if (kind) { p.f.material = this.flagMats[kind]; p.pole.rotation.z = Math.sin(time * 9 + p.s) * 0.55 + 0.2; p.f.rotation.y = Math.sin(time * 13 + p.s) * 0.35; } } }

  trees() {
    const V = '#6b4d32', cyp = () => { const b = new Bag(); b.add(cyl(0.12, 0.16, 1.2, 6), V, { p: [0, 0.6, 0] }, 0.95); const g = lathe([[0.02, 8.7], [0.16, 8.1], [0.33, 7.3], [0.5, 6.4], [0.64, 5.4], [0.74, 4.4], [0.79, 3.4], [0.77, 2.4], [0.66, 1.5], [0.42, 0.85], [0.05, 0.7]], 11), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.13 * Math.sin(a * 3 + y * 2.1) + 0.09 * Math.sin(a * 5 - y * 3.4); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } smoothNormals(g); return b.add(g, (c, x, y) => c.set('#2f4f2a').lerp(col('#5a7a38'), clamp(y / 9, 0, 1) * 0.6), {}, 0.95).build(); };
    const pine = () => { const b = new Bag(); b.add(tube([[0, 0, 0], [0.15, 2.4, 0.1], [-0.1, 4.6, 0], [0.1, 6.2, 0.1]], 0.17, 6, 6), '#8a5f41', {}, 0.95); [[0, 6.7, 0, 2.5], [1.5, 6.3, 0.6, 1.6], [-1.4, 6.35, -0.5, 1.7], [0.2, 6.3, 1.6, 1.5], [-0.3, 6.4, -1.6, 1.4]].forEach(([x, y, z, r], i) => b.add(this.blob(r, i * 2.1, 0.42), (c, X, Y) => c.set('#35572b').lerp(col('#7d9a48'), clamp((Y - 5.6) / 2, 0, 1)), { p: [x, y, z] }, 0.95)); return b.build(); };
    const fir = (a, z) => { const b = new Bag(); b.add(cyl(0.13, 0.2, 1.6, 6), V, { p: [0, 0.8, 0] }, 0.95); for (let i = 0; i < 5; i++) { const r = 1.95 - i * 0.36, h = 2.5 - i * 0.18, y = 1.1 + i * 1.35, g = new THREE.ConeGeometry(r, h, 9, 1, true), p = g.attributes.position; for (let j = 0; j < p.count; j++) if (p.getY(j) < 0) { const k = 1 + 0.17 * Math.sin(j * 2.4 + i); p.setX(j, p.getX(j) * k); p.setZ(j, p.getZ(j) * k); p.setY(j, p.getY(j) - 0.18 * Math.sin(j * 3.1)); } g.computeVertexNormals(); b.add(g, (c, X, Y) => c.set(a).lerp(col(z), clamp((Y - (y - h / 2)) / h, 0, 1) * 0.55), { p: [0, y + h / 2 - 0.2, 0], r: [0, i * 0.7, 0] }, 0.95); } return b.build(); };
    const leafy = (a, z) => { const b = new Bag(); b.add(cyl(0.12, 0.2, 2.6, 6), V, { p: [0, 1.3, 0] }, 0.95); [[0, 4, 0, 1.75], [0.9, 3.3, 0.4, 1.2], [-0.9, 3.4, -0.2, 1.25], [0.1, 3.1, -1, 1.1], [0, 5.2, 0.1, 1.1]].forEach(([x, y, w, r], i) => b.add(this.blob(r, i * 1.7, 0.92), (c, X, Y) => c.set(a).lerp(col(z), clamp((Y - 2.6) / 3.2, 0, 1)), { p: [x, y, w] }, 0.95)); return b.build(); };
    return { cyp, pine, fir, leafy };
  }
  tufts(count, a, b) { if (!this.high) return; const g = new THREE.BufferGeometry(), P = [], N = [], r = rng(5); for (let i = 0; i < 12; i++) { const t = r() * TAU, d = r() * 0.2, x = Math.cos(t) * d, z = Math.sin(t) * d, l = 0.1 + r() * 0.13, q = r() * TAU; P.push(x - Math.cos(q) * 0.018, 0, z - Math.sin(q) * 0.018, x + Math.cos(q) * 0.018, 0, z + Math.sin(q) * 0.018, x + (r() - 0.5) * 0.16, l, z + (r() - 0.5) * 0.16); for (let j = 0; j < 3; j++) N.push(0, 1, 0); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); const list = [], T = this.T, ca = col(a), cb = col(b); for (let i = 0; i < count; i++) { const s = this.r() * T.n, k = Math.floor(s), side = this.r() < 0.5 ? 1 : -1, W = side > 0 ? T.wallL : T.wallR, lo = T.hw[k] + 1.6, hi = W[k] + 0.6; if (T.bridge[k] || hi - lo < 1 || this.r() > (hi - lo) / 9) continue; const p = pointAt(T, s, side * lerp(lo, hi, Math.sqrt(this.r()))); list.push({ x: p.x, y: p.y - 0.03, z: p.z, r: this.r() * TAU, s: 0.55 + this.r() * 0.6, c: ca.clone().lerp(cb, this.r()) }); } const from = this.G.children.length; this.inst(g, list, new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), false); this.tuftSet = new THREE.Group(); this.tuftSet.add(...this.G.children.slice(from)); this.G.add(this.tuftSet); }
  water(y, c, rough = 0.16, more = {}) { const t = tex('water').clone(); t.repeat.set(170, 170); t.needsUpdate = true; const m = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.1, normalMap: t, normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 1.5, ...more })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; this.G.add(m); this.anim.push((time) => t.offset.set(time * 0.012, time * 0.018)); }

  // --- the first three venues; the others are in venues.js --------------------------------------------------------------------------
  boat() { const boat = new Bag(); boat.add(rbox(1.5, 0.8, 5.4, 0.35, 3, (v) => { const t = Math.max(0, v.z / 2.7); v.x *= 1 - t * t * 0.9; }), '#f6f4ee', { p: [0, 0.3, 0] }, 0.4); const sail = (pts) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setIndex([0, 1, 2, 2, 1, 0]); g.computeVertexNormals(); g.attributes.normal.array.fill(0.57); return g; }; boat.add(sail([[0, 1.2, -0.1], [0, 7.6, 0.3], [0.5, 1.2, -2.5]]), '#ffffff', {}, 0.8); boat.add(sail([[0, 1, 0.5], [0, 6.4, 0.4], [0.4, 0.9, 2.5]]), '#d3222a', {}, 0.8); boat.add(cyl(0.05, 0.05, 7.6, 6), '#d8d2c4', { p: [0, 4, 0.3] }, 0.5); return boat.build(); }
  lago() {
    const { box: B, r } = this, F = this.trees(); this.water(-2.2, '#2d6f8f');
    // villas with hipped terracotta roofs, and a campanile
    const villa = (w, h, d, wall) => { const b = new Bag(); b.add(box(w, h, d), wall, { p: [0, h / 2, 0] }, 0.9); const g = new THREE.ConeGeometry(0.7071, 1, 4, 1); g.rotateY(Math.PI / 4); b.add(g, '#b5583a', { p: [0, h + 0.95, 0], s: [w + 1.2, 1.9, d + 1.2] }, 0.85); b.add(box(w + 0.9, 0.16, d + 0.9), '#e9dfc8', { p: [0, h, 0] }, 0.9); for (let f = 0; f < Math.floor(h / 3); f++) for (const s of [1, -1]) { for (let i = 0; i < Math.floor(w / 2.4); i++) { const x = (i - (Math.floor(w / 2.4) - 1) / 2) * 2.3; b.add(box(0.95, 1.5, 0.08), '#2d3a40', { p: [x, 1.7 + f * 3, s * (d / 2 + 0.02)] }, 0.25, 0.4); for (const k of [-0.68, 0.68]) b.add(box(0.36, 1.55, 0.1), '#3f6b4f', { p: [x + k, 1.7 + f * 3, s * (d / 2 + 0.05)] }, 0.8); } for (let i = 0; i < Math.floor(d / 2.6); i++) b.add(box(0.08, 1.5, 0.95), '#2d3a40', { p: [s * (w / 2 + 0.02), 1.7 + f * 3, (i - (Math.floor(d / 2.6) - 1) / 2) * 2.5] }, 0.25, 0.4); } return b.build(); };
    [['#e8c48a', 11, 6.4, 8], ['#dfa07a', 9, 9.2, 8], ['#efe3c8', 13, 6.4, 9], ['#d98f6a', 8, 6.4, 8]].forEach(([c, w, h, d]) => this.inst(villa(w, h, d, c), this.scatter(5, 9, 32, 75, (x, y, z) => (y > -0.4 ? { r: Math.floor(r() * 4) * 1.57 + 0.12, y: y - 0.3 } : null)), this.kitFlat));
    const t = this.scatter(1, 5, 30, 60, (x, y, z) => (x < B.x0 && y > 0 ? {} : null), 400)[0]; if (t) { const b = new Bag(); b.add(box(4.2, 19, 4.2), '#e6cfa2', { p: [0, 9.5, 0] }, 0.9); b.add(box(4.8, 0.4, 4.8), '#d9bd8c', { p: [0, 15, 0] }, 0.9); for (const q of [0, 1]) b.add(box(q ? 4.3 : 1.5, 2.6, q ? 1.5 : 4.3), '#3a332c', { p: [0, 17, 0] }, 0.9); b.add(box(5, 0.4, 5), '#d9bd8c', { p: [0, 19, 0] }, 0.9); b.add(new THREE.ConeGeometry(3.1, 5, 4), '#b5583a', { p: [0, 21.6, 0], r: [0, Math.PI / 4, 0] }, 0.85); this.mesh(b, { ...t, r: 0.2 }, this.kitFlat); }
    const dry = (x, y, z) => (y > -0.7 ? { s: 0.75 + r() * 0.55, c: ['#ffffff', '#e8f0da', '#f4e8cf'][Math.floor(r() * 3)] } : null); const T = this.T, avenue = []; for (let s = T.n - 120; s < T.n + 120; s += 7) { const q = this.beside(s, 1, 16); if (this.free(q.x, q.z, 0.8)) avenue.push({ x: q.x, y: q.y - 0.1, z: q.z, r: s, s: 0.95 + r() * 0.2 }); }
    this.inst(F.cyp(), [...avenue, ...this.scatter(110, 1.2, 16, 90, dry)]); this.inst(F.pine(), this.scatter(60, 3, 17, 95, dry)); this.inst(F.leafy('#4f6b2c', '#9aa84e'), this.scatter(75, 2.2, 15, 85, dry));
    // vines in rows on any open ground
    const vines = [], v0 = this.scatter(6, 9, 26, 62, (x, y) => (y > -0.3 ? {} : null), 60); for (const q of v0) for (let i = -4; i <= 4; i++) for (let j = -6; j <= 6; j++) { const x = q.x + i * 2.1, z = q.z + j * 1.35; if ((!this.lite || (i + j) % 2) && this.dist(x, z)[0] > 17) vines.push({ x, y: this.at(x, z), z, r: r() * 6, s: 0.8 + r() * 0.3 }); } const vg = new Bag(); vg.add(cyl(0.03, 0.03, 1.3, 5), '#7a5b3c', { p: [0, 0.6, 0] }, 0.95); vg.add(this.blob(this.lite ? 0.7 : 0.6, 3, 0.75, this.lite ? 0 : 1), '#5f7f33', { p: [0, 1.15, 0] }, 0.95); this.inst(vg.build(), vines);
    this.inst(this.boat(), Array.from({ length: 13 }, () => ({ x: lerp(B.x0 - 120, B.x1 + 120, r()), y: -2.25, z: B.z0 - 85 - r() * 190, r: r() * TAU, s: 1 + r() * 0.5 }))); this.tufts(8000, '#8fae48', '#c9d070');
  }
  placeLamps() { const T = this.T; this.lamps = []; for (let s = 8; s < T.n; s += 30) { const q = this.beside(s, Math.round(s / 30) % 2 ? 1 : -1, 2); if (this.free(q.x, q.z, 1.4)) { const c = pointAt(T, s, 0); this.lamps.push({ x: q.x, z: q.z, y: q.y, r: Math.atan2(c.x - q.x, c.z - q.z) }); } } }
  lampPosts() {
    const b = new Bag(); b.add(cyl(0.11, 0.17, 12, 8), '#c4c8ca', { p: [0, 6, 0] }, 0.4, 0.7); b.add(box(2.4, 0.12, 0.3), '#c4c8ca', { p: [0, 12, 0.2] }, 0.4, 0.7); for (const x of [-0.85, 0, 0.85]) { b.add(box(0.7, 0.5, 0.22), '#2a2d31', { p: [x, 12, 0.35], r: [0.6, 0, 0] }, 0.5); b.add(box(0.6, 0.4, 0.05), '#fff3d6', { p: [x, 11.95, 0.49], r: [0.6, 0, 0] }, 0.4, 0, 3.2); }
    this.inst(b.build(), this.lamps.map((l) => ({ ...l }))); const gm = new THREE.PointsMaterial({ map: tex('glow'), size: 7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75, fog: false, color: this.th.lamp ? '#ffd29a' : '#ffffff' }), gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(this.lamps.flatMap((l) => [l.x + Math.sin(l.r) * 0.6, l.y + 12, l.z + Math.cos(l.r) * 0.6]), 3)); const pts = new THREE.Points(gg, gm); this.G.add(pts);
  }
  quay() {
    const { box: B, r, T } = this; this.water(-2.4, '#23465a', 0.1); this.lampPosts();
    // container stacks lined up with the quay
    const cg = box(2.44, 2.59, 6.06), cm = this.surface({ map: tex('container'), roughness: 0.75, metalness: 0.1 }), C = ['#b8322a', '#1f5f9c', '#2c7a55', '#d98a1f', '#7d8790', '#8a2f4a', '#e2dfd6', '#24505c', '#c65a22'], list = [];
    for (let x = B.x0 - 44; x < B.x1 + 32; x += 2.9) for (let z = B.z0 - 60; z < B.z1 + 30; z += 7.2) { const d = this.dist(x, z)[0]; if (Math.sin(x * 0.19 + 2) * Math.cos(z * 0.13) < -0.35 || Math.floor((z - B.z0 + 600) / 7.2) % 5 === 4) continue; if (d < 8 || !this.free(x, z, 2.9, false)) continue; const top = d < 16 ? 1 + Math.floor(r() * 2) : 1 + Math.floor(r() * 4); for (let h = 0; h < top; h++) list.push({ x: x + (r() - 0.5) * 0.12, y: 1.3 + h * 2.6 - 0.1, z: z + (r() - 0.5) * 0.2, r: 0, c: C[Math.floor(r() * C.length)] }); } this.inst(cg, list, cm);
    // ship-to-shore cranes
    const cr = new Bag(), R = '#d8402a'; for (const z of [-8, 8]) { for (const x of [-7, 7]) { cr.add(box(1.1, 26, 1.1), R, { p: [x, 13, z] }, 0.6); } cr.add(box(15, 1.2, 1), R, { p: [0, 10, z] }, 0.6); cr.add(box(1, 1.4, 1), R, { p: [0, 26, z] }, 0.6); } for (const x of [-7, 7]) cr.add(box(1, 1.3, 17), R, { p: [x, 25, 0] }, 0.6); for (const z of [-3, 3]) { cr.add(box(62, 1.5, 0.9), R, { p: [12, 27.5, z] }, 0.6); cr.add(limb([7, 41, 0], [36, 28, z], 0.18), '#e9e6de', {}, 0.6); cr.add(limb([7, 41, 0], [-17, 28, z], 0.18), '#e9e6de', {}, 0.6); } for (const z of [-7, 7]) cr.add(limb([7, 26, z], [7, 41, 0], 0.5), R, {}, 0.6); cr.add(box(7, 3.4, 6), '#ecebe6', { p: [-12, 29.8, 0] }, 0.7); cr.add(box(2.4, 2.4, 2.4), '#ecebe6', { p: [22, 25.4, 0] }, 0.5); cr.add(box(2.2, 0.9, 2.45), '#ffe9b8', { p: [22, 25.3, 0] }, 0.4, 0, 1.6); cr.add(new THREE.SphereGeometry(0.5, 8, 6), '#ff3020', { p: [7, 41.6, 0] }, 0.5, 0, 4); const cy = B.z1 + 22;
    this.inst(cr.build(), [{ x: B.x0 + 20, y: -0.2, z: cy, r: -Math.PI / 2 }, { x: B.x0 + 78, y: -0.2, z: cy, r: -Math.PI / 2 }, { x: B.x1 + 24, y: -0.2, z: B.z0 + 40, r: 0 }], this.kitFlat);
    // a loaded ship alongside
    const sp = new Bag(), hull = rbox(23, 13, 150, 5, 4, (v) => { const t = Math.max(0, (v.z - 40) / 35); v.x *= 1 - Math.min(1, t * t) * 0.92; if (v.y < 0) v.x *= 0.88; }); sp.add(hull, (c, x, y) => c.set(y < -1.5 ? '#8c2b22' : '#1b2f45'), { p: [0, 2.6, 0] }, 0.6); sp.add(box(21, 17, 11), '#eeece6', { p: [0, 15, -56] }, 0.8); for (let i = 0; i < 5; i++) sp.add(box(21.2, 0.9, 11.2), i % 2 ? '#22303c' : '#ffe2a6', { p: [0, 10 + i * 3, -56] }, 0.4, 0, i % 2 ? 0 : 0.8); for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const h = 1 + Math.floor(r() * 4); for (let k = 0; k < h; k++) sp.add(box(2.5, 2.5, 11), C[Math.floor(r() * C.length)], { p: [(j - 3) * 2.7, 10.2 + k * 2.6, -42 + i * 11.6] }, 0.8); } this.mesh(sp, { x: (B.x0 + B.x1) / 2 - 10, y: -2.4, z: B.z1 + 62, r: Math.PI / 2 }, this.kitFlat);
    // warehouse behind the grandstand
    const wh = new Bag(); wh.add(box(74, 11, 24), '#5d6a72', { p: [0, 5.5, 0] }, 0.8); wh.add(box(75, 0.8, 25), '#39434a', { p: [0, 11.2, 0] }, 0.8); for (let i = 0; i < 9; i++) { wh.add(box(4.6, 5.4, 0.2), i % 3 === 1 ? '#ffd58a' : '#e07a18', { p: [-32 + i * 8, 2.7, 12.05] }, 0.6, 0, i % 3 === 1 ? 0.9 : 0); wh.add(box(4.6, 1.1, 0.2), '#ffe6b0', { p: [-32 + i * 8, 8.4, 12.05] }, 0.4, 0, 1.1); } this.mesh(wh, { x: (B.x0 + B.x1) / 2, y: 0, z: B.z0 - 52 }, this.kitFlat);
  }
  fell() {
    const { r } = this, F = this.trees(), T = this.T, any = (lo, hi, C) => () => ({ s: lo + r() * (hi - lo), c: C[Math.floor(r() * C.length)] }), G = ['#ffffff', '#dfeedd', '#f2f0d8', '#cfe0d6'];
    const cab = new Bag(); cab.add(box(9, 3.2, 6), '#8a5c3a', { p: [0, 1.6, 0] }, 0.9); for (let i = 0; i < 6; i++) cab.add(box(9.1, 0.08, 6.1), '#6b4429', { p: [0, 0.3 + i * 0.52, 0] }, 0.95); for (const s of [1, -1]) cab.add(box(10.4, 0.22, 4.3), '#4b5a55', { p: [0, 4.35, s * 1.75], r: [s * 0.6, 0, 0] }, 0.8); for (const s of [1, -1]) cab.add(new THREE.CylinderGeometry(3.05, 3.05, 0.2, 3), '#8a5c3a', { p: [s * 4.4, 4.0, 0], r: [0, 0, Math.PI / 2], s: [0.75, 1, 1] }, 0.9); cab.add(box(1.1, 2.1, 0.1), '#33424a', { p: [0, 1.1, 3.05] }, 0.5); for (const x of [-2.8, 2.8]) cab.add(box(1.4, 1.1, 0.1), '#ffe2a0', { p: [x, 1.8, 3.05] }, 0.4, 0, 0.7); cab.add(box(0.8, 2.6, 0.8), '#8d8a84', { p: [2.6, 5.4, -1] }, 0.95); this.inst(cab.build(), this.scatter(7, 6, 24, 60, () => ({ y: undefined, r: r() * 6 })).map((q) => ({ ...q, y: this.at(q.x, q.z) - 0.2 })), this.kitFlat);
    // sheep keep to the infield, behind the barriers
    const sh = new Bag(); sh.add(this.blob(0.46, 1, 0.82), '#f2eee2', { p: [0, 0.66, 0], s: [0.85, 1, 1.25] }, 1); sh.add(rbox(0.2, 0.24, 0.32, 0.08, 2), '#2c2a28', { p: [0, 0.82, 0.66], r: [0.4, 0, 0] }, 0.9); for (const x of [-0.18, 0.18]) for (const z of [-0.3, 0.3]) sh.add(cyl(0.045, 0.04, 0.42, 5), '#2c2a28', { p: [x, 0.2, z] }, 0.9); this.inst(sh.build(), this.scatter(30, 1.1, 15, 34, any(0.85, 1.1, ['#ffffff', '#f4ecd8'])));
    this.inst(F.fir('#24452f', '#4f7a4a'), this.scatter(480, 1.4, 12, 90, any(0.75, 1.75, G))); this.inst(F.fir('#2d4a2a', '#6b8a45'), this.scatter(300, 1.4, 13, 105, any(0.9, 2.1, G))); this.inst(F.leafy('#b8641f', '#e9a936'), this.scatter(75, 2, 15, 80, any(0.8, 1.35, ['#ffffff', '#ffe9c0', '#ffd0a0']))); this.inst(F.leafy('#5d7a2e', '#b0b048'), this.scatter(45, 2, 15, 80, any(0.8, 1.3, G)));
    const rock = new Bag(); rock.add(this.blob(0.9, 5, 0.62), '#8f918c', {}, 0.95); this.inst(rock.build(), this.scatter(95, 0.8, 13.5, 70, () => ({ s: 0.4 + r() * 1.5 })), this.kitFlat); this.tufts(8500, '#7f9f4c', '#c2c668');
  }

  update(time, focus) { // keep the shadow map centred on the action, snapped to whole texels
    const s = this.sun, t = (2 * this.span) / s.shadow.mapSize.x, snap = (v) => Math.round(v / (t * 4)) * t * 4; s.target.position.set(snap(focus.x), snap(focus.y), snap(focus.z)); s.position.copy(s.target.position).addScaledVector(this.sunDir, 95); this.cull(focus); this.sky.material.uniforms.t.value = time; for (const a of this.anim) a(time);
  }
}
