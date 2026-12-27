// Race control: starts, timing, positions, flags and penalties.
import { mod, clamp, wrapAngle, sample, rng } from './track.js';
import { STEP, makeKart, placeKart, stepKart, collide, speedProfile } from './physics.js';
import { makeDriver, drive } from './ai.js';
import { DRIVERS } from './data.js';

export const RULES = { limits: 3, limitPenalty: 5, fairingPenalty: 5, corridorPenalty: 5, yellowLine: 25, fairingHit: 3.4 };
const IDLE = { steer: 0, throttle: 0, brake: 0, boost: false, analog: true };

export class Race {
  // opt: track, cls, mode ('race' | 'quali' | 'trial'), laps, grid (driver numbers, pole first), pace, wet, aids, autoGears, seed
  constructor(opt) {
    Object.assign(this, { laps: 5, pace: 0.9, wet: false, aids: true, autoGears: true, seed: 1, grid: [0] }, opt);
    const T = this.track; this.t = 0; this.clock = 0; this.sub = 0; this.events = []; this.rand = rng(this.seed * 7919); this.goAt = 0; this.lights = 0;
    this.grip = this.wet ? 0.68 : 1; this.prof = speedProfile(T, this.cls, this.grip);
    this.rolling = this.mode === 'race' && this.cls.start === 'rolling'; this.paceSpeed = 12.5;
    const lane = T.hw[0] * 0.48, poleSide = Math.sign(sample(T, T.line, T.n - 6)) || 1;
    this.cars = this.grid.map((id, slot) => {
      const k = makeKart(this.cls, id); k.grip = this.grip; k.auto = id ? true : this.autoGears; k.assist = id ? true : this.aids; if (this.wet) { k.best = 46; k.heat = [32, 32]; } // wet tyres work, and wear out, at much lower temperatures
     
      const D = makeDriver(id, (id ? this.pace : 0.88) * (this.cls.gears.length > 1 ? (T.def.id === 'quay' ? 0.95 : 0.98) : 1) * (this.wet ? 0.97 : 1), this.seed), side = slot % 2 ? -poleSide : poleSide; D.lane = side * lane;
      const e = { id, driver: DRIVERS[id], k, D, slot, lap: 0, prog: 0, top: 0, lapStart: 0, last: 0, best: 0, laps: [], sect: 0, sectors: [], splits: [], valid: true, strikes: 0, pen: 0, pens: [], done: false, finish: 0, out: null, ghost: 0, pos: slot + 1, press: null };
      let s;
      if (this.mode !== 'race') { s = T.n - 45; placeKart(T, k, s, 0, 8); }
      else if (this.rolling) placeKart(T, k, (s = T.n - T.def.form - Math.floor(slot / 2) * 4.4), D.lane, this.paceSpeed);
      else { placeKart(T, k, (s = T.n - 3 - slot * 4), D.lane); k.held = true; }
      e.prog = s - T.n; return e;
    });
    this.me = this.cars.find((e) => e.id === 0) || null;
    this.phase = this.mode !== 'race' ? 'go' : this.rolling ? 'form' : 'grid';
    this.hold = 0.5 + this.rand() * 1.3; if (this.rolling) for (const e of this.cars) e.k.pace = this.paceSpeed;
    this.order = this.cars.slice(); this.flag = null; this.checkered = false;
  }

  emit(type, e, data) { this.events.push({ type, e, me: e === this.me, ...data }); }

  step(ctl) { // one physics step
    const T = this.track, dt = STEP; this.t += dt; this.sub++;
    if (this.phase === 'go') this.clock += dt; else this.start(ctl);
    for (const e of this.cars) {
      const k = e.k, human = e === this.me && !e.done && !this.auto; let c = e.ctl || IDLE;
      if (human) c = ctl;
      else if (this.sub % 2 === e.id % 2) {
        if (this.phase === 'form') c = drive(T, k, e.D, this.prof, [], this.t, dt * 2, 'pace');
        else if (this.phase === 'go' && this.clock > e.D.react) {
          const p = e.D.pace; if (e.done) e.D.pace = Math.min(p, 0.72);
          c = drive(T, k, e.D, this.prof, this.karts || (this.karts = this.cars.map((q) => q.k)), this.t, dt * 2);
          if (c.rescue) this.rescue(e);
        } else c = { ...IDLE, throttle: 0.5 };
        e.ctl = c;
      }
      if (k.launch) { k.launchT -= dt; if (k.launchT < 0) k.launch = 0; }
      if (e.ghost > 0) e.ghost -= dt;
      stepKart(T, k, c, dt);
    }
    if (this.mode === 'race') this.contact();
    for (const e of this.cars) this.track1(e, dt);
    if (this.sub % 12 === 0) { this.rank(); this.air(); this.flags(); }
  }

