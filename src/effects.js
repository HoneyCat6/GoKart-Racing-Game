// Tyre marks, smoke, dust, sparks, rain and the racing-line guide.
import * as THREE from '../vendor/three.module.js';
import { gradeUniforms } from './grade.js';
import { sample, pointAt, clamp, mod } from './track.js';
import { WHEELS } from './kart.js';

export class Effects {
  constructor(scene, T, { wet = false, smoke = '#ffffff', dust = '#9c8a5e', max = 420, lite = false, snow = false } = {}) {
    this.scene = scene; this.T = T; this.wet = wet; this.G = new THREE.Group(); scene.add(this.G); this.smoke = new THREE.Color(smoke); this.dust = new THREE.Color(dust); this.last = new Map();
    // tyre marks: a ring buffer of quads
    this.Q = lite ? 900 : 2600; this.drops = lite ? 650 : 1500; const g = (this.mg = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.Q * 12), 3)); g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(this.Q * 4), 1)); const I = new Uint16Array(this.Q * 6); for (let i = 0; i < this.Q; i++) I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6); g.setIndex(new THREE.BufferAttribute(I, 1));
    const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, side: THREE.DoubleSide, vertexShader: 'attribute float a; varying float v; void main(){v=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v; void main(){gl_FragColor=vec4(.02,.02,.022,v);}' });
    this.marks = new THREE.Mesh(g, mm); this.marks.frustumCulled = false; this.marks.renderOrder = 1; this.G.add(this.marks); this.mi = 0;
    // particles
    this.N = max; const p = (this.pg = new THREE.BufferGeometry()); this.P = Array.from({ length: max }, () => ({ life: 0 })); this.pi = 0; for (const [n, k] of [['position', 3], ['tint', 4], ['size', 1]]) p.setAttribute(n, new THREE.BufferAttribute(new Float32Array(max * k), k).setUsage(THREE.DynamicDrawUsage));
    this.pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { scale: { value: 600 }, ...gradeUniforms }, vertexShader: 'attribute vec4 tint; attribute float size; varying vec4 c; uniform float scale; void main(){c=tint; vec4 m=modelViewMatrix*vec4(position,1.); gl_PointSize=min(size*scale/-m.z,260.); gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec4 c; void main(){vec2 p=gl_PointCoord-.5; float r=min(dot(p,p)*4.,1.); gl_FragColor=vec4(c.rgb,c.a*pow(1.-r,1.4)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const pts = new THREE.Points(p, this.pm); pts.frustumCulled = false; pts.renderOrder = 5; this.G.add(pts);
    if (wet) snow ? this.snowfall() : this.rain();
  }
  dispose() { this.scene.remove(this.G); this.G.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }

  emit(x, y, z, vx, vy, vz, size, grow, life, color, alpha, grav = 0) { const q = this.P[this.pi++ % this.N]; Object.assign(q, { x, y, z, vx, vy, vz, size, grow, life, t: life, c: color, a: alpha, g: grav }); }

  kart(k, id, near) { // called once a frame per kart
    const T = this.T, sh = Math.sin(k.h), ch = Math.cos(k.h), slope = 0; const wheel = (lx, lz) => [k.x + ch * lx + sh * lz, k.z - sh * lx + ch * lz]; const sp = Math.hypot(k.u, k.v); if (!near) { this.last.delete(id); return; }
    const rear = clamp(k.slideR * 5 + (k.lock || k.spin ? 0.6 : 0), 0, 1), front = clamp(k.slideF * 3.5, 0, 0.8), grassL = k.surfL === 'off', grassR = k.surfR === 'off', soft = T.def.ground !== 'concrete', prev = this.last.get(id) || [];
    const list = [[WHEELS.RX, WHEELS.REAR_Z, rear, 0.09, grassL, k.steer > 0.03 ? 1 - k.lift : 1], [-WHEELS.RX, WHEELS.REAR_Z, rear, 0.09, grassR, k.steer < -0.03 ? 1 - k.lift : 1], [WHEELS.FX, WHEELS.FRONT_Z, front, 0.055, grassL, 1], [-WHEELS.FX, WHEELS.FRONT_Z, front, 0.055, grassR, 1]], next = [];
    list.forEach(([lx, lz, slide, w, off, load], i) => {
      const [x, z] = wheel(lx, lz), a = off && soft ? clamp(sp / 9, 0, 0.5) : slide * load * (this.wet ? 0.25 : 0.62), p = prev[i]; let keep = p;
      if (a > 0.06 && sp > 1.5) { if (!p) keep = [x, z, a, k.y]; else { const d = Math.hypot(x - p[0], z - p[1]); if (d > 3) keep = [x, z, a, k.y]; else if (d > 0.22) { this.quad(p[0], p[3], p[1], x, k.y, z, w, p[2], a); keep = [x, z, a, k.y]; } } } else keep = null; next[i] = keep;
      if (Math.random() < 0.55) {
        if (off && soft && sp > 5) this.emit(x, k.y + 0.05, z, (Math.random() - 0.5) * 1.6 + sh * k.u * 0.25, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6 + ch * k.u * 0.25, 0.25, 1.5, 0.7, this.dust, 0.34, 2.2);
        else if (i < 2 && slide * load > 0.28 && sp > 4 && !this.wet) this.emit(x, k.y + 0.07, z, (Math.random() - 0.5) * 0.7 + sh * k.u * 0.12, 0.45, (Math.random() - 0.5) * 0.7 + ch * k.u * 0.12, 0.2, 1.7, 0.85, this.smoke, 0.3 * slide);
        else if (this.wet && sp > 8 && i < 2) this.emit(x, k.y + 0.12, z, (Math.random() - 0.5) * 2 + sh * k.u * 0.3, 1 + Math.random() * 1.2, (Math.random() - 0.5) * 2 + ch * k.u * 0.3, 0.2, 2.6, 0.55, this.smoke, clamp(sp / 90, 0.05, 0.3), 1.5);
      }
    }); this.last.set(id, next);
  }
  quad(x0, y0, z0, x1, y1, z1, w, a0, a1) { const l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = ((z1 - z0) / l) * w, nz = (-(x1 - x0) / l) * w, i = this.mi++ % this.Q; this.mg.attributes.position.array.set([x0 + nx, y0 + 0.014, z0 + nz, x0 - nx, y0 + 0.014, z0 - nz, x1 + nx, y1 + 0.014, z1 + nz, x1 - nx, y1 + 0.014, z1 - nz], i * 12); this.mg.attributes.a.array.set([a0, a0, a1, a1], i * 4); this.mg.attributes.position.addUpdateRange(i * 12, 12); this.mg.attributes.a.addUpdateRange(i * 4, 4); this.dirty = true; }
  sparks(x, y, z, n = 14) { const c = new THREE.Color(5, 2.6, 0.7); for (let i = 0; i < n; i++) this.emit(x, y + 0.15, z, (Math.random() - 0.5) * 7, Math.random() * 3.5, (Math.random() - 0.5) * 7, 0.05, 0, 0.3 + Math.random() * 0.3, c, 1, 9); }

  rain() { const n = this.drops, P = new Float32Array(n * 6), E = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 30, y = Math.random() * 14, z = Math.random() * 30; P.set([x, y, z, x, y, z], i * 6); E[i * 2 + 1] = 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('e', new THREE.BufferAttribute(E, 1)); this.rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, cam: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3() } }, vertexShader: 'attribute float e; uniform float t; uniform vec3 cam,vel; varying float a; void main(){ vec3 b=vec3(30.,14.,30.); vec3 p=position+vec3(1.2,-17.,.6)*t; p=mod(p-cam+b*.5,b)-b*.5; a=(1.-e*.8)*smoothstep(15.,9.,length(p.xz)); p+=cam-e*(vec3(1.2,-17.,.6)-vel)*.028; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.78,.84,.88,a*.34); }' }); const m = new THREE.LineSegments(g, this.rm); m.frustumCulled = false; m.renderOrder = 6; this.G.add(m); }
  snowfall() { // soft flakes in a box that travels with the camera
    const n = this.drops * 3, P = new Float32Array(n * 3); for (let i = 0; i < n; i++) P.set([Math.random() * 30, Math.random() * 14, Math.random() * 30], i * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    this.rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, h: { value: 600 }, cam: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3() } }, vertexShader: 'uniform float t,h; uniform vec3 cam; varying float a; void main(){ vec3 b=vec3(30.,14.,30.), p=position+vec3(1.1,-2.3,.7)*t; p.x+=sin(t*1.3+position.z*3.)*.3; p=mod(p-cam+b*.5,b)-b*.5; a=smoothstep(15.,10.,length(p.xz)); gl_Position=projectionMatrix*viewMatrix*vec4(p+cam,1.); gl_PointSize=clamp(h*.055/gl_Position.w,1.5,h*.018); }', fragmentShader: 'varying float a; void main(){ vec2 p=gl_PointCoord-.5; gl_FragColor=vec4(.86,.91,.97,a*.85*smoothstep(.25,.06,dot(p,p))); }' });
    const m = new THREE.Points(g, this.rm); m.frustumCulled = false; m.renderOrder = 6; this.G.add(m);
  }

  // chevrons along the racing line, green to go and red to brake
  guide(on) { if (!on) { if (this.gm) this.gm.visible = false; return; } if (!this.gm) { const s = new THREE.Shape(); [[0, 0.95], [0.4, 0.1], [0.4, -0.5], [0, 0.3], [-0.4, -0.5], [-0.4, 0.1]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); const g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2); this.gm = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 26); this.gm.frustumCulled = false; this.gm.renderOrder = 2; this.G.add(this.gm); } this.gm.visible = true; }
  updateGuide(k, prof) {
    if (!this.gm?.visible) return; const T = this.T, o = this.go || (this.go = new THREE.Object3D()), c = new THREE.Color(), step = 2.6, base = Math.ceil(k.s / step) * step;
    for (let i = 0; i < 26; i++) { const s = base + 1.5 + i * step, d = sample(T, T.line, s), a = pointAt(T, s, d), b = pointAt(T, s + 1, sample(T, T.line, s + 1)), dist = Math.max(0, mod(s - k.s, T.n) * T.ds - 1), v = sample(T, prof, s) * 0.95, can = Math.sqrt(v * v + 2 * 6 * dist), over = (k.u - can) / Math.max(can, 1); o.position.set(a.x, a.y + 0.03, a.z); o.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); o.scale.setScalar(clamp(1.2 - i * 0.012, 0.6, 1.2) * clamp((mod(s - k.s, T.n) - 1) / 3, 0, 1)); o.updateMatrix(); this.gm.setMatrixAt(i, o.matrix); this.gm.setColorAt(i, over > 0.02 ? c.set('#ff3b2a') : over > -0.09 ? c.set('#ffc61a') : c.set('#3fd46a')); }
    this.gm.instanceMatrix.needsUpdate = true; this.gm.instanceColor.needsUpdate = true;
  }
  update(dt, time, cam, h, vel) {
    const P = this.pg.attributes.position.array, C = this.pg.attributes.tint.array, S = this.pg.attributes.size.array; this.pm.uniforms.scale.value = h;
    this.P.forEach((q, i) => { if (q.life <= 0) { S[i] = 0; C[i * 4 + 3] = 0; return; } q.life -= dt; const f = Math.max(0, q.life / q.t), drag = Math.exp(-dt * (q.grow ? 1.8 : 0.4)); q.vx *= drag; q.vz *= drag; q.vy -= q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt; P.set([q.x, q.y, q.z], i * 3); C.set([q.c.r, q.c.g, q.c.b, q.a * f], i * 4); S[i] = q.size; });
    for (const n of ['position', 'tint', 'size']) this.pg.attributes[n].needsUpdate = true; if (this.dirty) { this.mg.attributes.position.needsUpdate = this.mg.attributes.a.needsUpdate = true; this.dirty = false; }
    if (this.rm) { this.rm.uniforms.t.value = time; this.rm.uniforms.cam.value.copy(cam); this.rm.uniforms.vel.value.copy(vel); if (this.rm.uniforms.h) this.rm.uniforms.h.value = h; }
  }
}
