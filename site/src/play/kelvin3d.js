import { WebGLRenderer, WebGLRenderTarget, Scene, OrthographicCamera, PerspectiveCamera, Mesh, BufferGeometry, BufferAttribute, ShaderMaterial, DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, Vector3, PlaneGeometry, Group, OctahedronGeometry } from 'three';
import { buildKelvin, iceSkin, eyeGlow } from '../kelvin.js';
import { VERT, FIELD } from '../field.js';

// Kelvin, live. He faces you on your turn; on his own he turns to the squares being weighed, one after another, with ice circling his head.
export function createKelvin(canvas, { busy, onLost, onSlow }) {
  const R = new WebGLRenderer({ canvas, antialias: true, failIfMajorPerformanceCaveat: true }); R.autoClear = false; let dpr = Math.min(devicePixelRatio || 1, 1.75);
  const d = new Uint8Array(256 * 256 * 4); let s = 7; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; d[i] = s >>> 23; }
  const uN = new DataTexture(d, 256, 256); uN.wrapS = uN.wrapT = RepeatWrapping; uN.magFilter = uN.minFilter = LinearFilter; uN.needsUpdate = true;
  const rt = new WebGLRenderTarget(384, 192, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false }), quad = new BufferGeometry();
  quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); quad.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const flat = (fragmentShader, uniforms) => { const m = new Mesh(quad, new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false })), q = new Scene(); m.frustumCulled = false; q.add(m); return { q, u: uniforms }; };
  const field = flat(FIELD, { uN: { value: uN }, uT: { value: 0 }, uAsp: { value: 2 }, uVel: { value: 0 }, uScroll: { value: 0 }, uPad: { value: 0 }, uNight: { value: 0 } });
  const back = flat('precision highp float; varying vec2 vUv; uniform sampler2D uF; uniform float uK; void main(){ vec3 c=texture2D(uF,vUv).rgb*mix(vec3(.26,.36,.56),vec3(.34,.52,.80),uK); float d=length((vUv-vec2(.5,.56))*vec2(1.5,1.)); c+=vec3(.05,.26,.62)*exp(-d*d*9.)*uK; gl_FragColor=vec4(c,1.); }', { uF: { value: rt.texture }, uK: { value: 0 } });
  const o2 = new OrthographicCamera(-1, 1, 1, -1, 0, 1), cam = new PerspectiveCamera(24, 1, 0.1, 60), scene = new Scene(), ku = { uF: { value: rt.texture }, uL: { value: new Vector3(0.7, 1.2, 1.2) }, uFlash: { value: 0 } };
  const skin = iceSkin(ku), glow = eyeGlow(), { man, head, eyes } = buildKelvin(skin, glow); scene.add(man);
  const halo = new Mesh(new PlaneGeometry(1.9, 1.1), new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uG: { value: 1 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vU; uniform float uG; void main(){ vec2 p=(vU-.5)*2.; float a=exp(-dot(p*vec2(1.6,3.),p*vec2(1.6,3.))*1.4)*smoothstep(1.,.6,length(p)); gl_FragColor=vec4(.60,.87,1.,min(1.,a*.5*uG)); }' })), halos = [halo, halo.clone()];
  halos.forEach((h, i) => { h.position.set((i ? 1 : -1) * 0.4, 0.245, 1.12); h.rotation.z = (i ? 1 : -1) * 0.24; h.renderOrder = 5; head.add(h); });
  const ring = new Group(), bit = new OctahedronGeometry(0.11), bits = Array.from({ length: 16 }, (_, i) => { const m = new Mesh(bit, skin); m.userData = { a: (i / 16) * Math.PI * 2 + (i % 3) * 0.13, r: 1.95 + ((i * 7) % 5) * 0.16, y: (((i * 11) % 7) - 3) * 0.1, k: 0.7 + ((i * 5) % 4) * 0.3 }; ring.add(m); return m; }); ring.position.y = 0.55; ring.rotation.set(0.2, 0, -0.1); scene.add(ring);

  let W = 0, H = 0; const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; W = w; H = h; R.setPixelRatio(dpr); R.setSize(w, h, false); cam.aspect = w / h; field.u.uAsp.value = Math.max(1, w / h) * 0.8; dirty = true; };
  let dirty = true, thinking = false, spots = [], aim = [0, 0], k = 0, yaw = 0, pit = 0, vy = 0, vp = 0, gaze = 0, flash = 0, nod = 0, spin = 0, t = 0, since = 0, last = 0, raf = 0, odd = 0, slow = 0, seen = 0, late = 0;
  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  function frame(now) {
    raf = requestAnimationFrame(frame); const b0 = busy(); if (!W || b0 === 'moving' || (b0 && !dirty)) { last = now; return; } /* he draws himself once behind the picker, so he is already there when it leaves */ if (!thinking && k < 0.01 && !dirty && (odd ^= 1)) return; // half speed while he waits, and still while a tile is in your hand
    const gap = now - last, dt = Math.min(gap / 1000, 0.05); last = now; dirty = false; t += dt;
    if (gap < 200 && ++seen > 20) { slow += (gap - slow) * 0.05; if (slow > 44 && dpr > 0.8) { dpr = Math.max(0.75, dpr * 0.75); slow = 0; seen = 0; size(); } }
    if (!thinking && !document.hidden) { late = gap > 105 ? late + 1 : Math.max(0, late - 1); if (late > 24) return onSlow(); } // under ten pictures a second, even at the lightest and with nothing else going on: the still one is better company
    k += ((thinking ? 1 : 0) - k) * (1 - Math.exp(-dt * (thinking ? 5 : 3.5))); since += dt;
    let [x, y] = aim; if (thinking) { const n = spots.length; if (n) [x, y] = spots[Math.floor(since / 0.42) % n]; else { x = Math.sin(since * 3.1) * 0.5; y = 0.18 + Math.sin(since * 2.3) * 0.16; } } else { x += Math.sin(t * 0.5) * 0.05; y += Math.sin(t * 0.8) * 0.02; }
    const w = thinking ? 9 : 5.5; vy += (w * w * (x - yaw) - 1.7 * w * vy) * dt; yaw += vy * dt; vp += (w * w * (y - pit) - 1.7 * w * vp) * dt; pit += vp * dt; gaze += (clamp(x * 0.36, 0.17) - gaze) * (1 - Math.exp(-dt * 16));
    flash *= Math.exp(-dt * 3.2); nod *= Math.exp(-dt * 5); head.rotation.set(pit + Math.sin(nod * 5) * nod * 0.16, yaw, -yaw * 0.12 * k + Math.sin(t * 1.7) * 0.03 * k); man.rotation.y = yaw * 0.22; man.position.y = Math.sin(t * 1.1) * 0.035;
    const b = t % 5.3, blink = !thinking && b < 0.16 ? Math.abs(b - 0.08) / 0.08 : 1, pulse = 0.5 + 0.5 * Math.sin(since * 7); glow.uniforms.uG.value = gaze; eyes.forEach((m) => (m.scale.y = Math.max(0.06, blink) * (1 + k * (0.5 + pulse * 0.35)))); halos.forEach((h) => { h.material.uniforms.uG.value = blink * (1 + k * (pulse * 0.4 - 0.15)); h.scale.setScalar(1 + k * 0.08); });
    ku.uFlash.value = flash * 0.7 + k * pulse * 0.13; ku.uL.value.set(0.7 + Math.sin(since * 2.4) * 1.5 * k, 1.2, 1.2); back.u.uK.value = Math.min(1, k + flash);
    spin += dt * (0.4 + k * 1.9); ring.visible = k > 0.02; bits.forEach((m) => { const u = m.userData, a = u.a + spin * (0.8 + u.k * 0.25); m.position.set(Math.cos(a) * u.r, u.y + Math.sin(a * 2 + u.a) * 0.1, Math.sin(a) * u.r); m.scale.set(u.k * k, u.k * 1.9 * k, u.k * k); m.rotation.set(a * 1.4, a * 2, u.a); });
    const tall = 4.55 - k * 0.2; cam.position.set(0, 0.42, tall / 2 / Math.tan((12 * Math.PI) / 180)); cam.updateProjectionMatrix();
    field.u.uT.value = 20 + t * (1) + spin; field.u.uVel.value = k * 0.5; R.setRenderTarget(rt); R.render(field.q, o2); R.setRenderTarget(null); R.clear(); R.render(back.q, o2); R.clearDepth(); R.render(scene, cam);
    if (!canvas.dataset.on) canvas.dataset.on = 1;
  }
  const lost = (e) => { e.preventDefault(); cancelAnimationFrame(raf); onLost(); }, ro = new ResizeObserver(size); canvas.addEventListener('webglcontextlost', lost); ro.observe(canvas); size(); raf = requestAnimationFrame(frame);
  return {
    think(on) { if (on === thinking) return; thinking = on; since = 0; spots = []; if (!on) { flash = 1; nod = 1; } },
    weigh(list) { spots = list; }, night(v) { field.u.uNight.value = v ? 1 : 0; dirty = true; }, face(x, y) { aim = [x, y]; },
    stop(hold) { cancelAnimationFrame(raf); if (hold) return; ro.disconnect(); canvas.removeEventListener('webglcontextlost', lost); R.dispose(); rt.dispose(); },
  };
}
