// Decides how many pixels to draw. Starts at full resolution and only backs off for a machine that is steadily too slow.
//   full:  pixels per CSS pixel at best quality     floor: never go below this
// Steps down in order: first cheaper shadows and extras, then resolution. It never steps up in the middle of a race,
// because changing resolution is itself a small stutter. A clean race earns one step back at the next start.
export class Sharpness {
  constructor(full, floor, fixed = false) {
    this.steps = [{ ratio: full, rich: true }]; if (!fixed) { this.steps.push({ ratio: full, rich: false }); for (let r = full * 0.86; r > floor * 1.04; r *= 0.86) this.steps.push({ ratio: r, rich: false }); if (full > floor * 1.04) this.steps.push({ ratio: floor, rich: false }); }
    this.at = 0; this.ceiling = 0; this.clean = 0; this.beat = 1 / 60; this.race();
  }
  get now() { return this.steps[this.at]; }
  // beat: seconds between screen refreshes, measured with nothing being drawn. A phone in battery saver refreshes 30 times
  // a second, and that must not be mistaken for a slow chip (or the other way round).
  race(beat) { if (beat) this.beat = beat; if (this.clean >= 20 && this.at > this.ceiling) { this.at--; this.rising = true; } this.clean = 0; this.settle(45); }
  settle(frames) { this.skip = frames; this.n = this.late = this.slow = 0; } // loading stutter is not slowness
  // feed every frame time in seconds; returns true when the picture should change
  frame(dt) {
    if (this.skip > 0) { this.skip--; return false; } this.n++; if (dt > Math.max(this.beat * 1.45, 1 / 50)) this.late++; if (this.n < 45) return false;
    const bad = this.late / this.n > 0.2; this.n = this.late = 0; if (!bad) { this.slow = 0; if (++this.clean >= 20) this.rising = false; return false; } // a fifth of frames late is visible stutter
    this.clean = 0; if (++this.slow < 2 || this.at === this.steps.length - 1) return false; if (this.rising) { this.ceiling = this.at + 1; this.rising = false; } this.at++; this.settle(20); return true;
  }
}
