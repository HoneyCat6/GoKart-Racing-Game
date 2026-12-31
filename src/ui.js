// Menus, race display, results. Plain DOM.
import { CLASSES, CIRCUITS, PAINTS, LEVELS } from './data.js';
import { buildTrack, clamp } from './track.js';
export const $ = (id) => document.getElementById(id);
export const time = (t, d = 3) => { if (t == null || !isFinite(t) || t <= 0) return '-:--.' + '-'.repeat(d); const f = 10 ** d, r = Math.floor(t * f + 1e-6), m = Math.floor(r / f / 60); return `${m}:${((r - m * 60 * f) / f).toFixed(d).padStart(3 + d, '0')}`; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const EVENTS = [['weekend', 'Race weekend', 'Qualifying, a heat and the final. Each result sets the next grid.'], ['race', 'Single race', 'Straight to the grid against the field.'], ['trial', 'Time trial', 'An empty track and the ghost of your best lap.']];

const outlines = {}; export const trackOf = (id) => outlines[id] || (outlines[id] = buildTrack(CIRCUITS.find((c) => c.id === id)));
function outline(T, w, h, pad) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < T.n; i++) { a = Math.min(a, T.x[i]); b = Math.max(b, T.x[i]); c = Math.min(c, T.z[i]); d = Math.max(d, T.z[i]); } const k = Math.min((w - pad * 2) / (b - a), (h - pad * 2) / (d - c)), ox = (w - (b - a) * k) / 2 - a * k, oy = (h - (d - c) * k) / 2 - c * k; return { k, ox, oy, p: (x, z) => [x * k + ox, z * k + oy] }; }

function radios(box, items, value, pick) {
  box.innerHTML = items.map(([id, html, style]) => `<button type="button" role="radio" id="${box.id}-${id.replace('#', '')}" data-v="${id}" ${style || ''}>${html}</button>`).join(''); const B = [...box.children], set = (v) => B.forEach((b) => { const on = b.dataset.v === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  B.forEach((b, i) => { b.onclick = () => { set(b.dataset.v); pick(b.dataset.v); }; b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const n = B[(i + d + B.length) % B.length]; n.focus(); n.click(); } }; }); set(value);
}

export function buildMenu(S, changed, best) {
  const info = () => {
    const c = CLASSES.find((q) => q.id === S.cls), t = CIRCUITS.find((q) => q.id === S.circuit), b = best(); $('weather').options[1].text = t.ground === 'snow' ? 'Snowfall' : 'Wet'; $('kart-info').textContent = c.blurb; $('kart-spec').innerHTML = Object.entries(c.specs).filter(([k]) => k !== 'Top speed').map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    $('track-info').textContent = `${t.blurb} ${b ? `Your best ${S.weather === 'wet' ? 'wet ' : ''}lap in this kart: ${time(b)}.` : ''}`; $('event-info').textContent = EVENTS.find((e) => e[0] === S.event)[2]; for (const id of ['rivals', 'slot', 'laps', 'level']) $(id).parentElement.hidden = S.event === 'trial' || (id === 'slot' && S.event === 'weekend');
  };
  radios($('karts'), CLASSES.map((c) => [c.id, `${c.name}<small>${c.specs['Top speed']}</small>`]), S.cls, (v) => { S.cls = v; info(); changed('cls'); });
  radios($('tracks'), CIRCUITS.map((c) => { const T = buildTrack(c, { plain: true }), o = outline(T, 120, 70, 6); let d = ''; for (let i = 0; i < T.n; i += 6) d += (i ? 'L' : 'M') + o.p(T.x[i], T.z[i]).map((v) => v.toFixed(1)).join(' '); return [c.id, `<svg viewBox="0 0 120 70" aria-hidden="true"><path d="${d}Z"/></svg>${c.name}<small>${c.length.toLocaleString('en')} m</small>`]; }), S.circuit, (v) => { S.circuit = v; info(); changed('circuit'); });
  radios($('events'), EVENTS.map((e) => [e[0], e[1]]), S.event, (v) => { S.event = v; info(); changed('event'); });
  radios($('paints'), PAINTS.map((c, i) => [c, '', `style="--c:${c}" aria-label="${['Yellow', 'Red', 'Blue', 'Green', 'Orange', 'White', 'Graphite', 'Pink'][i]}"`]), S.paint, (v) => { S.paint = v; changed('paint'); });
  $('level').innerHTML = LEVELS.map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
  for (const id of ['laps', 'rivals', 'level', 'slot', 'weather', 'quality', 'volume', 'help', 'colours']) { $(id).value = S[id]; $(id).addEventListener(id === 'volume' ? 'input' : 'change', () => { S[id] = $(id).value; info(); changed(id); }); }
  for (const id of ['aids', 'line', 'gears', 'autogas', 'fps']) { $(id).checked = S[id]; $(id).addEventListener('change', () => { S[id] = $(id).checked; changed(id); }); } info(); return info;
}