  // --- starts --------------------------------------------------------------------------
  start(ctl) {
    const T = this.track, me = this.me;
    if (this.phase === 'grid') {
      const t = this.t - 2.2; const on = clamp(Math.floor(t / 0.75) + 1, 0, 5); if (on !== this.lights && t > 0) { this.lights = on; this.emit('light', null, { on }); }
      if (me) me.press = ctl.throttle > 0.3 && !ctl.cruise ? (me.press ?? this.t) : null;
      if (t > 5 * 0.75 + this.hold) this.go();
    } else {
      this.lights = 5; const lead = Math.max(...this.cars.map((e) => e.prog));
      for (const e of this.cars) {
        const away = Math.abs(e.k.d - e.D.lane); if (e.wasOut !== true && away > T.hw[0] * 0.62) { e.wasOut = true; this.penalty(e, RULES.corridorPenalty, 'Left the start corridor'); }
      }
      if (lead > -RULES.yellowLine) { this.hold -= STEP; if (this.hold < 0) this.go(); }
    }
  }
  go() {
    this.phase = 'go'; this.lights = 0; this.goAt = this.t; this.emit('go');
    for (const e of this.cars) { e.k.held = false; e.k.pace = 0; e.lapStart = 0; }
    const me = this.me; if (me && !this.rolling && this.cls.torque !== 'electric') {
      const held = me.press == null ? null : this.t - me.press;
      if (held != null && held < 0.75) { me.k.launch = 1; me.k.launchT = 1.1; this.emit('launch', me, { good: true }); }
      else if (held != null) { me.k.launch = -1; me.k.launchT = 0.8; this.emit('launch', me, { good: false }); }
    }
  }

  // --- timing and track limits ------------------------------------------------------------
  track1(e, dt) {
    const T = this.track, k = e.k, n = T.n; let ds = k.s - mod(e.prog, n); if (ds > n / 2) ds -= n; else if (ds < -n / 2) ds += n; e.prog += ds;
    if (this.phase !== 'go') return;
    if (e.prog > e.top) {
      const before = Math.floor(e.top / n), now = Math.floor(e.prog / n), third = Math.floor((mod(e.prog, n) / n) * 3);
      if (!e.started && e.prog >= 0) { e.started = true; e.lapStart = this.mode === 'race' ? 0 : this.clock; e.sect = 0; e.lap = 1; e.sectStart = e.lapStart; e.valid = true; if (this.mode !== 'race') this.emit('line', e); }
      else if (e.started && now > before) this.lapDone(e);
      else if (e.started && third > e.sect) { e.splits[e.sect] = this.clock - e.sectStart; this.emit('sector', e, { i: e.sect, time: e.splits[e.sect], at: this.clock - e.lapStart }); e.sectStart = this.clock; e.sect = third; }
      e.top = e.prog;
    }
    // all four wheels past the white line
    const over = Math.abs(k.d) - 0.55 - sample(T, T.hw, k.s);
    if (over > 0 && !T.bridge[Math.floor(k.s)]) { if (!e.out) e.out = { u: k.u, t: 0, hit: this.t - (e.hitAt ?? -9) < 1.2 }; e.out.t += dt; }
    else if (e.out && over < -0.3) {
      // only counts if the kart was not pushed and did not clearly lose out
      if (e.out.t > 0.2 && !e.out.hit && k.u > e.out.u * 0.72 && k.u > 7 && !e.done) this.limits(e);
      e.out = null;
    }
    if (k.hit) {
      const h = k.hit; k.hit = null; e.hitAt = this.t; e.bump = Math.max(e.bump || 0, h.power);
      if (h.front && h.power > RULES.fairingHit && k.fairing && !e.done) { k.fairing = 0; this.emit('fairing', e); if (this.mode !== 'race') { e.valid = false; } }
    }
  }
  limits(e) {
    if (this.mode !== 'race') { if (e.valid) { e.valid = false; this.emit('invalid', e); } return; }
    e.strikes++; if (e.strikes >= RULES.limits) this.penalty(e, RULES.limitPenalty, 'Track limits'); else this.emit('limits', e, { n: e.strikes });
  }
  penalty(e, sec, why) { e.pen += sec; e.pens.push({ sec, why }); this.emit('penalty', e, { sec, why }); }

  lapDone(e) {
    const past = (mod(e.prog, this.track.n) * this.track.ds) / Math.max(e.k.u, 1), now = this.clock - past, time = now - e.lapStart;
    e.splits[2] = now - e.sectStart; e.last = time; e.laps.push({ time, valid: e.valid });
    const pb = e.valid && (!e.best || time < e.best), first = !e.best; if (pb) e.best = time;
    this.emit('lap', e, { time, valid: e.valid, pb, first, n: e.lap, splits: e.splits.slice() });
    e.lap++; e.lapStart = now; e.sectStart = now; e.sect = 0; e.splits = []; e.valid = true;
    if (this.mode !== 'race') e.k.fairing = 1;
    if (e.done || this.mode === 'trial') return;
    if (e.lap > this.laps || this.checkered) {
      e.done = true; e.finish = now; e.lapsDone = e.lap - 1;
      if (e.k.fairing < 0.5 && this.mode === 'race') this.penalty(e, RULES.fairingPenalty, 'Front fairing out of position');
      if (!this.checkered && this.mode === 'race') { this.checkered = true; this.emit('checkered', e); }
      this.emit('finish', e);
    }
  }

