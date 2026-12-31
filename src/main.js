// Ties it together: menu, sessions, camera, frame loop.
import * as THREE from '../vendor/three.module.js';
import { CLASSES, CIRCUITS, DRIVERS, LEVELS } from './data.js';
import { mod, clamp, lerp, smooth, sample, pointAt, wrapAngle } from './track.js';
import { STEP, speedProfile, makeKart, placeKart } from './physics.js';
import { Race, qualify } from './race.js';
import { World } from './world.js';
import { initKartMaterials, KartModel, Wheels, LOD } from './kart.js';
import { Effects } from './effects.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { Sharpness } from './sharpness.js';
import { Hands, HELP } from './hands.js';
import { installGrade, setGrade, gradeSize } from './grade.js';
import { $, buildMenu, trackOf, Hud, say, sheet, closeSheet, raceTable, qualiTable, time } from './ui.js';

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('fulllock.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('fulllock.' + k, JSON.stringify(v)); } catch {} } };
const coarse = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)');
const DEFAULTS = { cls: 'ok', circuit: 'lago', event: 'race', laps: '5', rivals: '11', level: 'rookie', slot: 'mid', weather: 'dry', paint: '#ffd400', aids: true, line: true, gears: true, autogas: true, help: coarse ? 'medium' : 'off', fps: false, volume: '70', quality: coarse ? 'low' : 'high', colours: 'cinematic', cam: 0 };
const saved = store.get('settings', {}), S = { ...DEFAULTS }; for (const k in DEFAULTS) if (typeof saved[k] === typeof DEFAULTS[k]) S[k] = saved[k]; // ignore anything unexpected
if (!CLASSES.some((c) => c.id === S.cls)) S.cls = 'ok'; if (!(S.help in HELP)) S.help = 'medium'; if (!CIRCUITS.some((c) => c.id === S.circuit)) S.circuit = 'lago';

// --- renderer ---------------------------------------------------------------------------------
// an opaque canvas saves the phone from blending every pixel with the page behind it
const context = $('view').getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance' });
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), ...(context ? { context } : {}) });
renderer.shadowMap.enabled = true; installGrade(renderer);
const colours = () => setGrade(S.colours === 'cinematic' ? (S.weather === 'wet' && S.circuit !== 'nord' ? 'wet' : S.circuit) : 'none');
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.08, 2600), hud = new Hud(), sound = new Sound(); let sharp, sharpKey = '';
// Full resolution is the screen's own pixels. Only the Light setting may draw fewer than one per CSS pixel; Sharpest draws extra and smooths them down.
function setSharpness() {
  const own = devicePixelRatio || 1, key = `${own}|${S.quality}`; if (key === sharpKey) return; sharpKey = key;
  sharp = S.quality === 'max' ? new Sharpness(Math.min(3, Math.max(own, Math.min(2, own * 1.5))), 1, true) : S.quality === 'low' ? new Sharpness(Math.min(own, 2), Math.min(own, 1.4)) : new Sharpness(Math.min(own, 2.5), Math.max(Math.min(own, 1), Math.min(own, 2.5) * 0.72));
}
const lite = () => S.quality === 'low'; // the phone version: see surface() and bakeShade() in world.js, simplify() in kart.js
// Opened from the Home Screen, iPads and iPhones can report the window shorter than it is, by the height of the status bar,
// which leaves a black strip along the bottom. If the missing part is exactly that, draw into it.
let vw = innerWidth, vh = innerHeight;
function measure() {
  const probe = document.createElement('i'); probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)'; document.body.append(probe); const bar = parseFloat(getComputedStyle(probe).paddingTop) || 0; probe.remove();
  const tall = matchMedia('(orientation: portrait)').matches ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height), strip = navigator.standalone === true && bar > 0 && Math.abs(innerHeight + bar - tall) < 2 ? bar : 0;
  vw = innerWidth; vh = innerHeight + strip; document.documentElement.style.setProperty('--strip', strip + 'px');
}
function resize() { measure(); setSharpness(); renderer.setPixelRatio(sharp.now.ratio); world?.setRich(sharp.now.rich); LOD.near = sharp.now.rich ? 26 : 16; LOD.shadows = sharp.now.rich; renderer.setSize(vw, vh, false); cam.aspect = vw / vh; place(); }
const CHASE = [[3.35, 1.45, 3.6, 0.62], [5.8, 2.35, 3.4, 0.45]]; // chase and far cameras: distance behind, height, looking ahead, looking at height
const baseFov = () => { const w = vw / vh; return w < 1 ? lerp(88, 66, clamp((w - 0.45) / 0.55, 0, 1)) : 62; };
const EYES = { 2: [0, 0.89, -0.27, 0.16], 3: [0, 0.4, 0.95, 0.03] }; // driver's eyes and front bumper: left, up, forward, looking down
const eyeFov = () => { const across = Math.tan((49 * Math.PI) / 180); return clamp((Math.atan(across / (vw / vh)) * 360) / Math.PI, 46, 76); }; // about 98 degrees side to side, whatever the screen's shape
function lift() { // how many pixels to raise the picture so the lap timer never covers the kart, on any screen
  const p = $('dash').getBoundingClientRect(), c = CHASE[S.cam]; if (!c || !p.height || p.top < vh * 0.4) return 0;
  const [d, h, la, lh] = c, down = Math.atan((h - 0.02) / (d - 1)) - Math.atan((h - lh) / (d + la)), foot = vh * (0.5 + Math.tan(down) / Math.tan((baseFov() * Math.PI) / 360) / 2); // where the rear bumper sits when standing still
  return clamp(Math.round(foot - p.top + 6), 0, vh * 0.2);
}
function place() { // keep the showroom kart clear of the menu panel
  if (mode === 'menu') { const wide = vw > 820, w = vw, h = vh, p = $('menu').getBoundingClientRect(); if (wide || p.height > h * 0.9) cam.setViewOffset(w, h, p.width / 2, 0, w, h); else cam.setViewOffset(w, h, 0, p.height / 2 - h * 0.05, w, h); } else if (lift()) cam.setViewOffset(vw, vh, 0, lift(), vw, vh); else cam.clearViewOffset();
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);

