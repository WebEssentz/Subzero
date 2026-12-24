import { WebGLRenderer, WebGLRenderTarget, Scene, OrthographicCamera, PerspectiveCamera, Mesh, BufferGeometry, BufferAttribute, ShaderMaterial, DataTexture, CanvasTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, Vector2, Vector3, InstancedMesh, InstancedBufferAttribute, PlaneGeometry, Object3D, Group, Vector4 } from 'three';
import { buildKelvin, iceSkin, eyeGlow } from './kelvin.js';
import { VERT, FIELD } from './field.js';
import game from './game.json';
import looks from './looks.json';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const WORD = [['S', 1], ['U', 1], ['B', 3], ['Z', 10], ['E', 1], ['R', 1], ['O', 1]];

const PAPER = 'uniform vec3 PAPER; uniform float uNight;', DAY = [0.933, 0.965, 1], DARK = [0.0235, 0.0824, 0.3176]; // the page colours, the same as --paper in the stylesheet
const SHOW = `precision highp float; varying vec2 vUv; uniform sampler2D uF,uN; uniform float uT,uPlain; uniform vec2 uBand; uniform float uDeep; ${PAPER}
void main(){ vec3 c=texture2D(uF,vUv).rgb; float g=texture2D(uN,(gl_FragCoord.xy+floor(fract(uT*7.)*vec2(91.,57.)*3.)+.5)/256.).g-.5; c+=g*.10*(.45+c.b*.6); c*=mix(vec3(1.),vec3(.26,.36,.56),uDeep); gl_FragColor=vec4(mix(c,PAPER,uPlain*(1.-step(uBand.x,gl_FragCoord.y)*step(gl_FragCoord.y,uBand.y))),1.); }`;

const TILE_V = `varying vec3 vN,vP,vW; varying vec4 vC; void main(){ vP=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=projectionMatrix*viewMatrix*w; gl_Position=vC; }`;
const TILE_F = `precision highp float; varying vec3 vN,vP,vW; varying vec4 vC; uniform sampler2D uF,uN,uA; uniform float uI,uT,uShow;
vec3 room(vec3 d){ // studio light: one wide softbox above, one thin strip at the side
  float s=smoothstep(.30,.42,d.y)*smoothstep(.98,.80,d.y)*smoothstep(.85,.35,abs(d.x));
  float k=smoothstep(.55,.62,d.x)*smoothstep(.86,.78,d.x)*smoothstep(-.7,.2,d.y);
  return vec3(.93,.975,1.)*s*1.15+vec3(.70,.88,1.)*k*.8+mix(vec3(.01,.06,.18),vec3(.12,.42,.80),d.y*.5+.5)*.5; }
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vW); vec2 s=vC.xy/vC.w*.5+.5;
  vec2 w=vec2(sin(vP.y*5.+uI*1.7+vP.x*2.),sin(vP.x*4.3+uI*2.3-vP.y*1.6))*.5;
  vec3 m=normalize(n+vec3(w*.075,0.));
  float f=pow(1.-max(dot(m,v),0.),4.), rim=1.-max(dot(n,v),0.);
  vec2 o=-m.xy*.17-(vP.xy)*.035;
  vec3 c=vec3(texture2D(uF,s+o*.90,1.5).r,texture2D(uF,s+o,1.5).g,texture2D(uF,s+o*1.10,1.5).b);
  c=c*1.04+vec3(.018,.035,.05);
  c+=vec3(.55,.80,1.)*smoothstep(.20,.85,rim)*.28;
  float sw=fract(uT*.07)*2.6-.5; c+=vec3(.75,.90,1.)*exp(-pow(((uI+vP.x+.5)/7.-sw+vP.y*.05)*9.,2.))*.18; // slow light crossing the row
  c=mix(c,room(reflect(-v,m)),.07+.85*f);
  float lum=dot(c,vec3(.3,.5,.2)); c*=mix(vec3(1.),vec3(.42,.68,.92),smoothstep(.36,.95,lum));
  if(vP.z>.15){
    vec2 uv=vP.xy+.5; vec2 cell=vec2((uv.x+uI)/7.,uv.y);
    float a=texture2D(uA,cell).a, hi=texture2D(uA,cell+vec2(.0014,-.010)).a, lo=texture2D(uA,cell-vec2(.0014,-.010)).a;
    vec3 fr=texture2D(uF,s+o*.4,5.).rgb*.25+vec3(.84,.89,.92);
    c=mix(c,fr,a*.94); c+=max(a-hi,0.)*.35; c-=max(lo-a,0.)*vec3(.20,.14,.08);
  }
  gl_FragColor=vec4(c,uShow);
}`;

