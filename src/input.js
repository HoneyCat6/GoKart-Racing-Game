// Keyboard, touch and gamepad, merged into one set of pedals and a steering wheel.
import { clamp } from './track.js';
import { REACH } from './hands.js';
const KEYS = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost', KeyB: 'look', ShiftLeft: 'look' };
const TAPS = { KeyC: 'camera', KeyR: 'reset', Escape: 'pause', KeyP: 'pause', KeyE: 'up', KeyQ: 'down', KeyM: 'mute', KeyL: 'line', KeyF: 'full' };

export class Input {
  constructor(on) {
    this.on = on; this.down = new Set(); this.touch = { steer: 0, gas: false, brake: false, boost: false, look: false, used: false }; this.autoGas = true; this.active = false; this.pad = {};
    addEventListener('keydown', (e) => { if (e.target.closest?.('input, select, textarea, dialog') || e.metaKey || e.ctrlKey) return; const k = KEYS[e.code], t = TAPS[e.code]; if (this.active && (k || t)) e.preventDefault(); if (k) this.down.add(e.code); if (t && !e.repeat) this.on(t); });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => { this.down.clear(); this.on('blur'); });
  }
  bindTouch(pad, knob, buttons) {
    let id = null, x0 = 0, reach = REACH; const T = this.touch, set = (v) => { T.steer = v; knob.style.transform = `translateX(${-v * 46}px)`; };
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; x0 = e.clientX; reach = clamp(x0 - 8, 72, REACH); /* a thumb near the edge must still reach full lock */ T.used = true; try { pad.setPointerCapture(id); } catch {} e.preventDefault(); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const d = e.clientX - x0, most = reach * 1.12; if (Math.abs(d) > most) x0 = e.clientX - Math.sign(d) * most; set(-clamp((e.clientX - x0) / reach, -1, 1)); }); // hands.js turns this into steering
    const end = (e) => { if (e.pointerId === id) { id = null; set(0); } }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); pad.addEventListener('lostpointercapture', end);
    for (const [name, el] of Object.entries(buttons)) { const go = (v) => (e) => { e.preventDefault(); T.used = true; T[name] = v; el.classList.toggle('on', v); }; el.addEventListener('pointerdown', (e) => { try { el.setPointerCapture(e.pointerId); } catch {} go(true)(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, go(false)); el.addEventListener('contextmenu', (e) => e.preventDefault()); }
  }
  has(name) { for (const c of this.down) if (KEYS[c] === name) return true; return false; }
  read(k) {
    const T = this.touch, c = { steer: (this.has('left') ? 1 : 0) - (this.has('right') ? 1 : 0), throttle: this.has('gas') ? 1 : 0, brake: this.has('brake') ? 1 : 0, boost: this.has('boost') || T.boost, look: this.has('look') || T.look, analog: false, tap: true }; // tap: pedals that are all or nothing
    if (T.used && this.down.size === 0) { c.steer = T.steer; c.analog = true; if (T.brake) c.brake = 1; else if (T.gas || this.autoGas) { c.throttle = 1; c.cruise = !T.gas; } } // cruise: the game is holding the throttle, not the driver
    let g = null; try { g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.buttons.length > 6); } catch {}
    if (g) { const a = g.axes[0] || 0, v = Math.abs(a) < 0.1 ? 0 : (Math.abs(a) - 0.1) / 0.9; if (v || !c.steer) { c.steer = -Math.sign(a) * v; c.analog = true; c.bow = 1.5; } c.tap = false; c.throttle = Math.max(c.throttle, g.buttons[7].value); c.brake = Math.max(c.brake, g.buttons[6].value); c.boost ||= g.buttons[0].pressed; c.look ||= g.buttons[3]?.pressed; for (const [i, n] of [[5, 'up'], [4, 'down'], [9, 'pause'], [2, 'camera'], [1, 'reset']]) { const p = g.buttons[i]?.pressed; if (p && !this.pad[i]) this.on(n); this.pad[i] = p; } }
    c.reverse = c.brake > 0.5 && !c.throttle && k.u < 0.6; if (c.reverse) c.brake = 0; return c;
  }
}