// --- state ------------------------------------------------------------------------------------
let mode = 'menu', world = null, worldKey = '', T, cls, race = null, models = [], wheels = null, fx = null, ghost = null, weekend = null, prof, acc = 0, clock = 0, last = 0, tick = 0, ctl = { steer: 0, throttle: 0, brake: 0 }, refresh, endAt = 0, seed = 1;
const bestKey = () => `best.${S.circuit}.${S.cls}.${S.weather}`, bestTime = () => store.get(bestKey(), null)?.time || 0;
let rec = null, ref = null, tele = null; // lap recording, reference lap

const input = new Input((what) => {
  if (what === 'blur' || what === 'pause') { if (mode === 'race') pause(); else if (mode === 'paused' && what === 'pause') resume(); return; }
  if (what === 'full') return void toggleFull();
  if (what === 'mute') { S.volume = S.volume === '0' ? '70' : '0'; sound.setVolume(S.volume / 100); $('volume').value = S.volume; return; }
  if (mode !== 'race' || !race) return; const k = race.me.k;
  if (what === 'camera') { S.cam = (S.cam + 1) % 4; save(); place(); say(['Chase camera', 'Far camera', 'Driver\'s eyes', 'Front bumper'][S.cam], { hold: 0.9 }); }
  if (what === 'reset' && race.phase === 'go' && !race.me.done) { race.rescue(race.me); hands.reset(); say('Back on track', { hold: 1 }); }
  if (what === 'line') { S.line = !S.line; $('line').checked = S.line; fx.guide(S.line); save(); }
  if (!k.auto && k.shift <= 0) { if (what === 'up' && k.gear < k.cls.gears.length - 1) { k.gear++; k.shift = 0.07; } if (what === 'down' && k.gear > 0 && k.u * 3.6 < k.cls.gears[k.gear - 1] * 1.05) { k.gear--; k.shift = 0.05; } }
});
input.bindTouch($('pad'), $('knob'), { gas: $('t-gas'), brake: $('t-brake'), boost: $('t-boost') });
const touchUi = (on) => { document.body.classList.toggle('touch', on); $('t-gas').hidden = S.autogas; }; if (coarse) { touchUi(true); input.touch.used = true; }
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !document.body.classList.contains('touch')) { touchUi(true); input.touch.used = true; } });
addEventListener('keydown', () => { if (mode === 'race' && document.body.classList.contains('touch') && !coarse) touchUi(false); });
const save = () => store.set('settings', S);

// --- building a session -------------------------------------------------------------------------
function loadWorld() {
  T = trackOf(S.circuit); cls = CLASSES.find((c) => c.id === S.cls); const key = `${S.circuit}|${S.weather}|${S.quality}`;
  if (key !== worldKey) { clearKarts(); fx?.dispose(); fx = null; world?.dispose(); world = new World(scene, renderer, T, { wet: S.weather === 'wet', quality: S.quality, standing: cls.start === 'standing' }); worldKey = key; world.setRich(sharp.now.rich); fx = new Effects(scene, T, { wet: S.weather === 'wet', smoke: world.th.smoke, dust: world.th.dust, snow: T.def.ground === 'snow', max: lite() ? 130 : 420, lite: lite() }); }
  colours(); world.setStart(cls.start === 'standing'); world.setLights(0); prof = speedProfile(T, cls, S.weather === 'wet' ? 0.68 : 1);
}
function clearKarts() { models.forEach((m) => m.dispose()); models = []; wheels?.dispose(); wheels = null; dropGhost(); }
function setKarts(r) { clearKarts(); wheels = new Wheels(r.cars.length, scene, lite() && mode === 'race'); models = r.cars.map((e, i) => { const m = new KartModel(cls, e.driver, i, wheels, e.id === 0 ? S.paint : null, { lite: lite(), detail: e.id ? undefined : lite() && mode === 'race' ? 0.6 : 1 }); scene.add(m.root); return m; }); }

