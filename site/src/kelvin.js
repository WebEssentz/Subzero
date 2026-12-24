import { ShaderMaterial, BufferAttribute, BufferGeometry, BoxGeometry, ConeGeometry, Group, Mesh } from 'three';
// Kelvin: Subzero's mascot. A helm and crown cut from ice; the same shape drives the 3D figure and the little face in the navbar.
export function buildKelvin(ice, glow, bust = true) {
  const man = new Group(), head = new Group(), eyes = []; man.add(head); // the head turns on its own; the shoulders stay put
  const rows = [[1.62, 0.12, 0.2, 0.05], [1.36, 0.62, 0.62, 0.35], [0.86, 0.86, 0.92, 0.72], [0.42, 0.9, 1.02, 0.95], [0.18, 0.84, 0.86, 0.80], [-0.12, 0.86, 1.08, 0.98], [-0.62, 0.66, 1.0, 0.82], [-1.08, 0.36, 0.86, 0.6], [-1.3, 0.1, 0.62, 0.45]], seg = 10, P = [];
  const at = (r, k) => { const [y, w, z, c] = rows[r], a = (k / seg) * Math.PI - Math.PI / 2, mid = k === seg / 2; return [Math.sin(a) * w * (Math.abs(k - seg / 2) === 2 ? 0.86 : 1), y - (mid ? 0.05 : 0), mid ? z + 0.16 : Math.cos(a) * c]; };
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < seg; k++) { const a = at(i, k), b = at(i, k + 1), c = at(i + 1, k), d = at(i + 1, k + 1); (k < seg / 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b]).forEach((v) => P.push(...v)); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); head.add(new Mesh(g, ice));
  const shard = (x, y, z, h, w, rz, rx = 0, to = head) => { const m = new Mesh(new ConeGeometry(w, h, 5), ice); m.position.set(x, y, z); m.rotation.set(rx, x * 0.8, rz); to.add(m); };
  [[0, 1.72, 0.35, 1.25, 0.26, 0], [0.3, 1.72, 0.1, 1.05, 0.24, -0.34], [0.62, 1.42, -0.05, 1.15, 0.25, -0.62], [0.9, 0.98, -0.2, 1.3, 0.24, -0.86], [0.98, 0.42, -0.3, 1.1, 0.2, -1.12]].forEach((q) => { shard(...q); if (q[0]) shard(-q[0], q[1], q[2], q[3], q[4], -q[5]); });
  [-1, 1].forEach((s) => {
    shard(s * 0.8, -0.72, 0.35, 1.3, 0.2, s * 2.86);
    if (bust) { shard(s * 1.5, -1.72, 0, 1.5, 0.75, s * 1.05, 0.1, man); shard(s * 2.15, -1.55, -0.2, 1.7, 0.42, s * -0.75, 0, man); shard(s * 2.5, -2.0, -0.1, 1.5, 0.4, s * -1.05, 0, man); shard(s * 0.62, -2.25, 0.3, 1.8, 0.7, s * 0.35, 0, man); }
    const e = new Mesh(new BoxGeometry(0.56, 0.075, 0.05), glow); e.position.set(s * 0.40, 0.245, 1.0); e.rotation.set(0, s * 0.5, s * 0.24); head.add(e); eyes.push(e);
  });
  return { man, head, eyes };
}
export const iceSkin = (ku) => new ShaderMaterial({ side: 2, uniforms: ku, vertexShader: 'varying vec3 vW; varying vec4 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=projectionMatrix*viewMatrix*w; gl_Position=vC; }', fragmentShader: `precision highp float; varying vec3 vW; varying vec4 vC; uniform sampler2D uF; uniform vec3 uL; uniform float uFlash;
    void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))), v=normalize(cameraPosition-vW); if(dot(n,v)<0.)n=-n; vec2 s=vC.xy/vC.w*.5+.5; vec3 L=normalize(uL); float k=max(dot(n,L),0.), f=pow(1.-max(dot(n,v),0.),2.5), sp=pow(max(dot(reflect(-L,n),v),0.),22.);
      float r=max(dot(n,normalize(vec3(-.9,.25,-.1))),0.), r2=max(dot(n,normalize(vec3(.9,.05,-.1))),0.);
      vec3 g=texture2D(uF,s+n.xy*.22,1.5).rgb; float t=.05+pow(k,1.7)*.62+r*.42+r2*.22; vec3 c=mix(vec3(.010,.060,.215),vec3(.055,.34,.84),smoothstep(0.,.34,t)); c=mix(c,vec3(.42,.76,1.),smoothstep(.28,.62,t)); c=mix(c,vec3(.93,.98,1.),smoothstep(.58,.95,t));
      c=mix(c,g*vec3(.55,.80,1.)+c*.35,.34); c+=vec3(.6,.85,1.)*(sp*.7+f*.16); c+=vec3(.5,.8,1.)*uFlash*.7; gl_FragColor=vec4(c,1.); }` });
export const eyeGlow = () => new ShaderMaterial({ vertexShader: 'varying float vX; void main(){ vX=position.x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', uniforms: { uG: { value: 0 } }, fragmentShader: 'precision highp float; varying float vX; uniform float uG; void main(){ float d=(vX-uG)*9.; gl_FragColor=vec4(mix(vec3(.30,.66,1.),vec3(1.),exp(-d*d*d*d)),1.); }' }); // a bright pupil slides along each slit
