// Everything tunable: kart classes, circuits, drivers.

export const CLASSES = [
  {
    id: 'club', name: 'Club 4-stroke', short: 'Rental', blurb: 'Bumpers all round, one gear, forgiving tyres. Keep it flowing: every slide costs you.',
    power: 11, mass: 245, top: 72, gears: [72], idle: 1500, maxRpm: 6000, torque: 'four', grip: 1.2, frontBrake: 0, brake: 0.7,
    start: 'standing', body: 'rental', sound: 'four', specs: { Power: '15 hp', 'Top speed': '72 km/h', Weight: '245 kg', Gears: 'Direct drive', Brakes: 'Rear only' },
  },
  {
    id: 'volt', name: 'Electric', short: 'Electric', blurb: 'All its torque from a standstill, plus an overtake button that empties fast and refills slowly.',
    power: 14, mass: 285, top: 72, gears: [76], idle: 0, maxRpm: 7000, torque: 'electric', grip: 1.32, frontBrake: 0, brake: 0.76, boost: { power: 9, top: 86, time: 5, refill: 26 },
    start: 'standing', body: 'electric', sound: 'electric', specs: { Power: '14 kW + boost', 'Top speed': '72 km/h', Weight: '285 kg', Gears: 'Direct drive', Brakes: 'Rear only' },
  },
  {
    id: 'ok', name: 'OK sprint', short: 'OK', blurb: 'The world championship class. No gearbox, so if you lose corner speed the engine bogs and you wait.',
    power: 31, mass: 150, top: 128, gears: [128], idle: 3500, maxRpm: 16000, torque: 'two', grip: 1.95, frontBrake: 0, brake: 1.4,
    start: 'rolling', body: 'sprint', sound: 'two', specs: { Power: 'about 42 hp', 'Top speed': '128 km/h', Weight: '150 kg', Gears: 'Direct drive', Brakes: 'Rear only' },
  },
  {
    id: 'kz', name: 'KZ shifter', short: 'KZ', blurb: 'Six gears and front brakes. Launches from the grid like a motorbike and punishes a lazy right foot.',
    power: 35, mass: 175, top: 142, gears: [56, 74, 92, 109, 126, 143], idle: 4000, maxRpm: 14000, torque: 'two', grip: 1.95, frontBrake: 0.66, brake: 1.85,
    start: 'standing', body: 'sprint', sound: 'two', specs: { Power: 'about 47 hp', 'Top speed': '142 km/h', Weight: '175 kg', Gears: '6-speed', Brakes: 'Front and rear' },
  },
];