function dropGhost() { if (ghost) { ghost.m.dispose(); ghost.w.dispose(); ghost = null; } }
let ghostMat; function makeGhost(lap) {
  dropGhost(); if (!lap?.path) return; const w = new Wheels(1, scene), m = new KartModel(cls, DRIVERS[0], 0, w, '#f4f4f0'); ghostMat ||= new THREE.MeshBasicMaterial({ color: '#dff2ff', transparent: true, opacity: 0.26, depthWrite: false });
  m.root.traverse((o) => { if (o.isMesh) { o.material = ghostMat; o.castShadow = o.receiveShadow = false; } }); for (const q of [w.front, w.rear]) { q.material = ghostMat; q.castShadow = false; } scene.add(m.root); ghost = { m, w, k: makeKart(cls, 0), path: lap.path, time: lap.time, x: 0, z: 0 };
}
const REC = 0.08; function moveGhost(t, dt) { const p = ghost.path, n = p.length / 5, f = clamp(t / REC, 0, n - 1.001), i = Math.floor(f), u = f - i, a = i * 5, b = a + 5, k = ghost.k; k.x = ghost.x = lerp(p[a], p[b], u); k.y = lerp(p[a + 1], p[b + 1], u); k.z = ghost.z = lerp(p[a + 2], p[b + 2], u); k.h = p[a + 3] + wrapAngle(p[b + 3] - p[a + 3]) * u; k.steer = lerp(p[a + 4], p[b + 4], u); k.u = 12; ghost.m.root.visible = t > 0 && t < ghost.time + 0.4; ghost.w.front.visible = ghost.w.rear.visible = ghost.m.root.visible; ghost.m.update(k, 0, dt, clock, true); ghost.w.flush(); }

function showroom() { // the player's kart parked on the grid behind the menu
  mode = 'menu'; race = null; weekend = null; input.active = false; document.body.classList.remove('racing'); $('hud').hidden = true; $('menu').hidden = false; closeSheet(); loadWorld(); sound.duck(true);
  const r = new Race({ track: T, cls: { ...cls, start: 'standing' }, mode: 'race', grid: [2, 0, 1, 5, 4, 3] }); setKarts(r); r.cars.forEach((e, i) => { if (e.id === 0) { e.k.steer = 0.3; } for (let j = 0; j < 30; j++) models[i].update(e.k, 0, 0.05, 0); }); models.r = r; wheels.flush(); fx.guide(false); refresh?.(); place();
}

function startSession(opt) {
  loadWorld(); closeSheet(); $('menu').hidden = true; $('hud').hidden = false; document.body.classList.add('racing'); document.activeElement?.blur?.(); $('view').focus({ preventScroll: true });
  const pace = LEVELS.find((l) => l.id === S.level)?.pace ?? 0.9; race = new Race({ track: T, cls, pace, wet: S.weather === 'wet', aids: S.aids, autoGears: S.gears, seed, laps: +S.laps, ...opt }); race.opt = opt; hands.reset(); mode = 'race'; setKarts(race); hud.reset(race, T); hud.flag(null); hud.bulbs(0);
  sound.start(); sound.setVolume(S.volume / 100); sound.duck(false); sound.voices = coarse || lite() ? 4 : 11; sound.setup(cls.sound, race.cars.length - 1); fx.guide(S.line); input.autoGas = S.autogas; touchUi(document.body.classList.contains('touch')); input.active = true; mode = 'race'; acc = 0; endAt = 0; warm = true; tele = null; rec = null; camState.init = false; place();
  ref = race.mode === 'race' ? null : store.get(bestKey(), null); if (ref && (!Array.isArray(ref.marks) || !Array.isArray(ref.path))) ref = null; if (race.mode === 'trial' && ref) makeGhost(ref);
  const petrol = cls.torque !== 'electric';
  if (race.mode === 'trial') say('Time trial', { sub: ref ? `Beat ${time(ref.time)}` : 'Set a lap to create your ghost', hold: 3 }); else if (race.mode === 'quali') say('Qualifying', { sub: `${race.laps} timed laps. The clock starts at the line`, hold: 3 });
  else say(opt.label || 'Race', { sub: race.rolling ? 'Hold your lane until the lights go out' : petrol && !(S.autogas && document.body.classList.contains('touch')) ? 'Press the throttle just before the lights go out' : 'Go when the lights go out', hold: 3.6 });
}
function gridFor(n) { const ai = DRIVERS.map((_, i) => i).slice(1, n + 1).sort((a, b) => Math.sin(a * 12.9 + seed) - Math.sin(b * 12.9 + seed)), at = S.slot === 'front' ? 1 : S.slot === 'back' ? n : Math.floor(n / 2); ai.splice(at, 0, 0); return ai; }

