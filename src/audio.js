// All sound is synthesised: no audio files. Each engine is a short loop of firing pulses whose playback speed follows the revs.
import { clamp, lerp } from './track.js';

export class Sound {
  constructor() { this.vol = 0.7; this.ready = false; this.others = []; }
  start() { // must be called from a click or key press
    if (this.ready) { this.ctx.resume?.(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { const c = (this.ctx = new AC()); this.out = c.createGain(); this.out.gain.value = this.vol; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; this.out.connect(comp).connect(c.destination); this.world = c.createGain(); this.world.connect(this.out); this.noise = this.makeNoise(); this.loops = {}; this.ready = true; c.resume?.(); this.beds(); } catch { this.ready = false; }
  }
  setVolume(v) { this.vol = v; if (this.ready) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }
  duck(on) { if (this.ready) this.world.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.06); }
  makeNoise() { const c = this.ctx, b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }

  // one loop per engine type, holding several firing cycles that differ slightly
  loop(kind) {
    if (this.loops[kind]) return this.loops[kind]; const c = this.ctx, sr = c.sampleRate, spec = { two: [9000, 1, 16], four: [3600, 0.5, 8], electric: [3500, 1, 8] }[kind], f = (spec[0] / 60) * spec[1], len = Math.round(sr / f), n = len * spec[2], b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (let k = 0; k < spec[2]; k++) {
      const amp = 0.9 + Math.random() * 0.2, off = Math.random() * 0.03;
      for (let i = 0; i < len; i++) {
        const t = i / sr, p = i / len; let v = 0;
        if (kind === 'two') { for (let h = 1; h < 26; h++) v += (Math.sin(6.2832 * h * (p + off * 0.2) + h * h * 0.37) / Math.pow(h, 0.75)) * (h > 5 && h < 12 ? 1.5 : 1); v = v * 0.2 + (Math.random() - 0.5) * 0.5 * Math.exp(-p * 7); }
        else if (kind === 'four') { v = Math.sin(6.2832 * 88 * t) * Math.exp(-t * 60) * 1.3 + Math.sin(6.2832 * 205 * t + 1) * Math.exp(-t * 95) * 0.7 + (Math.random() - 0.5) * Math.exp(-t * 140) * 1.3 + Math.sin(6.2832 * 2 * p) * 0.12; }
        else { for (const [h, a] of [[1, 0.12], [8, 0.4], [16, 0.22], [24, 0.12], [40, 0.05]]) v += Math.sin(6.2832 * h * p) * a; }
        d[k * len + i] += v * amp;
      }
    }
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= m; return (this.loops[kind] = { b, ref: spec[0] });
  }
  engine(kind, own) { const c = this.ctx, L = this.loop(kind), s = c.createBufferSource(); s.buffer = L.b; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.8; const g = c.createGain(); g.gain.value = 0; let tail = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); g.connect(p); tail = p; } s.connect(f).connect(g); tail.connect(this.world); s.start(0, Math.random() * L.b.duration); return { s, f, g, p: tail === g ? null : tail, ref: L.ref, kind, own }; }
  bed(type, freq, q) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(this.world); s.start(); return { f, g }; }
  beds() { this.squeal = this.bed('bandpass', 1050, 7); this.scrub = this.bed('bandpass', 520, 1.2); this.wind = this.bed('lowpass', 500, 0.3); this.dirt = this.bed('lowpass', 260, 0.8); this.rainy = this.bed('highpass', 2600, 0.3); const c = this.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'square'; f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0; o.connect(f).connect(g).connect(this.world); o.start(); this.kerb = { o, g }; }

  setup(kind, rivals) { if (!this.ready) return; this.clear(); this.me = this.engine(kind, true); this.others = Array.from({ length: Math.min(rivals, this.voices || 11) }, () => this.engine(kind, false)); this.next = 0; }
  clear() { for (const e of [this.me, ...this.others]) if (e) { try { e.s.stop(); } catch {} e.g.disconnect(); } this.me = null; this.others = []; }

  // k: my kart; list: rivals [{k}]; cam: camera position and right vector
  update(k, list, cam, wet, snow) {
    if (!this.ready || !this.me) return; const c = this.ctx, t = c.currentTime; if (t < this.next) return; this.next = t + 0.033; // thirty updates a second is plenty
    // each change is an event the audio engine has to keep track of, so leave out the ones nobody could hear
    const set = (p, v, s = 0.03) => { if (p.sent !== undefined && Math.abs(v - p.sent) <= Math.abs(p.sent) * 0.012 + 1e-4) return; p.sent = v; p.setTargetAtTime(v, t, s); }, sp = Math.hypot(k.u, k.v), n = clamp(k.rpm / k.cls.maxRpm, 0, 1.1), e = this.me;
    const elec = e.kind === 'electric', load = k.throttle;
    set(e.s.playbackRate, Math.max(0.12, (k.rpm + (Math.random() - 0.5) * 60) / e.ref)); set(e.f.frequency, lerp(500, elec ? 5200 : 2300, n) + load * (elec ? 1800 : 3800) * n + 200); set(e.g.gain, elec ? 0.03 + n * 0.12 + load * 0.05 : (0.13 + n * 0.12) * (0.5 + load * 0.5));
    if (this.others.length < list.length) this.share(list, cam);
    this.others.forEach((o, i) => { const q = (this.others.length < list.length ? o.car : list[i])?.k; if (!q) return set(o.g.gain, 0); const dx = q.x - cam.x, dz = q.z - cam.z, d = Math.hypot(dx, dz, q.y - cam.y) + 0.1, vx = Math.sin(q.h) * q.u - Math.sin(k.h) * k.u, vz = Math.cos(q.h) * q.u - Math.cos(k.h) * k.u, close = -(vx * dx + vz * dz) / d; set(o.s.playbackRate, Math.max(0.12, (q.rpm / o.ref) * clamp(1 + close / 200, 0.75, 1.3))); set(o.g.gain, d > 70 ? 0 : (elec ? 0.06 : 0.17) * (0.5 + q.throttle * 0.5) / (1 + d * 0.3), 0.05); set(o.f.frequency, 500 + 4200 / (1 + d * 0.08)); if (o.p) set(o.p.pan, clamp((dx * cam.rx + dz * cam.rz) / d, -0.9, 0.9)); });
    const slide = clamp(Math.max(k.slideR * 4, k.slideF * 3) + (k.lock ? 0.6 : 0), 0, 1) * (k.off ? 0.15 : 1), lat = clamp(Math.abs(k.ay) / (k.cls.grip * 9.81) - 0.72, 0, 0.3); set(this.squeal.g.gain, wet ? slide * 0.03 : slide * 0.2, 0.05); set(this.squeal.f.frequency, 860 + sp * 14 + slide * 240); set(this.scrub.g.gain, (lat * 0.35 + slide * 0.12) * (k.off ? 0 : 1), 0.06);
    set(this.wind.g.gain, clamp((sp - 6) / 60, 0, 0.3)); set(this.wind.f.frequency, 300 + sp * 26); set(this.dirt.g.gain, k.off * clamp(sp / 18, 0, 0.55), 0.04); set(this.rainy.g.gain, wet && !snow ? 0.035 + sp * 0.0012 : 0, 0.3);
    const kb = k.surfL === 'kerb' || k.surfR === 'kerb'; set(this.kerb.g.gain, kb ? clamp(sp / 60, 0, 0.32) : 0, 0.02); set(this.kerb.o.frequency, Math.max(8, sp * 1.1));
  }
  share(list, cam) { // fewer voices than rivals: give them to the nearest, and let a kart keep the voice it has
    const near = list.map((e) => [Math.hypot(e.k.x - cam.x, e.k.z - cam.z), e]).sort((a, b) => a[0] - b[0]).slice(0, this.others.length).map((q) => q[1]), free = near.filter((e) => !this.others.some((o) => o.car === e)); for (const o of this.others) if (!near.includes(o.car)) o.car = free.pop();
  }
  hit(power) { if (!this.ready) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), v = clamp(power / 9, 0.08, 0.8); s.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(1600, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.2); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + 0.3); this.tone(90, 0.16, v * 0.8, 'sine', 45); }
  tone(freq, len = 0.12, v = 0.14, type = 'square', to) { if (!this.ready) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02); }
}
