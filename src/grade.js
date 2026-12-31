// Cinematic colour grading, done inside the tone mapping step that every pixel already goes through.
// There is no second pass over the screen, so it costs a phone next to nothing and cannot soften the picture.
//   - film curve first (ACES, as before), then contrast, cool or warm tints in the shadows and highlights,
//     colour strength, and slightly darker corners
//   - strong colours are mostly left alone, so kerbs, flags, the racing line and the karts keep their meaning
import * as THREE from '../vendor/three.module.js';

// shadow and light: tints (red, green, blue). lift: how far black is raised. contrast, colour: 0 = as it was. corner: how much the corners darken
export const LOOKS = {
  lago: { shadow: [-0.03, 0.002, 0.032], light: [0.075, 0.022, -0.07], lift: 0.012, contrast: 0.52, colour: 0.22, corner: 0.3 }, // late sun on the lake: golden light, teal shadows
  quay: { shadow: [-0.05, 0.007, 0.046], light: [0.07, 0.012, -0.045], lift: 0.02, contrast: 0.6, colour: 0.24, corner: 0.34 }, // docks at dusk: orange against deep blue
  fell: { shadow: [-0.026, 0.004, 0.022], light: [0.06, 0.022, -0.045], lift: 0.014, contrast: 0.5, colour: -0.04, corner: 0.32 }, // mountain forest: cool green depth, pale warm sky
  mesa: { shadow: [-0.012, -0.004, 0.03], light: [0.06, 0.016, -0.06], lift: 0.014, contrast: 0.5, colour: 0.12, corner: 0.3 }, // desert heat: amber rock, cool violet shade
  cay: { shadow: [-0.034, 0.012, 0.03], light: [0.04, 0.02, -0.03], lift: 0.01, contrast: 0.5, colour: 0.2, corner: 0.24 }, // tropics: clear turquoise, warm sand
  nord: { shadow: [-0.028, 0.002, 0.045], light: [0.05, 0.01, -0.03], lift: 0.02, contrast: 0.5, colour: 0.16, corner: 0.36 }, // polar night: blue snow, amber windows
  wet: { shadow: [-0.034, -0.002, 0.036], light: [-0.035, 0.004, 0.04], lift: 0.016, contrast: 0.6, colour: 0.05, corner: 0.36 }, // rain: steel blue
};

// Plain typed arrays, because three.js shares those between materials instead of copying them: change one here and every material follows
const shadow = new Float32Array(4), light = new Float32Array(4), tune = new Float32Array(4);
export const gradeUniforms = { gradeShadow: { value: shadow }, gradeLight: { value: light }, gradeTune: { value: tune } };

// All zeros gives exactly the picture without grading
const CODE = `
uniform vec4 gradeShadow, gradeLight, gradeTune;
vec3 CustomToneMapping( vec3 color ) {
  vec3 g = sqrt( ACESFilmicToneMapping( color ) );
  float strong = max( g.r, max( g.g, g.b ) ) - min( g.r, min( g.g, g.b ) );
  g += gradeLight.a * 2. * g * ( 1. - g ) * ( g - .36 ); // an S-curve that turns low, so only deep shadows get darker and the road stays readable
  float l = dot( g, vec3( .3, .59, .11 ) ), dim = 1. - l;
  g += ( gradeShadow.rgb * 6.75 * l * dim * dim + gradeLight.rgb * l * l ) * ( 1. - .7 * strong ); // shadow tint is strongest at a third of full brightness: black stays black
  g = mix( vec3( dot( g, vec3( .3, .59, .11 ) ) ), g, 1. + gradeTune.x * ( 1. - strong ) );
  g = gradeShadow.a + g * ( 1. - gradeShadow.a );
  vec2 q = gl_FragCoord.xy * gradeTune.zw - .5;
  g = max( g, 0. ) * ( 1. - gradeTune.y * smoothstep( .1, .5, dot( q, q ) ) );
  return saturate( g * g );
}`;

export function installGrade(renderer) { // call before any material is drawn
  const C = THREE.ShaderChunk, plain = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!C.tonemapping_pars_fragment.includes(plain)) { renderer.toneMapping = THREE.ACESFilmicToneMapping; return; } // a different three.js: keep the plain film curve
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(plain, CODE);
  for (const s of Object.values(THREE.ShaderLib)) Object.assign(s.uniforms, gradeUniforms);
  renderer.toneMapping = THREE.CustomToneMapping;
}
export function setGrade(name) { // a key of LOOKS, or anything else for no grading
  const k = LOOKS[name]; if (!k) { shadow.fill(0); light.fill(0); tune[0] = tune[1] = 0; return; }
  shadow.set([...k.shadow, k.lift]); light.set([...k.light, k.contrast]); tune[0] = k.colour; tune[1] = k.corner;
}
export function gradeSize(w, h) { tune[2] = 1 / w; tune[3] = 1 / h; } // size of the picture in real pixels
