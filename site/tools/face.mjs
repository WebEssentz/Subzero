import { Vector3 } from 'three'; import fs from 'fs'; import { buildKelvin } from '../src/kelvin.js';
const { man, eyes } = buildKelvin({}, {}, false); man.updateMatrixWorld(true); const L = new Vector3(-.35,.75,.75).normalize(), T=[], E=[];
const sx=v=>50+v.x*24, sy=v=>54-v.y*24, f=n=>+n.toFixed(1);
man.children.forEach(m=>{ const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry,p=g.attributes.position; if(eyes.includes(m)){ const q=[[-.28,-.045],[.28,-.045],[.28,.045],[-.28,.045]].map(([a,b])=>new Vector3(a,b,.03).applyMatrix4(m.matrixWorld)); E.push(q.map(v=>f(sx(v))+' '+f(sy(v))).join('L')); return; }
 for(let i=0;i<p.count;i+=3){ const v=[0,1,2].map(k=>new Vector3().fromBufferAttribute(p,i+k).applyMatrix4(m.matrixWorld)); let n=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(); if(m!==man.children[0]&&n.z<=.02)continue; if(n.z<0)n.negate(); const c=v.map(a=>[f(sx(a)),f(sy(a))]); const ar=Math.abs((c[1][0]-c[0][0])*(c[2][1]-c[0][1])-(c[2][0]-c[0][0])*(c[1][1]-c[0][1])); if(ar<.6)continue;
 const l=Math.max(0,n.dot(L)), k=Math.min(7,Math.round(Math.pow(l,1.5)*7.4)); T.push([(v[0].z+v[1].z+v[2].z)/3,k,'M'+c.map(a=>a.join(' ')).join('L')+'z']); } });
T.sort((a,b)=>a[0]-b[0]); const pal=['#0b3a86','#1257b4','#1c74d8','#3b94ee','#66b1f8','#97cdfc','#c8e6ff','#f4fbff']; let s='',last=-1;
for(const [,k,d] of T){ if(k!==last){ s+=(last<0?'':'"/>')+`<path fill="${pal[k]}" stroke="${pal[k]}" stroke-width=".35" d="`; last=k;} s+=d; } s+='"/>';
const svg=`<svg viewBox="8 -8 84 96" aria-hidden="true">${s}<path fill="#051a4c" d="M29.5 41.500L50 46.500L70.500 41.500L70 49.500L50 56.500L30 49.500z"/><g class="eyes" fill="#fff"><path d="M${E[0]}z"/><path d="M${E[1]}z"/></g></svg>`;
fs.writeFileSync('src/face.js','// Kelvin\'s face, projected from the same geometry as the 3D figure.\nexport default `'+svg+'`;\n')