// --- full screen ---------------------------------------------------------------------------------
// Real full screen where the browser has it. iPhones only allow it for video, so there the button explains the
// Home Screen route and can hide Safari's bars. Opened from the Home Screen, the game is already full screen.
const canFull = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled), isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const iphone = /iPhone|iPod/.test(navigator.userAgent), framed = window.self !== window.top, installed = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches, offerFull = !installed && (canFull || iphone || framed);
async function full(on) { try { const r = document.documentElement; if (on) await (r.requestFullscreen ? r.requestFullscreen({ navigationUI: 'hide' }) : r.webkitRequestFullscreen()); else await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()); return true; } catch { return false; } }
function askHow() { if (mode === 'race') pause(); $('fh-phone').hidden = framed; $('fh-frame').hidden = !framed; $('fullhelp').showModal(); $('fullhelp').scrollTop = 0; }
async function toggleFull() { if (!offerFull) return; if (!canFull || !(await full(!isFull()))) askHow(); }
if (offerFull) { for (const id of ['btn-full', 'menu-full']) { $(id).hidden = false; $(id).onclick = toggleFull; } document.body.classList.add('can-full'); }
for (const n of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(n, () => { $('menu-full').lastElementChild.textContent = isFull() ? 'Exit full screen' : 'Full screen'; $('btn-full').setAttribute('aria-label', isFull() ? 'Exit full screen' : 'Full screen'); });
// Safari only tucks its bars away when the page is scrolled by hand. So make the page taller than the screen (everything
// in it is fixed in place, nothing visibly moves), ask for one swipe, and carry on once the window has grown.
function hideBars() {
  $('fullhelp').close(); const start = innerHeight, y0 = scrollY; let timer = 0; document.documentElement.classList.add('tall'); $('swipe').hidden = false;
  const stop = (keep) => { clearTimeout(timer); $('swipe').hidden = true; removeEventListener('resize', grown); removeEventListener('scroll', moved); if (!keep) document.documentElement.classList.remove('tall'); };
  const grown = () => { if (innerHeight > start + 12) { clearTimeout(timer); timer = setTimeout(() => stop(true), 250); } }, moved = () => { if (Math.abs(scrollY - y0) > 60 && !timer) timer = setTimeout(() => stop(true), 1200); };
  addEventListener('resize', grown); addEventListener('scroll', moved, { passive: true }); $('swipe-no').onclick = () => stop(false);
}
$('fh-swipe').onclick = hideBars;

function go() {
  if (canFull && offerFull && coarse && !isFull()) full(true);
  seed = Math.floor(Math.random() * 1e6); save(); const n = +S.rivals;
  if (S.event === 'trial') startSession({ mode: 'trial', laps: 999, grid: [0] });
  else if (S.event === 'race') startSession({ mode: 'race', grid: gridFor(n), label: `${S.laps}-lap race` });
  else { weekend = { stage: 'quali', n }; startSession({ mode: 'quali', laps: 3, grid: [0] }); }
}

// --- results --------------------------------------------------------------------------------------
function finish() {
  mode = 'results'; input.active = false; sound.duck(true); const me = race.me;
  if (race.mode === 'quali') {
    sheet('Qualifying', 'Timing the rivals'); const w = weekend;
    setTimeout(() => {
      if (weekend !== w || !w) return; const pace = LEVELS.find((l) => l.id === S.level)?.pace ?? 0.9, ids = DRIVERS.map((_, i) => i).slice(1, w.n + 1); const rows = [...qualify({ track: T, cls, pace, wet: S.weather === 'wet', seed }, ids), { id: 0, best: me.best || 999 }].map((r) => ({ ...r, name: DRIVERS[r.id].name })).sort((a, b) => a.best - b.best || b.id - a.id);
      w.grid = rows.map((r) => r.id); const p = w.grid.indexOf(0) + 1, L = Math.max(3, Math.round(+S.laps / 2)); sheet(p === 1 ? 'Pole position' : `You start ${ord(p)}`, 'This is the grid for the heat.', qualiTable(rows), [['Start the heat', () => { w.stage = 'heat'; startSession({ mode: 'race', grid: w.grid, laps: L, label: `Heat, ${L} laps` }); }, 1], ['Leave', showroom]]);
    }, 60); return;
  }
  if (race.mode === 'trial') return showroom();
  race.settle(); const rows = race.results(), mine = rows.find((r) => r.id === 0), p = mine.pos, title = p === 1 ? (weekend?.stage === 'final' ? 'You won the final' : 'You won') : `You finished ${ord(p)}`, gained = mine.slot + 1 - p, note = [gained > 0 ? `${gained} place${gained > 1 ? 's' : ''} gained from ${ord(mine.slot + 1)} on the grid.` : gained < 0 ? `${-gained} place${gained < -1 ? 's' : ''} lost from ${ord(mine.slot + 1)} on the grid.` : `Same place you started.`, mine.pen ? `${mine.pen} seconds of penalties included.` : ''].join(' '), again = ['Race again', () => startSession(race.opt)], leave = ['Back to menu', showroom];
  if (weekend?.stage === 'heat') { const w = weekend; w.grid = rows.map((r) => r.id); sheet(title, `${note} The result sets the grid for the final.`, raceTable(rows), [['Start the final', () => { w.stage = 'final'; startSession({ mode: 'race', grid: w.grid, label: `Final, ${S.laps} laps` }); }, 1], leave]); }
  else sheet(title, note, raceTable(rows), weekend ? [['Back to menu', showroom, 1]] : [[...again, 1], leave]);
}
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
function pause() { if (mode !== 'race') return; mode = 'paused'; input.active = false; sound.duck(true); const acts = [['Resume', resume, 1], ['Restart', () => startSession(race.opt)]]; if (race.mode === 'quali') acts.push(['End session', finish]); acts.push(['Change camera', () => { S.cam = (S.cam + 1) % 4; save(); place(); $('sheet-note').hidden = false; $('sheet-note').textContent = `Camera: ${['chase', 'far', 'driver\'s eyes', 'front bumper'][S.cam]}`; }], [`Steering help: ${S.help}`, function () { const o = Object.keys(HELP); S.help = o[(o.indexOf(S.help) + 1) % o.length]; $('help').value = S.help; save(); this.textContent = `Steering help: ${S.help}`; }], ['Controls', () => $('keys').showModal()], ['Leave', showroom]); sheet('Paused', '', '', acts); }
function resume() { closeSheet(); mode = 'race'; sharp.settle(30); input.active = true; input.down.clear(); sound.duck(false); $('view').focus({ preventScroll: true }); }

// --- what race control tells us ---------------------------------------------------------------------
function news() {
  for (const v of race.events.splice(0)) {
    if (v.type === 'light') { world.setLights(v.on); hud.bulbs(v.on); if (v.on) sound.tone(440, 0.16, 0.1); }
    else if (v.type === 'go') { world.setLights(0); hud.bulbs(0, true); setTimeout(() => hud.bulbs(0), 900); sound.tone(880, 0.4, 0.14); say('Go', { hold: 0.9 }); }
    else if (v.type === 'finish' && !v.me) continue;
    if (!v.me) continue; const e = v.e;
    if (v.type === 'launch') setTimeout(() => say(v.good ? 'Clean launch' : 'Too many revs: wheelspin', { hold: 1.1 }), 500);
    if (v.type === 'line') { startLap(); }
    if (v.type === 'sector') { const r = ref?.marks, i = Math.round(((v.i + 1) / 3) * T.n / 10); if (r && r[i]) { const d = v.at - r[i]; say(`Sector ${v.i + 1}`, { sub: `${d < 0 ? '-' : '+'}${Math.abs(d).toFixed(2)}`, hold: 1.2 }); } }
    if (v.type === 'lap') { endLap(v); if (!e.done && race.mode === 'race' && race.laps - e.lap === 0) say('Last lap', { sub: time(v.time), hold: 2 }); else if (!e.done && race.mode === 'race') say(time(v.time), { sub: v.pb && !v.first ? 'Your fastest lap of the race' : '', hold: 1.6 }); }
    if (v.type === 'limits') { say('Track limits', { sub: `strike ${v.n} of 3`, mark: 'bw' }); sound.tone(300, 0.2, 0.1); }
    if (v.type === 'invalid') { say('Track limits: lap deleted', { bad: true, hold: 1.8 }); sound.tone(300, 0.2, 0.1); }
    if (v.type === 'penalty' && !e.done) { say(`+${v.sec} s penalty`, { sub: v.why.toLowerCase(), bad: true, hold: 2.4 }); sound.tone(220, 0.35, 0.12); }
    if (v.type === 'fairing') { say('Front fairing knocked loose', { sub: race.mode === 'race' ? '+5 s' : 'lap deleted', bad: true, hold: 2.4 }); fx.sparks(e.k.x + Math.sin(e.k.h), e.k.y, e.k.z + Math.cos(e.k.h), 18); }
    if (v.type === 'pos' && v.to < v.from) sound.tone(660, 0.09, 0.05, 'sine', 990);
    if (v.type === 'finish') { fx.guide(false); say(race.mode === 'race' ? (e.pos === 1 ? 'You win' : `${ord(e.pos)} at the flag`) : 'Session over', { sub: e.pen ? `${e.pen} seconds to be added` : '', hold: 5 }); endAt = clock + (race.mode === 'race' ? 5 : 2.2); sound.tone(523, 0.5, 0.12, 'triangle'); setTimeout(() => sound.tone(784, 0.7, 0.12, 'triangle'), 180); }
  }
}
// lap recording: a mark every 10 m for the live gap, a path for the ghost
function startLap() { rec = { marks: [0], path: [], next: 0 }; }
function endLap(v) { const r = rec; if (race.mode === 'race') { if (v.valid && v.time < (bestTime() || 1e9)) store.set(bestKey(), { ...(store.get(bestKey(), {})), time: Math.round(v.time * 1000) / 1000, marks: null, path: null }); return; } if (r && v.valid && (!ref || v.time < ref.time)) { ref = { time: v.time, marks: r.marks, path: r.path }; store.set(bestKey(), ref); say(time(v.time), { sub: 'New best lap', hold: 2.4 }); sound.tone(784, 0.25, 0.1, 'triangle', 1046); if (race.mode === 'trial') makeGhost(ref); } else if (v.valid) say(time(v.time), { sub: ref ? `+${(v.time - ref.time).toFixed(3)}` : '', hold: 2 }); startLap(); }
function record() { const e = race.me, k = e.k; if (!rec || !e.started || race.mode === 'race') return null; const t = race.clock - e.lapStart, i = Math.floor(mod(e.prog, T.n) / 10), r2 = (v) => Math.round(v * 100) / 100; if (rec.marks[i] == null) rec.marks[i] = r2(t); while (t >= rec.next) { rec.path.push(r2(k.x), r2(k.y), r2(k.z), Math.round(k.h * 1000) / 1000, r2(k.steer)); rec.next += REC; } return ref?.marks?.[i] != null && i > 2 ? t - ref.marks[i] : null; }

// --- camera -------------------------------------------------------------------------------------------
const camState = { init: false, h: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), shake: 0, fov: 62 }, _p = new THREE.Vector3(), _q = new THREE.Vector3(), _w = new THREE.Vector3();
function camera(dt) {
  const C = camState, e = race.me, m = models[race.cars.indexOf(e)], k = e.k, P = m.root.position, sp = Math.hypot(k.u, k.v), base = baseFov(); m.head.visible = true;
  if (e.done && race.mode === 'race' && clock > endAt - 3.6) { // trackside cameras on the slowing-down lap
    const s = Math.round((k.s + 22) / 55) * 55, a = pointAt(T, s, (mod(Math.round(s / 55), 2) ? 1 : -1) * (T.hw[0] + 2.4)); C.pos.set(a.x, a.y + 1.6, a.z); C.look.lerp(_p.copy(P).setY(P.y + 0.5), C.tv ? 1 - Math.exp(-dt * 9) : 1); C.tv = true; cam.position.copy(C.pos); cam.lookAt(C.look); C.fov = clamp(560 / Math.max(8, C.pos.distanceTo(P)), 13, 52); cam.fov = C.fov; cam.updateProjectionMatrix(); return;
  } C.tv = false;
  const back = ctl.look ? Math.PI : 0, vel = sp > 4 ? Math.atan2(k.v, k.u) : 0, want = k.h + vel * 0.55; if (!C.init) { C.h = k.h; C.fov = base; } C.h = wrapAngle(C.h + wrapAngle(want - C.h) * (1 - Math.exp(-dt * 8.5)));
  const rough = calm.matches ? 0 : (k.surfL === 'kerb' || k.surfR === 'kerb' ? 0.02 : k.off * 0.03) * Math.min(1, sp / 12); C.shake = Math.max(C.shake * Math.exp(-dt * 7), rough); const jx = (Math.random() - 0.5) * C.shake, jy = (Math.random() - 0.5) * C.shake; C.fov += (base + clamp(sp * 0.42 - 2, 0, 15) + (k.boosting ? 4 : 0) - C.fov) * (1 - Math.exp(-dt * 5));
  if (S.cam < 2) {
    const [d, h, la, lh] = CHASE[S.cam], hh = C.h + back, sx = Math.sin(hh), cz = Math.cos(hh), dist = d + clamp(k.ax * 0.012, -0.25, 0.22), ahead = pointAt(T, k.s + (back ? -4 : 4)), rise = clamp((ahead.y - k.y) * 0.8, -0.8, 0.8);
    cam.position.set(P.x - sx * dist + jx, P.y + h + jy, P.z - cz * dist); const floor = sample(T, T.y, k.s - d * (back ? -1 : 1)) + 0.5; if (cam.position.y < floor) cam.position.y = floor; _p.set(P.x + sx * la, P.y + lh + rise, P.z + cz * la); cam.lookAt(_p);
  } else { // on board. The view is a head, not a bolt: it follows the kart a moment late, turns gently into corners, and ignores the hands
    const [ex, ey, ez, down] = EYES[S.cam], R = m.root.rotation.y, ease = (r) => 1 - Math.exp(-dt * r), hill = Math.atan(sample(T, T.slope, k.s + 3)) * (back ? -1 : 1);
    if (!C.init || C.on !== S.cam) { C.eye = R; C.turn = C.tilt = C.rise = 0; C.hill = hill; } C.on = S.cam;
    C.eye = wrapAngle(C.eye + wrapAngle(R - C.eye) * ease(15)); C.turn += (clamp(k.r * 0.13 + vel * 0.45, -0.22, 0.22) - C.turn) * ease(5); C.hill += (hill - C.hill) * ease(7);
    C.tilt += ((calm.matches || S.cam === 3 ? 0 : clamp(k.ay / 20, -1, 1) * 0.022) - C.tilt) * ease(4);
    const sh = Math.sin(R), ch = Math.cos(R); cam.position.set(P.x + ch * ex + sh * ez + jx * 0.3, P.y + ey + Math.sin(C.hill) * ez + jy * 0.3, P.z - sh * ex + ch * ez); m.head.visible = S.cam !== 2;
    cam.rotation.set(C.hill - down, C.eye + C.turn * (back ? 0 : 1) + back + Math.PI, back ? 0 : C.tilt, 'YXZ');
  }
  C.init = true; cam.fov = S.cam < 2 ? C.fov : eyeFov() + clamp(sp * 0.16 - 1, 0, 4) + (k.boosting ? 2 : 0); cam.updateProjectionMatrix();
}
function orbit(t) { // showroom
  const m = models[1]; if (!m) return; const P = m.root.position, a = (models.r.me.k.h) + 0.62 + Math.sin(t * 0.16) * 0.55, narrow = vw <= 820, asp = vw / vh, d = asp < 0.7 ? 7.2 : asp < 1 ? 5.8 : narrow ? 4.4 : 3.7; cam.position.set(P.x + Math.sin(a) * d, P.y + 1.12 + Math.sin(t * 0.11) * 0.2, P.z + Math.cos(a) * d); cam.lookAt(P.x, P.y + (narrow ? 0.52 : 0.46), P.z); cam.fov = narrow ? 44 : 42; cam.updateProjectionMatrix();
}