let msgT = 0;
// One short line at a time, up in the sky. `mark` puts a small flag in front.
export function say(text, { sub = '', bad = false, hold = 2, mark = '' } = {}) { const m = $('msg'); m.textContent = ''; if (mark) { const i = document.createElement('i'); i.className = mark; m.append(i); } m.append(text); if (sub) { const s = document.createElement('small'); s.textContent = sub; m.append(s); } m.className = 'on' + (bad ? ' bad' : ''); clearTimeout(msgT); msgT = setTimeout(() => (m.className = m.className.replace('on', '')), hold * 1000); }

export class Hud {
  constructor() { this.leds = Array.from({ length: 12 }, (_, i) => { const e = document.createElement('i'); e.style.setProperty('--c', i < 5 ? '#35d35f' : i < 9 ? '#ffc61a' : '#ff3b2a'); $('leds').append(e); return e; }); this.cache = {}; }
  put(el, key, v) { if (el[key] !== v) { el[key] = v; if (key === 'said') el.textContent = v; else if (key === 'paint') el.style.setProperty('--c', v); else el.className = v; } }
  text(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }
  reset(race, T) {
    this.cache = {}; this.lit = this.word = this.late = this.ticked = undefined; for (const q of $('place').children) q.said = undefined; this.race = race; this.T = T; const solo = race.mode !== 'race'; $('place').hidden = solo; $('tower').hidden = solo; $('lapbox').style.left = solo ? 'calc(20px + var(--sal))' : ''; $('charge').hidden = !race.cls.boost; $('gear').parentElement.hidden = race.cls.gears.length < 2; $('t-boost').hidden = !race.cls.boost; $('flag').hidden = true; $('bulbs').hidden = true; $('pen').textContent = ''; $('msg').className = '';
    const c = $('map'), o = (this.o = outline(T, 300, 300, 24)), b = (this.base = document.createElement('canvas')); b.width = b.height = 600; const g = b.getContext('2d'); g.scale(2, 2); g.lineJoin = 'round'; for (const [w, s] of [[17, 'rgba(21,23,26,.75)'], [10, '#fbfbf8']]) { g.beginPath(); for (let i = 0; i <= T.n; i += 4) g[i ? 'lineTo' : 'moveTo'](...o.p(T.x[i % T.n], T.z[i % T.n])); g.closePath(); g.lineWidth = w; g.strokeStyle = s; g.stroke(); } const [x, y] = o.p(T.x[0], T.z[0]); g.save(); g.translate(x, y); g.rotate(Math.atan2(T.tz[0], T.tx[0])); g.fillStyle = '#c81e2a'; g.fillRect(-3, -11, 6, 22); g.restore();
    this.rows = race.cars.map(() => { const li = document.createElement('li'); li.innerHTML = '<span></span><i></i><span></span><em></em>'; return li; }); $('tower').replaceChildren(...this.rows); this.slow = 0;
  }
  fast(e, race, best, delta) { // speed and revs every frame, the clock about twenty times a second
    const k = e.k, c = k.cls; this.text('spd', String(Math.round(Math.abs(k.u) * 3.6))); this.text('gear', c.gears.length > 1 ? String(k.gear + 1) : '1'); const tick = Math.floor(race.t * 20), show = tick !== this.ticked; this.ticked = tick; if (show) this.text('now', time(e.started ? race.clock - e.lapStart : 0.0001, 2).replace('-:--.--', '0:00.00'));
    const n = clamp((k.rpm / c.maxRpm - 0.35) / 0.62, 0, 1) * 12; const lit = Math.ceil(n); if (lit !== this.lit) { this.lit = lit; this.leds.forEach((l, i) => l.classList.toggle('on', i < n)); } if (c.boost) { $('charge').firstElementChild.style.transform = `scaleX(${k.charge})`; $('charge').classList.toggle('on', k.boosting); }
    if (e.last !== this.lastLap) { this.lastLap = e.last; this.text('last', time(e.last, 2)); } if (!show) return; const word = delta == null ? 'Best ' : 'Gap '; if (word !== this.word) $('delta-box').firstChild.data = this.word = word; this.text('delta', delta == null ? time(best, 2) : `${delta < 0 ? '-' : ''}${Math.abs(delta).toFixed(2)}`); const late = delta > 0.02; if (late !== this.late) { this.late = late; $('delta').style.color = late ? '#8e1a20' : ''; }
  }
  tick(e, race, ghost) { // ten times a second
    const T = this.T, g = $('map').getContext('2d'); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 300, 300); g.drawImage(this.base, 0, 0, 300, 300); const dot = (x, z, r, c) => { g.beginPath(); g.arc(...this.o.p(x, z), r, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#15171a'; g.stroke(); };
    for (const q of race.cars) if (q !== e) dot(q.k.x, q.k.z, 8, q.driver.color); if (ghost) dot(ghost.x, ghost.z, 8, 'rgba(255,255,255,.75)'); dot(e.k.x, e.k.z, 11, '#ffd400');
    this.text('lapno', race.mode === 'trial' ? `Lap ${Math.max(1, e.lap)}` : race.mode === 'quali' ? `Timed lap ${clamp(e.lap, 1, race.laps)} of ${race.laps}` : `Lap ${clamp(e.lap, 1, race.laps)} of ${race.laps}`); const pen = e.pen + (race.mode === 'race' && !e.k.fairing && !e.done ? 5 : 0); this.text('pen', pen ? `+${pen} s penalty` : !e.valid && race.mode !== 'race' && e.started ? 'Lap deleted' : e.strikes ? `Track limits ${e.strikes} of 3` : '');
    if (race.mode === 'race') {
      this.put($('place').firstElementChild, 'said', e.pos); this.put($('place').lastElementChild, 'said', `of ${race.cars.length}`); const O = race.order, i0 = innerWidth < 640 || document.body.classList.contains('touch') ? clamp(e.pos - 4, 0, Math.max(0, O.length - 6)) : 0;
      this.rows.forEach((li, i) => { const q = O[i + i0]; li.hidden = !q; if (!q) return; const [a, b, c, d] = li.children; this.put(a, 'said', i + i0 + 1); this.put(b, 'paint', q === e ? '#15171a' : q.driver.color); this.put(c, 'said', q.driver.code); this.put(li, 'cls', q === e ? 'me' : ''); let t = ''; if (race.phase === 'go') { if (q === O[0]) t = 'Leader'; else if (q.done && O[0].done) t = `+${(q.finish - O[0].finish).toFixed(1)}`; else { const gap = O[0].prog - q.prog, laps = Math.floor(gap / T.n); t = laps >= 1 && !O[0].done ? `+${laps} lap` : `+${((gap % T.n) / Math.max(8, q.k.u)).toFixed(1)}`; if (O[0].done && !q.done) t = ''; } } if (q.pen) t = `${t} P${q.pen}`; this.put(d, 'said', t); this.put(d, 'cls', q.pen ? 'p' : ''); });
    }
  }
  flag(kind) { if (this.cache.flag === kind) return; this.cache.flag = kind; const f = $('flag'), L = { yellow: ['#ffd400', 'Kart stopped ahead'], blue: ['#1c5fd0', 'Let the leader by'], checkered: ['', 'Chequered flag'] }[kind]; f.hidden = !L; if (!L) return; f.firstElementChild.className = kind === 'checkered' ? 'ch' : ''; f.firstElementChild.style.background = L[0]; f.lastElementChild.textContent = L[1]; }
  bulbs(n, go) { const b = $('bulbs'); b.hidden = n === 0 && !go; b.classList.toggle('go', !!go); [...b.children].forEach((e, i) => e.classList.toggle('on', i < n)); }
}

export function sheet(title, note, body = '', actions = []) { $('sheet-title').textContent = title; $('sheet-note').textContent = note || ''; $('sheet-note').hidden = !note; $('sheet-body').innerHTML = body || ''; $('sheet-body').hidden = !body; $('sheet-actions').replaceChildren(...actions.map(([t, fn, main]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (main) b.className = 'main'; b.onclick = fn; return b; })); $('sheet').hidden = false; $('sheet-actions').firstElementChild?.focus({ preventScroll: true }); }
export const closeSheet = () => ($('sheet').hidden = true);
export const raceTable = (rows) => { const quick = Math.min(...rows.map((r) => r.best || 1e9)); return `<table><thead><tr><th>Pos</th><th>Driver</th><th>Time</th><th>Best lap</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.id === 0 ? 'me' : ''}"><td>${r.pos}</td><td>${esc(r.driver.name)}${r.pens.map((p) => `<small>+${p.sec} s ${esc(p.why)}</small>`).join('')}</td><td>${r.pos === 1 ? time(r.time) : r.down ? `${r.down} lap${r.down > 1 ? 's' : ''} down` : `+${r.gap.toFixed(3)}`}</td><td>${r.best === quick ? `<b>${time(r.best)}</b>` : time(r.best)}</td></tr>`).join('')}</tbody></table>`; };
export const qualiTable = (rows) => `<table><thead><tr><th>Pos</th><th>Driver</th><th>Best lap</th><th>Gap</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.id === 0 ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.best < 900 ? time(r.best) : 'No time'}</td><td>${i && r.best < 900 ? '+' + (r.best - rows[0].best).toFixed(3) : ''}</td></tr>`).join('')}</tbody></table>`;