export const CIRCUITS = [
  {
    id: 'lago', name: 'Lago Vento', place: 'Italian lakes, late afternoon', theme: 'lago', length: 1150, width: 9, runoff: 7, runoffCorner: 4, start: 0.085, form: 78, seed: 11,
    blurb: 'Fast, open and wide. Two real overtaking spots and a double-apex that decides the lap.',
    points: [[36, 40], [80, 38], [130, 37], [182, 38], [226, 46], [246, 68], [240, 92], [216, 104], [190, 96], [166, 84], [144, 92], [140, 114], [160, 128], [196, 132], [232, 142], [246, 166], [234, 190], [204, 198], [150, 194], [100, 190], [62, 188], [42, 172], [52, 152], [80, 146], [102, 132], [98, 108], [72, 100], [40, 102], [12, 94], [2, 70], [10, 48]],
    elevation: [[0, 0], [0.2, 0.6], [0.42, 2.4], [0.6, 2.2], [0.78, 0.8], [0.92, 0]],
  },
  {
    id: 'quay', name: 'Container Quay', place: 'Working harbour, after sunset', theme: 'quay', length: 830, width: 7.6, runoff: 2.6, runoffCorner: 2.4, start: 0.09, form: 58, seed: 23,
    blurb: 'Tight and floodlit between the container stacks. Barriers are close and there is no grass to save you.',
    points: [[30, 30], [70, 30], [120, 30], [162, 32], [178, 46], [174, 64], [152, 70], [126, 68], [112, 80], [120, 96], [146, 100], [172, 104], [182, 122], [170, 138], [140, 140], [108, 138], [92, 124], [88, 100], [80, 78], [64, 72], [52, 86], [54, 112], [48, 134], [28, 138], [11, 122], [12, 106], [21, 92], [21, 76], [11, 62], [12, 40]],
    elevation: [[0, 0]],
  },
  {
    id: 'fell', name: 'Fellside', place: 'Pine hills, clearing mist', theme: 'fell', length: 1360, width: 8.4, runoff: 6, runoffCorner: 4, start: 0.06, form: 74, seed: 37,
    blurb: 'Climbs through the pines, crosses over itself on a flyover and drops back to the line. Blind crests included.',
    points: [[-30, 21], [10, 20], [60, 19], [108, 20], [136, 32], [143, 56], [136, 78], [131, 100], [134, 126], [150, 148], [182, 156], [216, 148], [230, 122], [214, 102], [204, 82], [190, 66], [170, 72], [152, 92], [130, 103], [100, 106], [68, 110], [42, 128], [14, 150], [-20, 148], [-38, 124], [-20, 102], [6, 92], [12, 72], [-6, 60], [-38, 62], [-64, 50], [-62, 28]],
    elevation: [[0, 0], [0.18, 0], [0.32, 0.6], [0.4, 3.2], [0.475, 5.6], [0.53, 5.5], [0.62, 3], [0.72, 1.6], [0.8, 2.6], [0.9, 0.8], [0.96, 0]],
  },
];

export const DRIVERS = [
  { name: 'You', code: 'YOU', no: 7, color: '#ffd400', trim: '#17181a', helmet: '#ffffff' },
  { name: 'M. Bertolli', code: 'BER', no: 11, color: '#d8262c', trim: '#ffffff', helmet: '#f2f2f2' },
  { name: 'A. Lindqvist', code: 'LIN', no: 24, color: '#1c5fd0', trim: '#ffd400', helmet: '#ffd400' },
  { name: 'J. Okafor', code: 'OKA', no: 3, color: '#0f8a4b', trim: '#ffffff', helmet: '#0b5c33' },
  { name: 'S. Moreau', code: 'MOR', no: 46, color: '#f4f4f0', trim: '#1c5fd0', helmet: '#d8262c' },
  { name: 'T. Nakagawa', code: 'NAK', no: 88, color: '#ff7a1a', trim: '#17181a', helmet: '#ff7a1a' },
  { name: 'L. Duarte', code: 'DUA', no: 19, color: '#25282d', trim: '#e33f7f', helmet: '#e33f7f' },
  { name: 'P. Kowalska', code: 'KOW', no: 55, color: '#e33f7f', trim: '#ffffff', helmet: '#ffffff' },
  { name: 'R. Haddad', code: 'HAD', no: 31, color: '#12a5b5', trim: '#17181a', helmet: '#25282d' },
  { name: 'D. Whitlock', code: 'WHI', no: 62, color: '#7a1f2b', trim: '#e8c56a', helmet: '#e8c56a' },
  { name: 'N. Petrov', code: 'PET', no: 14, color: '#8fc31f', trim: '#17181a', helmet: '#8fc31f' },
  { name: 'C. Aguilar', code: 'AGU', no: 77, color: '#6a4bb8', trim: '#ffffff', helmet: '#d9d9e2' },
];

export const PAINTS = ['#ffd400', '#d8262c', '#1c5fd0', '#0f8a4b', '#ff7a1a', '#f4f4f0', '#25282d', '#e33f7f'];

export const LEVELS = [
  { id: 'rookie', name: 'Rookie', pace: 0.8 }, { id: 'club', name: 'Club', pace: 0.88 }, { id: 'national', name: 'National', pace: 0.94 }, { id: 'world', name: 'World', pace: 0.99 },
];