// --- frame ---------------------------------------------------------------------------------------------
const vel = new THREE.Vector3(), focus = new THREE.Vector3(); let hudT = 0;
let warm = false, probe = 0, beats = [], seen = 0, since = 0;
function warmUp() { // before the lights: get every shader and picture ready now, so the first flag or puff of smoke does not cause a stutter
  renderer.compile(scene, cam); scene.traverse((o) => { if (o.material) for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (o.material[k]) renderer.initTexture(o.material[k]); }); advance(0); probe = 14; beats = [];
}
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden) { last = now; return; } const raw = Math.min(0.25, (now - last) / 1000 || 0); last = now;
  if (mode === 'race' && warm) { warm = false; return warmUp(); }
  if (probe > 0) { if (--probe < 10) beats.push(raw); if (!probe) sharp.race(clamp(beats.sort((a, b) => a - b)[5], 1 / 144, 1 / 24)); if (!probe) resize(); return; } // draw nothing for a fifth of a second and time the screen itself
  if (mode === 'race' && sharp.frame(raw)) resize(); advance(Math.min(raw, 0.1));
  if (S.fps) { seen++; since += raw; if (since > 0.5) { $('meter').textContent = `${Math.round(seen / since)} fps at ${sharp.now.ratio.toFixed(1)}x`; seen = since = 0; } }
}
const hands = new Hands();
function drive(c, e, dt) { // what the player does, through hands.js, to what the kart gets
  const k = e.k, help = HELP[S.help] ?? 0; if (race.phase === 'grid' || e.done) { hands.reset(); return c; }
  if (c.reverse || (!c.analog && !help)) return c;
  const room = [-99, 99]; for (const o of race.cars) { if (o === e || Math.abs(o.k.y - k.y) > 1.6) continue; const g = mod(o.k.s - k.s + T.n / 2, T.n) - T.n / 2; if (Math.abs(g) > 3.4) continue; if (o.k.d > k.d) room[1] = Math.min(room[1], o.k.d - 1.45); else room[0] = Math.max(room[0], o.k.d + 1.45); } // never lean on a kart alongside
  c.steer = hands.steer(c.steer, k, T, help, dt, { lane: race.phase === 'form' ? e.D.lane : null, room, keys: !c.analog, bow: c.bow }); c.analog = true; return c;
}
function advance(dt) {
  if (mode !== 'paused') clock += dt;
  if (race && (mode === 'race' || mode === 'results')) {
    const e = race.me, k = e.k; if (mode === 'race') {
      ctl = drive(input.read(k), e, dt); acc += dt; let n = Math.floor(acc / STEP); acc -= n * STEP; while (n--) race.step(ctl); news(); const delta = record();
      for (const c of race.cars) { c.k.ex = acc; if (c.bump) { if (c === e) { sound.hit(c.bump); camState.shake = calm.matches ? 0 : Math.min(0.12, c.bump * 0.018); if (c.bump > 2.5) fx.sparks(c.k.x, c.k.y, c.k.z, 8); } c.bump = 0; } }
      hud.fast(e, race, race.mode === 'race' ? e.best : ref?.time, delta); if ((hudT -= dt) < 0) { hudT = 0.1; hud.tick(e, race, ghost?.m.root.visible ? ghost : null); hud.flag(race.flag); if (e.wrong && !e.done) say('Wrong way', { sub: document.body.classList.contains('touch') ? 'turn round' : 'press R to get back on track', bad: true, hold: 0.6 }); world.setFlags(race.hazard?.k.s ?? null, k.blue ? k.s : null, race.phase === 'go' && race.clock < 4, clock); if (race.rolling && race.phase === 'form') hud.bulbs(5); }
      if (race.rolling && race.phase === 'form') world.setLights(5); if (race.mode === 'trial' && ghost) moveGhost(e.started ? race.clock - e.lapStart : 0, dt); if (endAt && clock > endAt) { endAt = 0; finish(); }
      fx.updateGuide(k, prof);
    }
    race.cars.forEach((c, i) => { const d = Math.hypot(c.k.x - cam.position.x, c.k.z - cam.position.z); models[i].update(c.k, sample(T, T.slope, c.k.s), dt, clock, c === e || d < (lite() ? LOD.near : 45)); if (mode === 'race') fx.kart(c.k, c.id, d < (lite() ? 30 : 60)); }); wheels.flush(); if (mode === 'race') camera(dt); vel.set(Math.sin(k.h) * k.u, 0, Math.cos(k.h) * k.u); focus.set(k.x + Math.sin(k.h) * 9, k.y, k.z + Math.cos(k.h) * 9);
    const rh = Math.atan2(k.x - cam.position.x, k.z - cam.position.z); if (mode === 'race') sound.update(k, race.cars.filter((c) => c !== e), { x: cam.position.x, y: cam.position.y, z: cam.position.z, rx: -Math.cos(rh), rz: Math.sin(rh) }, S.weather === 'wet', T.def.ground === 'snow');
  } else if (mode === 'menu' && models.length) { orbit(calm.matches ? 2 : clock); focus.copy(models[1].root.position); vel.set(0, 0, 0); }
  if (!world) return; world.update(clock, focus); fx.update(mode === 'paused' ? 0 : dt, clock, cam.position, renderer.domElement.height * 0.9, vel); gradeSize(renderer.domElement.width, renderer.domElement.height); renderer.render(scene, cam);
}

