// The colour grade hooks into three.js by name, so an update of three.js could switch it off without an error. This notices.
import * as THREE from '../vendor/three.module.js';
import { LOOKS, installGrade, setGrade, gradeUniforms } from '../src/grade.js';
import { CIRCUITS } from '../src/data.js';
let bad = 0; const check = (ok, text) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) bad++; };
const r = {}; installGrade(r); check(r.toneMapping === THREE.CustomToneMapping && THREE.ShaderChunk.tonemapping_pars_fragment.includes('gradeTune'), 'grade is part of the tone mapping step');
const a = THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms), b = THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms); setGrade('lago');
check(a.gradeTune.value[0] === gradeUniforms.gradeTune.value[0] && b.gradeLight.value[3] > 0 && a.gradeTune.value === b.gradeTune.value, 'every material follows a change of look');
check([...CIRCUITS.map((c) => c.id), 'wet'].every((id) => LOOKS[id]), 'every circuit and the rain have a look');
setGrade('none'); check([a.gradeShadow, a.gradeLight].every((u) => u.value.every((v) => v === 0)) && a.gradeTune.value[0] === 0 && a.gradeTune.value[1] === 0, 'Natural leaves the picture untouched');
process.exit(bad ? 1 : 0);