  // --- racing ------------------------------------------------------------------------------
  contact() { const c = this.cars; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (!(c[i].ghost > 0 || c[j].ghost > 0)) collide(c[i].k, c[j].k); }

  rank() {
    this.order.sort((a, b) => (a.done && b.done ? b.lapsDone - a.lapsDone || a.finish - b.finish : a.done !== b.done ? (a.done ? -1 : 1) : b.prog - a.prog));
    if (this.phase !== 'go') this.order.sort((a, b) => a.slot - b.slot);
    this.order.forEach((e, i) => { if (e.pos !== i + 1 && e === this.me && this.phase === 'go' && this.clock > 1) this.emit('pos', e, { from: e.pos, to: i + 1 }); e.pos = i + 1; });
  }
  air() { // slipstream
    const n = this.track.n;
    for (const e of this.cars) {
      let best = 0; for (const o of this.cars) { if (o === e || Math.abs(o.k.y - e.k.y) > 1.5) continue; const g = mod(o.k.s - e.k.s, n) * this.track.ds; if (g > 1.4 && g < 15 && Math.abs(o.k.d - e.k.d) < 1.1) best = Math.max(best, 1 - (g - 2) / 13); }
      e.k.draft += (clamp(best * (e.k.u / 16 - 0.3), 0, 1) - e.k.draft) * 0.12;
    }
  }
  flags() {
    const n = this.track.n, me = this.me; this.hazard = null;
    for (const e of this.cars) {
      e.k.blue = false; if (this.mode !== 'race' || this.phase !== 'go' || e.done) continue;
      for (const o of this.cars) { const lead = o.prog - e.prog; if (o !== e && !o.done && lead > n * 0.5) { const behind = mod(e.k.s - o.k.s, n); if (behind < 18 && behind > 0) e.k.blue = true; } }
      const facing = Math.cos(e.k.h - this.track.h[Math.floor(e.k.s)]); e.slow = this.clock > 7 && (e.k.u < 4 || facing < 0.1) ? (e.slow || 0) + STEP * 12 : 0;
      if (e.slow > 0.5 && e !== me) this.hazard = e;
    }
    if (!me) return; const k = me.k; me.wrong = Math.cos(k.h - this.track.h[Math.floor(k.s)]) < -0.3 && k.u > 1.5;
    const near = this.hazard && mod(this.hazard.k.s - k.s, n) < 110;
    this.flag = this.checkered && this.mode === 'race' ? 'checkered' : near ? 'yellow' : k.blue ? 'blue' : null;
  }
  rescue(e) {
    const T = this.track, k = e.k, back = e === this.me ? 4 : 0; placeKart(T, k, k.s - back, clamp(sample(T, T.line, k.s - back), -2.5, 2.5), 3); e.ghost = 2.2; e.out = null; k.launch = 0; this.emit('rescue', e);
  }

  // --- results -------------------------------------------------------------------------------
  get over() { return this.cars.every((e) => e.done); }
  settle(max = 150) { // run the rest of the race without drawing it
    this.auto = true; let i = 0; const lim = max / STEP; while (!this.over && i++ < lim) this.step(IDLE);
  }
  results() {
    const n = this.track.n, rows = this.cars.map((e) => ({ id: e.id, driver: e.driver, laps: e.done ? e.lapsDone : Math.max(0, Math.floor(e.prog / n)), time: e.done ? e.finish + e.pen : null, best: e.best, pen: e.pen, pens: e.pens, slot: e.slot, prog: e.prog }));
    rows.sort((a, b) => b.laps - a.laps || (a.time != null && b.time != null ? a.time - b.time : b.prog - a.prog));
    rows.forEach((r, i) => { r.pos = i + 1; r.gap = i === 0 ? 0 : r.laps < rows[0].laps ? null : r.time - rows[0].time; r.down = rows[0].laps - r.laps; });
    return rows;
  }
}

// AI qualifying: each driver does a real flying lap, simulated on an empty track.
export function qualify(opt, ids) {
  return ids.map((id) => {
    const r = new Race({ ...opt, mode: 'quali', laps: 1, grid: [id] }); r.auto = true; let i = 0; while (!r.cars[0].done && i++ < 200 / STEP) r.step(IDLE);
    const e = r.cars[0]; return { id, best: e.best || (e.last ? e.last + 0.6 : 999) };
  });
}