export function createIce(canvas, { gl, reduced, quality = 1 }) {
  const R = new WebGLRenderer({ canvas, context: gl, antialias: true, powerPreference: 'high-performance' }); R.autoClear = false;
  let q01 = quality, last = ''; const sharp = () => Math.max(0.5, Math.min(devicePixelRatio || 1, 1.75) * q01); let dpr = sharp(); R.setPixelRatio(dpr);
  const d = new Uint8Array(256 * 256 * 4); let q = 7; for (let i = 0; i < d.length; i++) { q = (Math.imul(q, 1103515245) + 12345) >>> 0; d[i] = q >>> 23; }
  const uN = new DataTexture(d, 256, 256); uN.wrapS = uN.wrapT = RepeatWrapping; uN.magFilter = uN.minFilter = LinearFilter; uN.needsUpdate = true;
  const rt = new WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const quad = new BufferGeometry();
  quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); quad.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const flat = (fragmentShader, uniforms) => { const m = new Mesh(quad, new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false })); m.frustumCulled = false; const s = new Scene(); s.add(m); return { s, u: uniforms }; };
  const nt_ = { value: 0 }, paper = { value: new Vector3(...DAY) }, sky = { uNight: nt_, PAPER: paper };
  const field = flat(FIELD, { uNight: nt_, uN: { value: uN }, uT: { value: 0 }, uAsp: { value: 1 }, uVel: { value: 0 }, uScroll: { value: 0 }, uPad: { value: 0 } });
  const show = flat(SHOW, { ...sky, uF: { value: rt.texture }, uN: { value: uN }, uT: { value: 0 }, uPlain: { value: 0 }, uDeep: { value: 0 }, uBand: { value: new Vector2(-1, -1) } });
  const o2 = new OrthographicCamera(-1, 1, 1, -1, 0, 1), cam = new PerspectiveCamera(24, 1, 0.1, 100), scene = new Scene();
  const S = 256, ac = document.createElement('canvas'); ac.width = S * 7; ac.height = S; const x = ac.getContext('2d'); x.fillStyle = '#fff';
  const uA = new CanvasTexture(ac); uA.anisotropy = 8;
  const geo = new RoundedBoxGeometry(1, 1, 0.36, 8, 0.13);
  const tiles = WORD.map((_, i) => { const m = new Mesh(geo, new ShaderMaterial({ vertexShader: TILE_V, fragmentShader: TILE_F, transparent: true, uniforms: { uF: { value: rt.texture }, uN: { value: uN }, uA: { value: uA }, uI: { value: i }, uT: { value: 0 }, uShow: { value: 0 } } })); m.userData = { rx: 0, ry: 0 }; scene.add(m); return m; });
  /* frost on the seven tiles. Every crystal is rooted on an edge of its tile and gets longer and thicker there; it is part of the tile, so it leans and floats with it */
  const rimeU = { uF: { value: rt.texture }, uG: { value: 0 }, uShow: { value: 1 }, uNight: nt_ }, rimeM = new ShaderMaterial({ uniforms: rimeU, transparent: true, side: 2, vertexShader: `attribute vec3 aR; attribute vec2 aW; uniform float uG; varying vec3 vN,vW; varying vec4 vC; varying float vE; void main(){ float g=1.-pow(1.-clamp((uG-aW.x)/aW.y,0.,1.),2.4); vE=length(position-aR); vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(aR+(position-aR)*g,1.); vW=w.xyz; vC=projectionMatrix*viewMatrix*w; gl_Position=vC; }`,
    fragmentShader: `precision highp float; varying vec3 vN,vW; varying vec4 vC; varying float vE; uniform sampler2D uF; uniform float uShow,uNight; void main(){ vec3 n=normalize(vN), v=normalize(cameraPosition-vW); if(dot(n,v)<0.) n=-n; vec2 s=vC.xy/vC.w*.5+.5; float d=dot(n,normalize(vec3(-.45,.75,.5)))*.5+.5; vec3 thru=texture2D(uF,s-n.xy*.12,2.).rgb;
      vec3 c=mix(vec3(.13,.42,.88),vec3(.95,.985,1.),smoothstep(.30,.92,d)); c=mix(c,c*.5+thru*.75,.45); c+=pow(max(dot(reflect(-normalize(vec3(-.3,.9,.6)),n),v),0.),18.)*.55+smoothstep(.02,.16,vE)*.10; c=mix(c,c*vec3(.86,1.02,1.04)+vec3(0.,.02,.05),uNight); gl_FragColor=vec4(c,uShow); }` });
  const rime = (n, tiny) => {
    let q = 977 + n * 131; const rand = () => ((q = (Math.imul(q, 1664525) + 1013904223) >>> 0) / 4294967296), pos = [], root = [], when = [], A = new Vector3(), U = new Vector3(), V = new Vector3(), up = new Vector3(0, 0, 1);
    const grow = (x, y, z, dx, dy, dz, len, fat) => { // a five-sided shard with a cut point
      A.set(dx, dy, dz).normalize(); U.crossVectors(A, up).normalize(); V.crossVectors(A, U); const turn = rand() * 6, r = len * fat, t0 = 1.5 + rand() * 1.5, dur = 1.6 + rand() * 1.8, k = 0.5 + rand() * 0.25, ring = (l, w) => Array.from({ length: 5 }, (_, i) => { const a = turn + (i / 5) * 6.283, c = Math.cos(a) * w, e = Math.sin(a) * w; return [x + A.x * l + U.x * c + V.x * e, y + A.y * l + U.y * c + V.y * e, z + A.z * l + U.z * c + V.z * e]; });
      const a = ring(-0.02, r * 0.8), b = ring(len * k, r), tip = [x + A.x * len, y + A.y * len, z + A.z * len]; for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; for (const p of [a[i], a[j], b[j], a[i], b[j], b[i], b[i], b[j], tip]) { pos.push(...p); root.push(x, y, z); when.push(t0, dur); } }
    };
    // a cut-ice edge lying along the top, heavier towards one corner, so no two tiles are frosted alike
    const side = n % 3 === 1 ? -1 : 1, both = n % 3 === 2, fan = (x, y, z, ax, ay, size) => { const c = 6 + Math.floor(rand() * 2); for (let i = 0; i < c; i++) { const o = (i / (c - 1) - 0.5) * 2, t = o * 0.85 + (rand() - 0.5) * 0.2, cx = ax * Math.cos(t) - ay * Math.sin(t), cy = ax * Math.sin(t) + ay * Math.cos(t); grow(x + ay * o * size * 0.12, y - ax * o * size * 0.12, z + (rand() - 0.5) * 0.10, cx, cy, (rand() - 0.25) * 0.8, size * (1 - Math.abs(o) * 0.45) * (0.75 + rand() * 0.35), 0.23 + rand() * 0.07); } };
    if (tiny) { for (let i = 0; i < 6; i++) grow(side * (0.40 - i * 0.075), 0.485, 0.10 + (rand() - 0.5) * 0.08, -side, 0.12 + rand() * 0.4, 0.2, (0.15 + rand() * 0.06) * (1 - i * 0.11), 0.27); fan(side * 0.37, 0.46, 0.10, side * 0.25, 1, 0.21 + rand() * 0.05); } else {
    for (let i = 0; i < 15; i++) { const x = (i / 14 - 0.5) * 0.80 + (rand() - 0.5) * 0.02, d = 0.5 + x * side, s = 0.35 + d * d * 0.9 + (both ? Math.abs(x) * 0.5 : 0); for (const z of [0.15, -0.02]) grow(x, 0.487, z + (rand() - 0.5) * 0.05, -side * (0.9 + rand() * 0.3), 0.08 + rand() * 0.42, z > 0.1 ? 0.18 + rand() * 0.3 : -0.1, (0.13 + rand() * 0.09) * s, 0.25 + rand() * 0.08); if (i % 2) grow(x, 0.45, 0.165, -side * (0.7 + rand() * 0.4), -0.25 - rand() * 0.6, 0.10, (0.11 + rand() * 0.08) * s, 0.26 + rand() * 0.08); }
    fan(side * 0.36, 0.46, 0.10, side * 0.12, 1, 0.23 + rand() * 0.07); fan(side * 0.12, 0.48, 0.04, -side * 0.3, 0.95, 0.13 + rand() * 0.05); fan(side * 0.44, 0.40, 0.17, -side * 0.75, -0.66, 0.17 + rand() * 0.04); if (both) { fan(-side * 0.38, 0.46, 0.08, -side * 0.1, 1, 0.16); fan(-side * 0.45, 0.41, 0.17, side * 0.8, -0.6, 0.12); }
    fan(-side * 0.40, -0.47, 0.12, -side * 0.15, -1, 0.10 + rand() * 0.04); for (let i = 0; i < 4; i++) grow(-side * (0.36 - i * 0.075), -0.485, 0.08 + rand() * 0.06, 0, -1, 0, 0.05 + rand() * 0.08 * (1 - i * 0.2), 0.14); } // a little on the opposite corner underneath
    const G = new BufferGeometry(); G.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); G.setAttribute('aR', new BufferAttribute(new Float32Array(root), 3)); G.setAttribute('aW', new BufferAttribute(new Float32Array(when), 2)); G.computeVertexNormals(); return tiny ? G : new Mesh(G, rimeM);
  };
  tiles.forEach((m, i) => { const f = rime(i); f.frustumCulled = false; f.renderOrder = 1; m.add(f); });
  let W = 1, H = 1, PAD = 0, FH = 1, unit = 1, phone = false; const ptr = { x: 0, y: 0, on: 0 }, v3 = new Vector3();
  const resize = () => { const key = [canvas.clientWidth, canvas.clientHeight, dpr].join(); if (key === last) return; last = key; W = canvas.clientWidth; FH = canvas.clientHeight; PAD = canvas.offsetTop ? -canvas.offsetTop : 0; H = FH - 2 * PAD; phone = W < 700; R.setSize(W, FH, false); { const k = Math.max(0.62, q01); rt.setSize(Math.round(Math.min(720, W >> 1) * k), Math.round(Math.min(900, H) * k)); } cam.aspect = W / H; cam.position.z = 14; cam.setViewOffset(W, H, 0, -PAD, W, FH); field.u.uPad.value = PAD / H; unit = 2 * Math.tan(cam.fov * Math.PI / 360) * 14; field.u.uAsp.value = Math.max(W / H, 0.8);  };
  resize();
  const out = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);
  // rackY: where the row sits, 0 top to 1 bottom of the screen

  /* everything below shares one deeper camera: 8.28 units tall at z 0 */
  const VH = 8.28, camB = new PerspectiveCamera(45, 1, 0.1, 80); camB.position.z = 10;
  const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };

  /* the swarm: 384 ice tiles that become each part of the story */
  const N = 384, WORDS = 'FROZEN QUIZ GLACIER PALACED ICICLE SAUCIERS WINTER GORSIEST BLIZZARD YINCE FROST AUDIT CRYSTAL SNOWFLAKE COLD WOTS ARCTIC ZERO POLAR SHIVER ICE HAIL KELVIN TUNDRA SLEET JINX OXYGEN VORTEX WIZARD PUZZLE JACKPOT ZEPHYR QUARTZ RHYTHM SPHINX KNIGHT DREAM FUTURE LEARN MEMORY GENIUS THINK VICTORY RIVAL WORDS LETTER BOARD MOVE BRAIN EXPERT MASTER OXIDE GLAZE CHILL FREEZE SUBZERO'.split(' ');
  const PTS = [1, 3, 3, 2, 1, 4, 2, 4, 1, 8, 5, 1, 3, 1, 1, 3, 10, 1, 1, 1, 1, 4, 4, 8, 4, 10, 0], BAG = 'AAAAAAAAABBCCDDDDEEEEEEEEEEEEFFGGGHHIIIIIIIIIJKLLLLMMNNNNNNOOOOOOOOPPQRRRRRRSSSSTTTTTTUUUUVVWWXYYZ[['; // [ is a blank
  const letters = [], info = []; let nw = 0, slot = 0;
  while (letters.length < N) { const w = WORDS[nw % WORDS.length]; [...w].forEach((c, l) => { if (letters.length < N) { letters.push(c.charCodeAt(0) - 65); info.push([nw, l, w.length, slot++]); } }); slot += 0.7; nw++; }
  const shuffled = [...BAG].map((c, i) => [rnd(i, 3), c.charCodeAt(0) - 65]).sort((a, b) => a[0] - b[0]).map((v) => v[1]), order = shuffled.map((_, i) => [rnd(i, 8), i]).sort((a, b) => a[0] - b[0]).reduce((o, [, i], k) => ((o[i] = k), o), []);
  const AHEAD = 'SNOWHAILCOLDWINDFROGQUIZJUMPLYNXWOLFBEARSEALHAWKMOTHVIEWZEROKITEYARNPLUMFIZZJADEOXENHUSKGLOWDUSKVASTCRUXBOLTNEXTGAZEMINDPLAYTIDE';
  const LET = [letters, letters.map((c, i) => (i < 49 ? 'SUBZERO'.charCodeAt(i % 7) - 65 : c)), letters.map((c, i) => (i < 128 ? AHEAD.charCodeAt(i) - 65 : c)), letters.map((c, i) => (i < 100 ? shuffled[i] : c)), letters];
  const ab = document.createElement('canvas'); ab.width = 2048; ab.height = 1024;
  const uB = new CanvasTexture(ab); uB.anisotropy = 8;
  const sgeo = new RoundedBoxGeometry(1, 1, 0.34, 2, 0.12), aL = new InstancedBufferAttribute(new Float32Array(N), 1), aG = new InstancedBufferAttribute(new Float32Array(N * 2), 2); sgeo.setAttribute('aL', aL); sgeo.setAttribute('aG', aG);
  const su = { ...sky, uF: { value: rt.texture }, uB: { value: uB }, uPlain: { value: 0 }, uCut: { value: new Vector4(-2, 1e6, 1, 1) } };
  const swarm = new InstancedMesh(sgeo, new ShaderMaterial({ uniforms: su, vertexShader: 'attribute float aL; attribute vec2 aG; varying vec3 vN,vP,vW; varying vec4 vC; varying vec3 vG; void main(){ vP=position; mat4 m=modelMatrix*instanceMatrix; vN=normalize(mat3(m)*normal); vec4 w=m*vec4(position,1.); vW=w.xyz; vC=projectionMatrix*viewMatrix*w; vG=vec3(aL,aG); gl_Position=vC; }',
    fragmentShader: `precision highp float; varying vec3 vN,vP,vW; varying vec4 vC; varying vec3 vG; uniform sampler2D uF,uB; uniform float uPlain; uniform vec4 uCut; ${PAPER}
    vec3 room(vec3 d){ float s=smoothstep(.25,.42,d.y)*smoothstep(1.,.75,d.y)*smoothstep(.9,.3,abs(d.x)); float k=smoothstep(.5,.62,abs(d.x))*smoothstep(.9,.78,abs(d.x)); return vec3(.90,.97,1.)*s*1.1+vec3(.55,.82,1.)*k*.6+mix(vec3(.01,.06,.20),vec3(.12,.44,.86),d.y*.5+.5)*.6; }
    void main(){ if(vG.z<.01) discard; float cy=gl_FragCoord.y, cu=smoothstep(uCut.x,uCut.x+uCut.z,cy)*(1.-smoothstep(uCut.y-uCut.w,uCut.y,cy)); if(cu<.004) discard;
      if(uPlain>.5){ vec3 n=normalize(vN), v=normalize(cameraPosition-vW); float d=dot(n,normalize(vec3(-.25,.62,.74))), k=smoothstep(-.35,.92,d), t=smoothstep(.16,.72,vG.y), sp=pow(max(dot(reflect(-normalize(vec3(-.2,.8,.6)),n),v),0.),26.); float lip=smoothstep(.40,.5,max(abs(vP.x),abs(vP.y)));
        vec3 c=mix(mix(mix(vec3(.50,.68,.90),vec3(1.),k),mix(vec3(.05,.14,.50),vec3(.17,.36,.86),k)+sp*.12,uNight),mix(mix(vec3(.02,.20,.60),vec3(.09,.46,.96),k),mix(vec3(.02,.42,.52),vec3(.36,.95,.82),k),uNight)+sp*.22,t); c=mix(c,mix(mix(vec3(.86,.93,.995),vec3(.36,.56,1.),uNight),mix(vec3(.33,.66,1.),vec3(.72,1.,.92),uNight),t),lip*.55*step(.1,vP.z));
        if(vP.z>.14){ vec2 uv=vP.xy+.5; float L=floor(vG.x+.5), a=texture2D(uB,vec2((mod(L,8.)+uv.x)/8.,1.-(floor(L/8.)+1.-uv.y)/4.)).a; c=mix(c,mix(mix(vec3(.03,.11,.27),vec3(1.),smoothstep(.5,.62,t)),mix(vec3(.96,.985,1.),vec3(.01,.10,.24),smoothstep(.5,.62,t)),uNight),a); }
        gl_FragColor=vec4(mix(PAPER,c,vG.z*cu*(1.+min(vG.y,0.))),1.); return; }
      vec3 n=normalize(vN), v=normalize(cameraPosition-vW); vec2 s=vC.xy/vC.w*.5+.5;
      float f=pow(1.-max(dot(n,v),0.),3.); vec3 c=texture2D(uF,s-n.xy*.16-vP.xy*.05,1.5).rgb; c=c*vec3(.40,.66,.92)+vec3(.012,.075,.20);
      c+=vec3(.35,.68,1.)*smoothstep(.36,.5,max(abs(vP.x),abs(vP.y)))*.30; c=mix(c,room(reflect(-v,n)),.16+.7*f);
      c=mix(c,c*.35+vec3(.16,.50,.86),smoothstep(0.,.45,vG.y)); c=mix(c,vec3(.89,.96,1.)*(.88+.2*n.y+.1*n.z),smoothstep(.45,.9,vG.y));
      if(vP.z>.14){ vec2 uv=vP.xy+.5; float L=floor(vG.x+.5); float a=texture2D(uB,vec2((mod(L,8.)+uv.x)/8.,1.-(floor(L/8.)+1.-uv.y)/4.)).a; c=mix(c,mix(vec3(.90,.965,1.),vec3(.02,.13,.36),smoothstep(.42,.55,vG.y)),a); }
      gl_FragColor=vec4(mix(texture2D(uF,s).rgb,c,vG.z*cu),1.); }` }), N);
  swarm.frustumCulled = false; const swarmS = new Scene(), swarmG = new Group(); swarmG.add(swarm); swarmS.add(swarmG);
  /* a touch of the same ice on one corner of each tile in the closing ribbons: three cuts, shared out in turn */
  const bitU = { ...rimeU, uG: { value: 0 }, uShow: { value: 1 }, uCut: su.uCut }, bitM = new ShaderMaterial({ uniforms: bitU, transparent: true, side: 2, vertexShader: rimeM.vertexShader.replace(/modelMatrix/g, '(modelMatrix*instanceMatrix)'), fragmentShader: rimeM.fragmentShader.replace('void main(){', 'uniform vec4 uCut; void main(){ float cy=gl_FragCoord.y, cu=smoothstep(uCut.x,uCut.x+uCut.z,cy)*(1.-smoothstep(uCut.y-uCut.w,uCut.y,cy)); if(cu<.004) discard;').replace('vec4(c,uShow)', 'vec4(c,uShow*cu)') });
  const bits = [3, 4, 9].map((n) => { const m = new InstancedMesh(rime(n, true), bitM, 44); m.frustumCulled = false; m.renderOrder = 1; swarmG.add(m); return m; });
  let clear = 2.6, drift = 0, known = 0, guess = 0; const RACK = [...'FROSTED'].map((c) => c.charCodeAt(0) - 65), spin = new Int8Array(7); const sp = { x: 0, y: 0 }; const FA = new Float32Array(9), o3 = new Object3D(); let hw = 7; const hh = VH / 2;
  // the dictionary: whole words dealt into rows that recede like a field. Rows are longer than the view, so tiles only ever wrap out of sight
  const page = { at: new Float32Array(N * 2), rows: [], fit() {
    const tall = hw < 3.4, sz = hw * (tall ? 0.26 : 0.092), gap = sz * 1.07, step = tall ? 0.11 : 0.24; this.sz = sz; this.gap = gap; this.rows = []; this.at.fill(-1); let i = 0, y = -hh + (sz / 0.8) * 0.62;
    for (let r = 0; r < 12 && i < N; r++) { const q = 0.8 + r * step, need = (2 * hw * q) / gap + 4, from = i; let len = 0; while (i < N && len < need) { const n = info[i][2]; for (let l = 0; l < n && i < N; l++, i++) { this.at[i * 2] = r; this.at[i * 2 + 1] = len + l; } len += n + 0.7; } if (len < need) { for (let k = from; k < N; k++) this.at[k * 2] = -1; break; } this.rows.push({ q, len, y: y * q, light: 1 - ss(-0.55, 0.35, y) }); y += (sz / q) * 0.56 + (sz / (q + step)) * 0.56; } } };
  // each scene writes: x y z, turn x y z, size, light, visible
  function form(k, i, T, left, o) {
    const [w, l, len, sl] = info[i], tall = hw < 3.4; o.fill(0);
    if (k === 0) { // the dictionary, being read: rows drift past each other while a light runs along the words
      const r = page.at[i * 2]; if (r < 0) { o[1] = -7; o[2] = -4; return; } const R0 = page.rows[r], L = R0.len, x = ((((page.at[i * 2 + 1] + drift * (r % 2 ? -0.55 : 0.55) + r * 3.3) % L) + L) % L) - L / 2;
      o[0] = x * page.gap; o[1] = R0.y; o[2] = 10 - R0.q * 10; o[3] = -0.16 + Math.sin(T * 0.6 + x * 0.3 + r) * 0.04; o[4] = Math.sin(T * 0.5 + x * 0.25 + r * 2) * 0.06; o[6] = page.sz; o[7] = Math.pow(Math.max(0, Math.sin(x * 0.17 - T * 0.75 + r * 1.9)), 14) * 0.95; o[8] = R0.light * (1 - r * 0.05);
    } else if (k === 1) { // the live copy in front, six frozen ones behind it
      if (i > 48) { const a = rnd(i, 4) * 6.28; o[0] = Math.cos(a) * hw * 2.6; o[1] = Math.sin(a) * hh * 2.6; o[2] = 2; o[6] = 0.3; return; }
      const r = Math.floor(i / 7), c = (i % 7) - 3, live = r === 0, z = live ? 1.6 : 0.2 - r * 2.1, q = (10 - z) / 10, sz = Math.min(1.22, (hw * 2 * 0.84) / 7.6);
      o[0] = c * sz * 1.09; o[1] = (-2.85 + (live ? 0 : 0.62) + r * (tall ? 0.40 : 0.44)) * q; o[2] = z; o[6] = sz; o[8] = live ? 1 : 1 - r * 0.115;
      if (live) { o[1] += Math.sin(T * 2.4 - c * 0.7) * 0.10; o[3] = Math.sin(T * 1.8 - c * 0.7) * 0.16; o[4] = Math.sin(T * 1.3 + c) * 0.18; o[7] = 0.92; }
    } else if (k === 2) { // 32 futures in a tidy grid. Each lights up as it is weighed, then the best one steps forward
      if (i > 127) { o[1] = -7; o[2] = -2; return; }
      const b = i >> 2, n = tall ? 4 : 8, rows = 32 / n, sz = (hw * 1.6) / (n * 5.25), t = reduced ? 5.5 : T % 7.5, best = b === [18, 11, 21, 12][Math.floor(T / 7.5) % 4], win = ss(3.5, 4.2, t) * (1 - ss(6.7, 7.3, t)), z = best ? win * 1.5 : 0, c = (b % n) - (n - 1) / 2, rr = Math.floor(b / n) - (rows - 1) / 2, big = best ? 1 + win * 0.42 : 1;
      o[0] = c * sz * 5.25 + ((i & 3) - 1.5) * sz * 1.07 * big; o[1] = (tall ? -1.3 : -1.55) - rr * sz * (tall ? 2.35 : 2.2); o[2] = z; o[0] *= (10 - z) / 10; o[1] *= (10 - z) / 10; o[3] = -0.12; o[4] = Math.sin(T * 0.7 + b) * 0.06; o[6] = sz * big;
      o[7] = best && win > 0.02 ? win : win > 0.02 ? -0.62 * win : Math.max(0, 1 - Math.abs(t * 11 - 1.5 - b) / 1.6) * 0.6; o[8] = 1;
    } else if (k === 3) { // seven tiles are your rack, the other 86 the bag. The bag empties, the guess sharpens, then it knows
      const sz = Math.min(1.24, (hw * (tall ? 1.4 : 1.5)) / 7.5) * (1 + 0.2 * known); if (i < 7) { const open = guess, sure = ss(i * 0.09, i * 0.09 + 0.4, known); o[0] = (i - 3) * sz * 1.07; o[1] = -2.44 + known * 0.68 + Math.sin(T * 0.9 + i * 0.6) * 0.03; o[2] = 0.3; o[3] = -0.10; o[4] = Math.PI * (1 - ss(i * 0.07, i * 0.07 + 0.55, open)) + (1 - sure) * open * Math.sin(T * 3 + i * 1.7) * 0.16; o[6] = sz; o[7] = open * 0.30 + sure * 0.66; o[8] = 1; return; }
      if (i > 92) { o[1] = -7; o[2] = -2; return; } const cols2 = tall ? 12 : 29, cell2 = (hw * (tall ? 1.6 : 1.5)) / cols2, rows2 = Math.ceil(86 / cols2), j = i - 7, cc = tall ? j % cols2 : Math.floor(j / rows2), rr = tall ? Math.floor(j / cols2) : j % rows2, away = tall ? j : Math.abs(cc - (cols2 - 1) / 2) * rows2 * 2 + rr, gone2 = ss(-3, 3, away + 3.5 - left * 1.076);
      o[0] = (cc - (cols2 - 1) / 2) * cell2; o[1] = -0.42 + ((rows2 - 1) / 2 - rr) * cell2 - gone2 * 0.7 + Math.sin(T * 0.8 + cc * 0.45) * 0.03; o[4] = Math.PI; o[3] = 0.1; o[6] = cell2 * 0.88 * (1 - gone2); o[7] = 0; o[8] = gone2 > 0.98 ? 0 : 1; return;
    } else { // two ribbons of words, crossing the closing scene in opposite directions
      const per = tall ? 46 : 66, lane = i < per ? 0 : i < per * 2 ? 1 : 2; if (lane === 2) { o[1] = -8; return; }
      const sz = (tall ? 0.52 : 0.92) * (lane ? 0.72 : 1), base = info[lane ? per : 0][3], L = (info[per * (lane + 1) - 1][3] - base + 2) * sz * 1.07, p = (sl - base) * sz * 1.07 + (lane ? T * 0.42 : -T * 0.55), x = ((((p % L) + L) % L) - L / 2);
      const ph = (x / hw) * 1.9; o[0] = x; o[2] = lane ? -1.2 : Math.cos(ph) * 0.9; const sway = tall ? 0.16 : 0.26, far = clear + sway + sz * (lane ? 0.51 : 0.88); /* measured from the words on the page, so a ribbon can never reach them */ o[1] = (lane ? far + Math.sin(ph + 0.8) * sway : -far + Math.sin(ph) * sway) * (10 - o[2]) / 10; o[5] = Math.cos(ph + (lane ? 0.8 : 0)) * (1.9 / hw) * sway; o[3] = Math.sin(x * 0.7 + T) * 0.12; o[4] = Math.cos(x * 0.6 + T * 0.8) * 0.16; o[6] = sz; o[8] = 1; o[7] = 0;
    }
  }
  // each section owns one scene. It is drawn in the section's place on the page, so it scrolls exactly as the text does
  function drawSwarm({ k, top, y0, y1, vis = 1, st = 0 }, T, left, dt) {
    su.uPlain.value = k < 4 ? 1 : 0; bits.forEach((m) => { m.visible = k === 4; m.instanceMatrix.needsUpdate = k === 4; }); if (k === 4) { bitU.uG.value = reduced ? 99 : bitU.uG.value + (top < H * 0.5 ? dt : 0); bitU.uShow.value = vis; }
    if (k === 0) drift += reduced ? 0 : dt;
    if (k === 3) { const r = reduced ? 1 : 1 - Math.exp(-dt * 3); guess += ((left < 15 ? 1 : 0) - guess) * r; known += ((left < 1 ? 1 : 0) - known) * r; if (guess < 0.002) guess = 0; for (let i = 0; i < 7; i++) spin[i] = known > 0.12 + i * 0.09 || reduced ? RACK[i] : shuffled[(i * 13 + Math.floor(T * 2.6 + i * 0.37)) % 98] % 26; }
    for (let i = 0; i < N; i++) { form(k, i, k === 2 ? st : T, left, FA); o3.position.set(FA[0], FA[1], FA[2]); o3.rotation.set(FA[3], FA[4], FA[5], 'ZYX'); o3.scale.setScalar(FA[8] < 0.01 ? 0 : Math.max(0.0001, FA[6] * (0.86 + 0.14 * vis))); o3.updateMatrix(); swarm.setMatrixAt(i, o3.matrix); if (k === 4 && i < 132) bits[i % 3].setMatrixAt(i / 3 | 0, o3.matrix); aL.array[i] = k === 3 && i < 7 ? spin[i] : LET[k][i]; aG.array[i * 2] = FA[7]; aG.array[i * 2 + 1] = FA[8] * vis; }
    swarm.instanceMatrix.needsUpdate = aL.needsUpdate = aG.needsUpdate = true; su.uCut.value.set((H + PAD - y1) * dpr, (H + PAD - y0) * dpr, 1, 1); camB.setViewOffset(W, H, 0, -top - PAD, W, FH); swarmG.rotation.set(-sp.y * 0.012, sp.x * 0.022, 0); R.clearDepth(); R.render(swarmS, camB); camB.setViewOffset(W, H, 0, -PAD, W, FH);
  }

  /* what it listened to: one board, and the tiles a word looked back at. Recorded from the model while it replayed the match on this page.
     looks.json: the network's own attention (averaged over its heads and over the tiles played), traced back through all 8 passes to the board as it stood
     before the move. s: [square, share of attention] for every tile then on the board. a: [tile played, tile listened to, share] for the 8 biggest shares. */
  const plays = Object.keys(looks).map(Number).filter((t) => t !== 7 && t !== 19).sort((p, q) => p - q), PB = Math.max(0, plays.indexOf(16)), NA = 8, DROP = 1.1, EACH = 0.26, HOLD = 8.2;
  const bg2 = sgeo.clone(), bL = new InstancedBufferAttribute(new Float32Array(225), 1), bG = new InstancedBufferAttribute(new Float32Array(450), 2); bg2.setAttribute('aL', bL); bg2.setAttribute('aG', bG);
  const men = new InstancedMesh(bg2, swarm.material, 225), nu = { uNight: nt_, uCut: su.uCut, uS: { value: 1 } }, CUT = 'uniform float uNight; uniform vec4 uCut; float cut(){ float y=gl_FragCoord.y; return smoothstep(uCut.x,uCut.x+uCut.z,y)*(1.-smoothstep(uCut.y-uCut.w,uCut.y,y)); }';
  const floorM = new Mesh(new PlaneGeometry(15.5, 15.5), new ShaderMaterial({ uniforms: nu, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; varying vec2 vP; ${CUT} float box(vec2 p,float h,float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
    void main(){ float d=box(vP,7.72,.3), w=fwidth(d), a=1.-smoothstep(-w,w,d); vec2 c=floor(vP+.5), k=abs(c); float e=box(vP-c,.45,.12), we=fwidth(e), cell=(1.-smoothstep(-we,we,e))*step(max(k.x,k.y),7.1); float hot=(k.x==k.y&&k.x>2.5)||(max(k.x,k.y)==7.&&min(k.x,k.y)==0.)?1.:0.; vec3 col=mix(mix(vec3(1.),mix(vec3(.898,.945,.992),vec3(.735,.865,.985),hot),cell),mix(vec3(.05,.15,.47),mix(vec3(.04,.115,.385),vec3(.09,.27,.68),hot),cell),uNight); gl_FragColor=vec4(col,a*cut()); }` }));
  const ag = new PlaneGeometry(1, 1, 48, 1), aA = new InstancedBufferAttribute(new Float32Array(NA * 4), 4), aB = new InstancedBufferAttribute(new Float32Array(NA * 2), 2); ag.setAttribute('aA', aA); ag.setAttribute('aB', aB);
  const au = { uNight: nt_, uP: { value: 0 }, uT: { value: 0 }, uAl: { value: 0 }, uHov: { value: -1 }, uRes: { value: new Vector2(1, 1) }, uPx: { value: 1 }, uCut: su.uCut };
  const arcs = new InstancedMesh(ag, new ShaderMaterial({ uniforms: au, transparent: true, depthTest: false, depthWrite: false, side: 2, vertexShader: `attribute vec4 aA; attribute vec2 aB; uniform vec2 uRes; uniform float uPx; varying float vT,vE,vW,vK,vHalf; vec3 on(float t){ vec2 p=mix(aA.xy,aA.zw,t); float d=length(aA.zw-aA.xy); return vec3(p,.42+4.*t*(1.-t)*(.55+.34*d)); }
    void main(){ float t=position.x+.5; mat4 m=projectionMatrix*modelViewMatrix; vec4 P=m*vec4(on(t),1.), Q=m*vec4(on(t+.01),1.); vec2 d=normalize((Q.xy/Q.w-P.xy/P.w)*uRes+vec2(1e-5,0.)); vHalf=(1.2+2.3*aB.x)*uPx; vE=position.y*2.*(vHalf*4.); P.xy+=vec2(-d.y,d.x)*vE/uRes*P.w; vT=t; vW=aB.x; vK=aB.y; gl_Position=aB.x>0.?P:vec4(2.,2.,2.,1.); }`,
    fragmentShader: `precision highp float; varying float vT,vE,vW,vK,vHalf; uniform float uP,uT,uAl,uHov,uPx; ${CUT} void main(){ float p=clamp((uP-vK*${EACH})/.8,0.,1.); p=1.-pow(1.-p,3.); if(vT>p) discard; float e=abs(vE), core=1.-smoothstep(vHalf-uPx*.6,vHalf+uPx*.6,e), halo=exp(-e*e/(vHalf*vHalf*3.))*.16; float g=fract(uT*.42+vK*.13), pulse=exp(-pow((1.-vT-g)*9.,2.))*step(.999,p), tip=exp(-pow((vT-p)*14.,2.))*step(p,.998);
      float hush=uHov<-.5||abs(uHov-vK)<.5?1.:.16; vec3 c=mix(mix(vec3(.10,.47,.95),vec3(.02,.20,.62),clamp(pulse+tip,0.,1.)),mix(vec3(.28,.93,.80),vec3(.92,1.,.97),clamp(pulse+tip,0.,1.)),uNight); gl_FragColor=vec4(c,clamp(core*(.62+.38*vW+pulse)+halo*(1.+pulse+tip),0.,1.)*uAl*hush*cut()*smoothstep(0.,.11,vT)*smoothstep(1.,.89,vT)); }` }), NA); // they lift off beside the letters, never across them
  men.frustumCulled = arcs.frustumCulled = floorM.frustumCulled = false; men.renderOrder = 1; arcs.renderOrder = 2; const netS = new Scene(), netG = new Group(); netG.add(floorM, men, arcs); netS.add(netG);
  const size = new Float32Array(225), light = new Float32Array(225), face = new Int8Array(225).fill(-1), born = new Float32Array(225), listen = new Float32Array(225), want = new Int8Array(225); let nt = 0, shown = -1, cur = null, fx = 7, fy = 7, fs2 = 0;
  const tip = { on: false, x: 0, y: 0, v: 0 }, nv = new Vector3();
  function setPlay(n) {
    const t = plays[(PB + n) % plays.length], g = looks[t]; want.fill(-1); born.fill(-1); listen.fill(-1); game.turns.forEach((q, i) => i < t && q.t.forEach(([r, c, l]) => (want[r * 15 + c] = l.toUpperCase().charCodeAt(0) - 65))); g.s.forEach(([i, v]) => (listen[i] = v));
    const mine = [...game.turns[t].t].sort((p, q) => p[0] - q[0] || p[1] - q[1]); mine.forEach(([r, c, l], k) => { want[r * 15 + c] = l.toUpperCase().charCodeAt(0) - 65; born[r * 15 + c] = k; }); const X = (i) => (i % 15) - 7, Y = (i) => 7 - Math.floor(i / 15), top = g.a[0][2];
    for (let k = 0; k < NA; k++) { const q = g.a[k]; aA.array.set(q ? [X(q[0]), Y(q[0]), X(q[1]), Y(q[1])] : [0, 0, 0, 0], k * 4); aB.array.set([q ? Math.max(0.08, q[2] / top) : 0, k], k * 2); } aA.needsUpdate = aB.needsUpdate = true;
    const s0 = g.a[0][1], from = game.turns.find((q, i) => i < t && q.t.some(([r, c]) => r * 15 + c === s0)); // the play that put down the tile it listened to hardest
    const cells = [...mine.map(([r, c]) => r * 15 + c), ...g.a.map((q) => q[1])], xs = cells.map((i) => i % 15), ys = cells.map((i) => Math.floor(i / 15)), lo = (v) => Math.min(...v), hi = (v) => Math.max(...v);
    cur = { t, n, word: from.w, a: g.a, k: mine.length, x: ((lo(xs) + hi(xs)) / 2) * 0.72 + 7 * 0.28, y: (lo(ys) + hi(ys)) / 2, cols: hi(xs) - lo(xs) + 1, rows: hi(ys) - lo(ys) + 1 };
  }
  function drawNet({ rect, from, to }, dt) {
    su.uPlain.value = 1;
    if (!tip.on) nt += dt; const n = Math.floor(nt / HOLD), f = reduced ? 6 : nt - n * HOLD; if (n !== shown) { shown = n; setPlay(n); }
    const tall = hw < 3.4, room = ((to - from) / H) * VH, lean = tall ? 0.80 : 0.92, cs = Math.cos(lean), S = Math.min(tall ? 0.5 : 1.0, (hw * (tall ? 1.7 : 1.5)) / (cur.cols + 0.6), (room * 0.74) / ((cur.rows + 1.4) * cs)), e = fs2 ? 1 - Math.exp(-dt * 3.2) : 1; fx += (cur.x - fx) * e; fy += (cur.y - fy) * e; fs2 += (S - fs2) * e;
    netG.scale.setScalar(fs2); netG.rotation.set(-lean + sp.y * 0.03, 0, (tall ? 0.10 : 0.20) + sp.x * 0.04 + (reduced ? 0 : Math.sin(nt * 0.23) * 0.03), 'XYZ'); nv.set(-(fx - 7), -(7 - fy), 0).multiplyScalar(fs2).applyEuler(netG.rotation); netG.position.set(nv.x, nv.y + (0.5 - ((from + to) / 2 - rect.top) / H) * VH - room * 0.01, nv.z);
    const P = f - DROP - 0.2, out = ss(HOLD - 0.5, HOLD, f), quick = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < 225; i++) {
      const isNew = born[i] >= 0, age = isNew ? ss(0, 1, (f - 0.35 - born[i] * 0.09) / 0.55) : 1; if (want[i] >= 0 && face[i] !== want[i]) { if (size[i] < 0.03) face[i] = want[i]; } const goal = want[i] >= 0 && face[i] === want[i] ? 1 : 0; size[i] += (goal - size[i]) * quick; if (size[i] < 0.004) size[i] = 0; if (isNew && age <= 0) size[i] = 0;
      let glow = isNew ? 1 : -0.36 * ss(0, 0.8, P) * (1 - out), up = isNew ? (1 - age) * 3.2 : 0; if (!isNew) for (let k = 0; k < cur.a.length; k++) if (cur.a[k][1] === i) { const hit = ss(0.55, 0.95, P - k * EACH) * (1 - out); glow = Math.max(glow, hit * 0.40); up = Math.max(up, hit * 0.22); }
      light[i] += (glow - light[i]) * (isNew ? 1 : quick); const r = Math.floor(i / 15), c = i % 15; o3.position.set(c - 7, 7 - r, 0.17 + up); o3.rotation.set(isNew ? (1 - age) * -0.9 : 0, 0, 0); o3.scale.setScalar(isNew ? 0.93 * Math.min(1, age * 3) * (goal ? 1 : 0) : size[i] * 0.93); if (isNew) { face[i] = want[i]; size[i] = age > 0 ? 1 : 0; } o3.updateMatrix(); men.setMatrixAt(i, o3.matrix); bL.array[i] = Math.max(0, face[i]); bG.array[i * 2] = light[i]; bG.array[i * 2 + 1] = size[i] > 0 ? 1 : 0;
    }
    men.instanceMatrix.needsUpdate = bL.needsUpdate = bG.needsUpdate = true; su.uCut.value.set((H + PAD - to) * dpr, (H + PAD - from) * dpr, 46 * dpr, 74 * dpr);
    au.uP.value = P; au.uT.value = reduced ? 0 : nt; au.uAl.value = 1 - out; au.uRes.value.set(R.domElement.width / 2, R.domElement.height / 2); au.uPx.value = dpr;
    camB.setViewOffset(W, H, 0, -rect.top - PAD, W, FH); netG.updateMatrixWorld(); let best = -1, bd = 1e9;
    if (ptr.on && P > 2.6 && out === 0) for (let i = 0; i < 225; i++) if (listen[i] > 0.004) { nv.set((i % 15) - 7, 7 - Math.floor(i / 15), 0.4).applyMatrix4(netG.matrixWorld).project(camB); const x = ((nv.x + 1) * W) / 2, y = ((1 - nv.y) * FH) / 2 - PAD, d = Math.hypot(x - ((ptr.x + 1) * W) / 2, y - ((1 - ptr.y) * H) / 2); if (d < bd && d < (fs2 / VH) * H * 0.55 && y > from && y < to) { bd = d; best = i; tip.x = x; tip.y = y; tip.v = listen[i]; } }
    tip.on = best >= 0; const which = tip.on ? cur.a.findIndex((q) => q[1] === best) : -1; au.uHov.value = which;
    R.clearDepth(); R.render(netS, camB); camB.setViewOffset(W, H, 0, -PAD, W, FH); return P > 0.5 ? cur : { t: cur.t, word: '' };
  }

  /* Kelvin */
  const ku = { uF: { value: rt.texture }, uL: { value: new Vector3(0.5, 0.8, 1) }, uFlash: { value: 0 } };
  const iceMat = iceSkin(ku), eyeMat = eyeGlow();
  const { man, head, eyes } = buildKelvin(iceMat, eyeMat), kelS = new Scene(), kelG = new Group(); kelG.add(man); kelS.add(kelG);
  const halo = new Mesh(new PlaneGeometry(1.7, 0.9), new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uG: { value: 1 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vU; uniform float uG; void main(){ vec2 p=(vU-.5)*2.; float a=exp(-dot(p*vec2(1.6,3.2),p*vec2(1.6,3.2))*1.4)*smoothstep(1.,.6,length(p)); gl_FragColor=vec4(.55,.84,1.,a*.55*uG); }' })), halos = [halo, halo.clone()];
  halos.forEach((h, i) => { h.position.set((i ? 1 : -1) * 0.40, 0.245, 1.12); h.rotation.z = (i ? 1 : -1) * 0.24; h.renderOrder = 5; head.add(h); });
  const title = ['Kelvin'].map((w) => { const c = document.createElement('canvas'); c.width = 2048; c.height = 640; const t = new CanvasTexture(c); t.anisotropy = 8; return { c, t, w }; });
  const banner = new Mesh(new PlaneGeometry(3.2, 1), new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: title[0].t } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vU; uniform sampler2D uA; void main(){ gl_FragColor=vec4(mix(vec3(.80,.92,1.),vec3(1.),vU.y),texture2D(uA,vU).a); }' })); banner.position.z = -2.4; kelS.add(banner);
  let lookX = 0, lookY = 0, velX = 0, velY = 0, gaze = 0;
  function drawKelvin({ rect }, T, dt) {
    const tall = hw < 3.4, y = (0.5 - (rect.top + rect.height / 2) / H) * VH, z = tall ? 0.74 : 1.28, by = tall ? 0.25 : -1.0;
    man.scale.setScalar(z); man.position.y = by + Math.sin(T * 0.8) * 0.03; kelG.position.y = y;
    // where the cursor really is, measured from his face, as if it hovered a little in front of him
    const see = ptr.on > 0, wx = see ? ptr.x * hw : Math.sin(T * 0.5) * hw * 0.45, wy = see ? ptr.y * VH / 2 - (y + by + 0.25 * z) : Math.sin(T * 0.37) * 0.6, far = tall ? 2.6 : 5.2;
    // his face always stays towards you: a small, soft-limited turn that eases in and out, with barely any nod
    const ax = Math.atan2(wx, far), ay = Math.atan2(-wy, far), yaw = Math.tanh(ax * 0.9) * 0.17, pit = Math.tanh(ay) * (ay > 0 ? 0.07 : 0.11), eG = reduced ? 1 : 1 - Math.exp(-dt * 14);
    const st = Math.min(dt, 1 / 30), w = 5.2; if (reduced) { lookX = yaw; lookY = pit; } else { velX += (w * w * (yaw - lookX) - 2 * w * velX) * st; lookX += velX * st; velY += (w * w * (pit - lookY) - 2 * w * velY) * st; lookY += velY * st; }
    head.rotation.set(lookY, lookX, 0); man.rotation.set(0, lookX * 0.12, 0);
    // the eyes get there first, then the head catches up
    gaze += (Math.tanh(ax * 1.6) * 0.17 - gaze) * eG; eyeMat.uniforms.uG.value = gaze;
    const b = T % 5.3, blink = b < 0.16 ? Math.abs(b - 0.08) / 0.08 : 1, wide = 1; eyes.forEach((m) => (m.scale.y = Math.max(0.06, blink) * wide)); halos.forEach((h) => (h.material.uniforms.uG.value = blink * wide));
    ku.uL.value.set(0.7 + sp.x * 2, 1.2 + sp.y * 1.2, 1.2); 
    const bw = hw * 2 * (tall ? 1.02 : 0.80) * 1.24; banner.scale.set(bw / 3.2, bw / 3.2, 1); banner.position.y = y * 1.24 + (tall ? 2.55 : 0.85); R.clearDepth(); // only ever inside his own window
    R.setScissor(0, H + PAD - rect.bottom - 2, W, rect.bottom - rect.top + 4); R.setScissorTest(true); R.render(kelS, camB); R.setScissorTest(false);
  }

  const off = (r) => !r || r.bottom <= -PAD || r.top >= H + PAD;
  function lettersIn() { // redrawn once the real font is in
    x.clearRect(0, 0, ac.width, ac.height); WORD.forEach(([l, v], i) => { x.textAlign = 'center'; x.font = `560 ${S * 0.6}px "Mona Sans Variable"`; x.fillText(l, S * (i + 0.47), S * 0.70); x.textAlign = 'right'; x.font = `560 ${S * 0.15}px "Mona Sans Variable"`; x.fillText(v, S * (i + 0.87), S * 0.86); }); uA.needsUpdate = true;
    const q = ab.getContext('2d'); q.setTransform(2, 0, 0, 2, 0, 0); q.clearRect(0, 0, 1024, 512); q.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { const X = (i % 8) * 128, Y = Math.floor(i / 8) * 128; q.textAlign = 'center'; q.font = '620 78px "Mona Sans Variable"'; q.fillText(String.fromCharCode(65 + i), X + 61, Y + 90); q.textAlign = 'right'; q.font = '620 22px "Mona Sans Variable"'; q.fillText(PTS[i], X + 113, Y + 112); } uB.needsUpdate = true;
    title.forEach(({ c, t, w }) => { const g = c.getContext('2d'); g.clearRect(0, 0, 2048, 640); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '500 400px "Mona Sans Variable"'; g.letterSpacing = '-22px'; const k = 1960 / g.measureText(w).width; g.font = `500 ${Math.min(620, 400 * k)}px "Mona Sans Variable"`; g.letterSpacing = -22 * Math.min(1.55, k) + 'px'; g.fillText(w, 1010, 520); t.needsUpdate = true; });
  }
  lettersIn();
  // compile off the main thread, then draw once unseen, so the opening never stutters
  const prepare = () => Promise.all([[field.s, o2], [show.s, o2], [scene, cam]].map(([q, c]) => R.compileAsync(q, c)));
  let warm = false, primed = false; const warmUp = () => Promise.all([[swarmS, camB], [netS, camB], [kelS, camB]].map(([q, c]) => R.compileAsync(q, c))).then(() => { warm = true; }, () => { warm = true; });
  function render({ ice, t, dt, intro, scroll, vel, plain, band, rackY, rackH, story, net, kelvin, closing }) {
    const T = reduced ? 3 : t, ease = 1 - Math.exp(-dt * 3.5); sp.x += (ptr.x * ptr.on - sp.x) * ease; sp.y += (ptr.y * ptr.on - sp.y) * ease; field.u.uT.value = T; field.u.uVel.value = vel; field.u.uScroll.value = scroll; show.u.uT.value = T; show.u.uPlain.value = plain; show.u.uDeep.value = band[2]; show.u.uBand.value.set((H + PAD - band[1]) * dpr, (H + PAD - band[0]) * dpr);
    if (warm && !primed) { primed = true; R.setScissor(0, 0, 1, 1); R.setScissorTest(true); [swarmS, netS, kelS].forEach((q) => R.render(q, camB)); R.setScissorTest(false); } // first use of each scene happens here, under the hero, not mid-scroll
    if (plain) { R.setClearColor(nt_.value ? '#061551' : '#eef6ff', 1); R.clear(); }
    if (ice) { // the ice is drawn only where there is a window onto it
      R.setRenderTarget(rt); R.render(field.s, o2); R.setRenderTarget(null);
      if (plain) { R.setScissor(0, Math.max(0, H + PAD - band[1]), W, Math.max(0, band[1] - band[0])); R.setScissorTest(true); } R.render(show.s, o2); R.setScissorTest(false);
    }
    const vw = unit * W / H, size = (rackH / H) * unit, gap = size * 1.09;
    let any = false; rimeU.uG.value = intro;
    tiles.forEach((m, i) => {
      const e = out((intro - i * 0.07) / 1.3), k = i - 3, y = (0.5 - rackY) * unit;
      m.position.set(k * gap, y - (1 - e) * unit * 0.28 + Math.sin(T * 0.7 + i * 0.8) * size * 0.012, 0); m.scale.setScalar(size);
      v3.set(ptr.x * vw / 2, ptr.y * unit / 2, 0); const dx = (v3.x - m.position.x) / size, dy = (v3.y - m.position.y) / size, near = Math.exp(-(dx * dx + dy * dy) * 0.22) * ptr.on;
      const gx = -dy * near * 0.34 + (1 - e) * 1.1 + Math.sin(T * 0.5 + i) * 0.03 - 0.05, gy = dx * near * 0.34 + Math.sin(T * 0.42 + i * 0.9) * 0.07 - k * 0.018, r = 1 - Math.exp(-dt * 7);
      m.material.uniforms.uT.value = T; m.userData.rx += (gx - m.userData.rx) * r; m.userData.ry += (gy - m.userData.ry) * r; m.rotation.set(m.userData.rx, m.userData.ry, 0);
      m.material.uniforms.uShow.value = Math.min(1, e * 1.6); m.visible = e > 0 && rackY > -0.3 && rackY < 1.4; any ||= m.visible;
    });
    if (any) { R.clearDepth(); R.render(scene, cam); }
    if (!warm) return null; hw = (VH / 2) * (W / H); if (camB.aspect !== W / H) { camB.aspect = W / H; camB.updateProjectionMatrix(); page.fit(); }
    let turn = null;
    camB.setViewOffset(W, H, 0, -PAD, W, FH);
    if (story.y1 > -PAD && story.y0 < H + PAD) drawSwarm(story, T, story.left, dt); if (!off(closing.rect)) clear = (closing.half + (W < 700 ? 34 : 42)) / H * VH, drawSwarm({ k: 4, top: closing.rect.top, y0: closing.rect.top - H, y1: closing.rect.bottom + H }, T, 0, dt);
    if (!off(net.rect)) turn = drawNet(net, dt); if (!off(kelvin.rect)) drawKelvin(kelvin, T, dt);
    return turn;
  }
  // how long one full hero picture really takes on this chip, in ms. Reading a pixel back makes us wait until it is truly drawn
  const px = new Uint8Array(4), once = () => { const g = R.getContext(), a = performance.now(); render({ ice: true, t: 1, dt: 0.016, intro: 9, scroll: 0, vel: 0, plain: 0, band: [0, H, 0], rackY: 0.8, rackH: 90, story: { y0: 1e6, y1: -1e6 }, net: {}, kelvin: {}, closing: {} }); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return performance.now() - a; };
  const probe = async () => { once(); let best = 1e9, spent = 0, took = 0; for (let i = 0; i < 8 && spent < 110 && (i < 3 || took > best * 1.12); i++) { await new Promise((r) => setTimeout(r, 12)); took = once(); spent += took; best = Math.min(best, took); } return best; }; // the gaps let the opening keep moving; the best time ignores other programs getting in the way
  const setNight = (v) => { nt_.value = v ? 1 : 0; paper.value.set(...(v ? DARK : DAY)); };
  return { probe, setNight, render, resize, ptr, lettersIn, prepare, warmUp, tip, setQuality: (v) => { q01 = v; dpr = sharp(); R.setPixelRatio(dpr); resize(); }, get h() { return H; }, get dpr() { return dpr; }, get pad() { return PAD; } };
}