// --- go ----------------------------------------------------------------------------------------------------
await Promise.all(['800 80px "Barlow Condensed"', '600 80px "Barlow Condensed"', '700 20px DSEG7'].map((f) => document.fonts.load(f).catch(() => 0))); initKartMaterials();
$('status').textContent = 'Building the circuit'; await new Promise((r) => setTimeout(r, 30));
refresh = buildMenu(S, (what) => { save(); if (what === 'volume') { sound.setVolume(S.volume / 100); return; } if (what === 'quality') resize(); if (what === 'colours') return colours(); if (['cls', 'circuit', 'paint', 'weather', 'quality'].includes(what)) showroom(); if (what === 'fps') $('meter').hidden = !S.fps; if (what === 'autogas') touchUi(document.body.classList.contains('touch')); }, bestTime);
$('go').onclick = go; $('open-guide').onclick = () => { $('guide').showModal(); $('guide').scrollTop = 0; }; $('open-keys').onclick = () => $('keys').showModal(); $('btn-pause').onclick = pause; $('view').addEventListener('pointerdown', () => { if (mode === 'race') $('view').focus({ preventScroll: true }); });
$('meter').hidden = !S.fps; resize(); showroom(); document.body.classList.remove('loading'); resize(); requestAnimationFrame(frame);
window.game = { S, setLook(name) { S.colours = name === 'cinematic' ? name : 'natural'; colours(); }, advance, get sharp() { return sharp; }, get race() { return race; }, get mode() { return mode; }, get world() { return world; }, get models() { return models; }, input, renderer, startSession, finish, showroom, get clock() { return clock; } };
