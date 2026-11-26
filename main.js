import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ───────────────────────── setup ─────────────────────────
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.has('capture');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches && !CAPTURE;
const MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches && !CAPTURE;
if (CAPTURE) document.body.classList.add('capture');
const TEAL = new THREE.Color('#12b5a0'), GOLD = new THREE.Color('#f2b544'), HI = new THREE.Color('#FFE29A'), RED = new THREE.Color('#FF6B6B');
const L = 15;                                   // master loop (s); periods below divide it
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.25 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);
const labels = new CSS2DRenderer(); labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
app.appendChild(labels.domElement);

const scene = new THREE.Scene();
const bgTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  const gr = g.createRadialGradient(512, 430, 30, 512, 512, 760); gr.addColorStop(0, '#11285c'); gr.addColorStop(.38, '#0a1a3a'); gr.addColorStop(.75, '#06112a'); gr.addColorStop(1, '#030a1c');
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
scene.background = bgTex;
scene.fog = new THREE.FogExp2(0x050e26, 0.011);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.8;
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 300);
camera.position.set(0, 4, 34);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.2, 0); controls.enableDamping = true; controls.dampingFactor = 0.05;
controls.enablePan = false; controls.minDistance = 16; controls.maxDistance = 44;
controls.minPolarAngle = 0.95; controls.maxPolarAngle = 1.7;
controls.autoRotate = !REDUCED; controls.autoRotateSpeed = 0.3;

// warm gold key, cool teal rim, soft fill
scene.add(new THREE.HemisphereLight(0x8fb6ff, 0x070d1f, 0.35));
const key = new THREE.DirectionalLight(0xffd9a0, 2.2); key.position.set(7, 11, 9); scene.add(key);
const rim = new THREE.DirectionalLight(0x12b5a0, 2.0); rim.position.set(-9, 3, -8); scene.add(rim);
const rim2 = new THREE.DirectionalLight(0x5f8cff, 0.6); rim2.position.set(9, -2, -6); scene.add(rim2);
const coreLight = new THREE.PointLight(0xfff1dc, 9, 6, 2); scene.add(coreLight);

// ───────────── selective bloom (layer 1 = emissive) + finishing passes ─────────────
const BLOOM = 1; const bloomLayer = new THREE.Layers(); bloomLayer.set(BLOOM);
const glowOn = o => { o.traverse(c => c.layers.enable(BLOOM)); return o; };
const bloomComposer = new EffectComposer(renderer); bloomComposer.renderToScreen = false;
bloomComposer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.32, 0.8); bloomComposer.addPass(bloom);
const finalComposer = new EffectComposer(renderer);
finalComposer.addPass(new RenderPass(scene, camera));
const mixPass = new ShaderPass(new THREE.ShaderMaterial({
  uniforms: { baseTexture: { value: null }, bloomTexture: { value: bloomComposer.renderTarget2.texture }, uCA: { value: MOBILE ? 0 : 0.0016 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D baseTexture; uniform sampler2D bloomTexture; uniform float uCA; varying vec2 vUv;
    void main(){ vec2 d=vUv-.5; float r2=dot(d,d); vec2 o=d*uCA*r2*4.;
      vec4 b=texture2D(baseTexture,vUv); b.r=texture2D(baseTexture,vUv+o).r; b.b=texture2D(baseTexture,vUv-o).b;
      gl_FragColor=b+vec4(texture2D(bloomTexture,vUv).rgb,0.); }`
}), 'baseTexture'); mixPass.needsSwap = true; finalComposer.addPass(mixPass);
finalComposer.addPass(new OutputPass());
const finishPass = new ShaderPass(new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uGrain: { value: MOBILE ? 0 : 0.035 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT; uniform float uGrain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uT*3.17)*43758.5453); }
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec2 d=vUv-.5; d.x*=1.25; float v=smoothstep(.95,.25,length(d));
      c.rgb*=mix(.55,1.,v); c.rgb+=(h(vUv*vec2(1920.,1080.))-.5)*uGrain; gl_FragColor=c; }`
})); finalComposer.addPass(finishPass);
const darkMat = new THREE.MeshBasicMaterial({ color: 0x000000 }), darkLine = new THREE.LineBasicMaterial({ color: 0x000000 });
const stash = new Map();
function bloomPrep(on) {
  scene.traverse(o => {
    if (on) { if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return; if (bloomLayer.test(o.layers)) return;
      const m = o.material; if (m.transparent || m.transmission > 0 || o.isPoints || o.isSprite) { stash.set(o, [m, o.visible]); o.visible = false; }
      else { stash.set(o, [m, o.visible]); o.material = o.isLine ? darkLine : darkMat; } }
    else if (stash.has(o)) { const [m, v] = stash.get(o); o.material = m; o.visible = v; }
  });
  if (!on) stash.clear();
}

const label = (html, cls = 'lbl') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return new CSS2DObject(d); };
const hdr = (c, k) => c.clone().multiplyScalar(k);
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const easeIO = x => x <= 0 ? 0 : x >= 1 ? 1 : (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const bump = (dt, a = .18, d = .75) => dt < 0 ? 0 : dt < a ? ease(dt / a) : Math.exp(-(dt - a) / d);
const mod = (x, p) => ((x % p) + p) % p;
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ───────────────────────── spine ─────────────────────────
const Y0 = -6.0, Y1 = 7.0, CROWN = new THREE.Vector3(0, 7.55, 0);
const VS = `varying vec3 vN; varying vec3 vV; varying float vY; varying float vA; void main(){ vec4 w=modelMatrix*vec4(position,1.); vY=w.y; vA=atan(position.z,position.x); vN=normalize(normalMatrix*normal); vec4 mv=viewMatrix*w; vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const beamMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false, vertexShader: VS,
  fragmentShader: `uniform float uT; varying vec3 vN; varying vec3 vV; varying float vY; varying float vA;
    vec3 hsv(float h){ return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.); }
    void main(){ float f=abs(dot(vN,vV)); float core=pow(f,2.0);
      float s=vA/6.2831853*4.0 + vY*0.42 - uT*0.16;                       // 4 spiral bands twisting upward
      float band=smoothstep(.25,.85,0.5+0.5*cos(6.2831853*s));
      vec3 iri=hsv(fract(floor(s+.5)*.25 + vY*.03 - uT*.015));
      vec3 col=iri;                                         // ~50% saturation
      float amt=band*(1.-.35*smoothstep(.92,1.,f));                           // white stays dominant at the centre
      vec3 c=mix(vec3(1.,.985,.95),col,amt*.85);
      float lum=mix(.55+.9*core,.72+.2*core,amt);
      gl_FragColor=vec4(c*lum,.35+.65*core); }`
});
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, Y1 - Y0 + 0.6, 96, 1, true), beamMat);
beam.position.y = (Y0 + Y1) / 2; scene.add(beam);
const haloMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: VS,
  fragmentShader: `uniform float uT; varying vec3 vN; varying vec3 vV; varying float vY; varying float vA;
    vec3 hsv(float h){ return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.); }
    void main(){ float f=abs(dot(vN,vV)); float g=pow(f,2.4)*.17; float s=vA/6.2831853*4.+vY*.42-uT*.16;
      vec3 c=mix(vec3(.85,.95,1.),mix(vec3(1.),hsv(fract(floor(s+.5)*.25+vY*.03-uT*.015)),.35),.5+.5*cos(6.2831853*s));
      gl_FragColor=vec4(c*g,g); }`
});
const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, Y1 - Y0 + 0.4, 64, 1, true), haloMat);
halo.position.y = beam.position.y; scene.add(halo);

const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xf0b04a, metalness: 1, roughness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 1.25, emissive: 0x2a1704, emissiveIntensity: 0.4 });
const discMat = new THREE.MeshStandardMaterial({ color: 0x06202c, emissive: TEAL, emissiveIntensity: 0.55, metalness: .2, roughness: .35 });
const prof = []; { const R = 0.54, r = 0.2, h = 0.17, b = 0.07, n = 6;
  prof.push(new THREE.Vector2(r, -h));
  for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + k / n * Math.PI / 2; prof.push(new THREE.Vector2(R - b + Math.cos(a) * b, -h + b + Math.sin(a) * b)); }
  for (let k = 0; k <= n; k++) { const a = k / n * Math.PI / 2; prof.push(new THREE.Vector2(R - b + Math.cos(a) * b, h - b + Math.sin(a) * b)); }
  prof.push(new THREE.Vector2(r, h)); }
const bodyGeo = new THREE.LatheGeometry(prof, 64);
const wingGeo = new THREE.CapsuleGeometry(0.068, 0.6, 8, 16); wingGeo.rotateZ(Math.PI / 2);
const spinGeo = new THREE.ConeGeometry(0.085, 0.42, 16); spinGeo.rotateX(Math.PI / 2);
const discGeo = new THREE.TorusGeometry(0.4, 0.03, 12, 64); discGeo.rotateX(Math.PI / 2);
const NV = 15, VSTEP = (Y1 - Y0 - 1.3) / (NV - 1); const verts = [];
for (let i = 0; i < NV; i++) {
  const y = Y0 + 0.75 + i * VSTEP, g = new THREE.Group(); g.position.y = y; g.rotation.y = i * 0.21;
  g.scale.setScalar(0.82 + 0.24 * Math.sin(Math.PI * (1 - i / (NV - 1)) * 0.9));
  g.add(new THREE.Mesh(bodyGeo, goldMat));
  for (const sg of [-1, 1]) { const w = new THREE.Mesh(wingGeo, goldMat); w.position.set(sg * 0.8, 0.04, -0.12); w.rotation.y = sg * 0.35; w.rotation.z = sg * -0.18; g.add(w); }
  const sp = new THREE.Mesh(spinGeo, goldMat); sp.position.set(0, -0.05, -0.64); sp.rotation.x = 0.5; g.add(sp);
  scene.add(g); verts.push({ g, y, s: g.scale.x });
  if (i < NV - 1) { const d = glowOn(new THREE.Mesh(discGeo, discMat)); d.position.y = y + VSTEP / 2; scene.add(d); }
}

// crown (Ascend)
const crown = new THREE.Group(); crown.position.copy(CROWN); scene.add(crown);
const crownCoreMat = new THREE.MeshBasicMaterial({ color: hdr(HI, 2), toneMapped: false });
const crownCore = glowOn(new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 2), crownCoreMat)); crown.add(crownCore);
const crownShell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .05, transmission: MOBILE ? 0 : 1, thickness: .5, transparent: true, opacity: MOBILE ? .25 : 1, ior: 1.45 }));
crown.add(crownShell);
const crownWire = glowOn(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.62, 0)), new THREE.LineBasicMaterial({ color: hdr(HI, 1.5), toneMapped: false })));
crown.add(crownWire);
const crownRingMat = new THREE.MeshBasicMaterial({ color: hdr(GOLD, 2), toneMapped: false });
const crownRing = glowOn(new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.022, 10, 128), crownRingMat)); crownRing.rotation.x = Math.PI / 2; crown.add(crownRing);
for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.3, 12), goldMat); c.position.set(Math.cos(a) * 0.98, 0.15, Math.sin(a) * 0.98); crown.add(c); }
const billboards = [];
const headBB = new THREE.Group(); headBB.position.copy(CROWN); scene.add(headBB); billboards.push(headBB);
{ const l = label(`<div class="chip crown"><i>Owner · the head</i><b>Ascend</b></div>`); l.position.set(0, 0.95, 0); l.center.set(0.5, 1); headBB.add(l); }

// ───────────────────────── modules ─────────────────────────
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.18, 'rgba(255,255,255,.55)'); gr.addColorStop(.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; }
const GLOW = glowTex();
const glassMat = (c) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0xdff2ff).lerp(c, .25), metalness: 0, roughness: 0.1, transmission: MOBILE ? 0 : 0.92, thickness: 0.45, ior: 1.42,
  transparent: true, opacity: MOBILE ? 0.35 : 1, envMapIntensity: 1.2, clearcoat: 1, clearcoatRoughness: 0.08, attenuationColor: new THREE.Color(0x0a1a3a), attenuationDistance: 1.2 });
function makeModule(color, size = [1.1, 0.66, 0.66], icon = 'oct') {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(...size, 4, 0.1), glassMat(color)); g.add(body);
  const edgeMat = new THREE.LineBasicMaterial({ color: hdr(color, 1.3), toneMapped: false, transparent: true, opacity: .8 });
  const edges = glowOn(new THREE.LineSegments(new THREE.EdgesGeometry(new RoundedBoxGeometry(...size.map(v => v * 1.005), 2, 0.1), 40), edgeMat)); g.add(edges);
  const coreMat = new THREE.MeshBasicMaterial({ color: hdr(color, 1.2), toneMapped: false });
  const core = glowOn(new THREE.Mesh(icon === 'oct' ? new THREE.OctahedronGeometry(0.15, 0) : new THREE.TorusGeometry(0.12, 0.034, 8, 32), coreMat)); g.add(core);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: color, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(1.1); g.add(sp);
  return { g, edgeMat, coreMat, core, sp, color };
}
const AGENTS = [['Coordinator', 'Growth lead'], ['Marketing', 'Content & SEO'], ['Sales', 'Contractor leads'], ['Onboarding', 'Runs the daily 1% loop'],
  ['Pricing', 'Scenarios & memos'], ['Feedback', 'Voice of customer'], ['Reviewer', 'Checks every draft']];
const nodes = [];
const tubeMat = (c) => new THREE.MeshBasicMaterial({ color: hdr(c, .75), toneMapped: false, transparent: true, opacity: .7 });
function connect(pos, joinY, color) {
  const dir = new THREE.Vector3(pos.x, 0, pos.z).normalize();
  const a = pos.clone().addScaledVector(dir, -0.5);
  const b = new THREE.Vector3(dir.x * 0.6, joinY, dir.z * 0.6);
  const m1 = new THREE.Vector3().lerpVectors(a, b, 0.33); m1.y += 0.32; const m2 = new THREE.Vector3().lerpVectors(a, b, 0.72); m2.y += 0.12;
  const curve = new THREE.CatmullRomCurve3([a, m1, m2, b], false, 'centripetal');
  const tube = glowOn(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.018, 8, false), tubeMat(color))); scene.add(tube);
  const join = glowOn(new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 16), new THREE.MeshBasicMaterial({ color: hdr(color, 2), toneMapped: false }))); join.position.copy(b); scene.add(join);
  return { curve, tube, b };
}
const HR = 5.1;
AGENTS.forEach(([n, sub], i) => {
  const y = 4.25 - i * 1.38, ang = i * (Math.PI * 2 * 0.29) + 0.35;
  const pos = new THREE.Vector3(Math.cos(ang) * HR, y, Math.sin(ang) * HR);
  const color = n === 'Onboarding' ? TEAL : GOLD;
  const m = makeModule(color); m.g.position.copy(pos); m.g.lookAt(0, y, 0); scene.add(m.g);
  const c = connect(pos, y - 0.25, color);
  const l = label(`<div class="chip ${n === 'Onboarding' ? 'teal' : 'gold'}"><i>${String(i + 1).padStart(2, '0')} · ${sub}</i><b>${n}</b></div>`); m.g.add(l);
  nodes.push({ lab: l, name: n, mod: m, pos, y, c, color, ph: [mod(i * 0.618 * 3, 3), mod(i * 0.382 * 5 + 1.3, 5)], bob: i * 1.3 });
});
{ const y = 5.6, ang = -0.95, pos = new THREE.Vector3(Math.cos(ang) * 3.2, y, Math.sin(ang) * 3.2);
  const m = makeModule(TEAL, [0.8, 0.5, 0.5], 'ring'); m.g.position.copy(pos); m.g.lookAt(0, y, 0); scene.add(m.g);
  const c = connect(pos, y - 0.2, TEAL);
  const l = label(`<div class="chip teal"><i>Live · roles set by login</i><b>Site assistant</b></div>`); m.g.add(l);
  nodes.push({ lab: l, name: 'Site assistant', mod: m, pos, y, c, color: TEAL, ph: [1.9, 3.7], bob: 9 }); }
function sideModule(x, color, title, sub, cls) {
  const m = makeModule(color, [0.9, 0.56, 0.16], 'ring'); m.g.position.set(x, -0.15, 0); headBB.add(m.g);
  const l = label(`<div class="chip ${cls}"><i>${sub}</i><b>${title}</b></div>`, `lbl ${x < 0 ? 'l' : 'r'}`); l.position.set(x < 0 ? -0.5 : 0.5, 0, 0); l.center.set(x < 0 ? 1 : 0, 0.5); m.g.add(l);
  const s = Math.sign(x), pts = [new THREE.Vector3(x - s * 0.47, -0.15, 0), new THREE.Vector3(x * 0.55, 0.04, 0), new THREE.Vector3(s * 1.02, 0, 0)];
  headBB.add(glowOn(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.014, 6), tubeMat(color))));
  return m;
}
const inbox = sideModule(-2.7, TEAL, 'Approval inbox', 'Every send, price & logic change', 'teal');
const offsw = sideModule(2.7, RED, 'Master off switch', 'Pauses every agent instantly', 'red');

// engine plate
const engine = new THREE.Group(); engine.position.y = Y0 - 0.25; scene.add(engine);
engine.add(new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.15, 0.22, 128), new THREE.MeshPhysicalMaterial({ color: 0x0b1a3c, metalness: .9, roughness: .22, clearcoat: 1, clearcoatRoughness: .1 })));
const engRingMat = new THREE.MeshBasicMaterial({ color: hdr(GOLD, 1.4), toneMapped: false });
const engRing = glowOn(new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.018, 10, 200), engRingMat)); engRing.rotation.x = Math.PI / 2; engRing.position.y = 0.11; engine.add(engRing);
const engRing2 = new THREE.Group(); engRing2.position.y = 0.125; engine.add(engRing2);
for (let k = 0; k < 6; k++) { const m = glowOn(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.012, 6, 32, 0.6), new THREE.MeshBasicMaterial({ color: hdr(TEAL, 1.4), toneMapped: false }))); m.rotation.x = Math.PI / 2; m.rotation.z = k / 6 * Math.PI * 2; engRing2.add(m); }
const engGlowMat = new THREE.SpriteMaterial({ map: GLOW, color: 0xf2b544, transparent: true, opacity: .2, depthWrite: false, blending: THREE.AdditiveBlending });
const engGlow = new THREE.Sprite(engGlowMat); engGlow.scale.set(3.6, 1.2, 1); engGlow.position.y = 0.2; engine.add(engGlow);
const baseBB = new THREE.Group(); baseBB.position.y = Y0 - 0.25; scene.add(baseBB); billboards.push(baseBB);
const engLabel = label(`<div class="chip gold engine"><i>Engine · Nemotron 3.5 Super backup</i><b>NVIDIA NIM · Kimi K3.1 Pro</b></div>`, 'lbl r');
engLabel.position.set(2.2, 0.05, 0); engLabel.center.set(0, 0.5); baseBB.add(engLabel);

// 1% ring (daily loop), rotating around the base
const loopRing = new THREE.Group(); loopRing.position.y = Y0 - 0.55; scene.add(loopRing);
for (let k = 0; k < 24; k++) { const major = k % 6 === 0;
  const m = glowOn(new THREE.Mesh(new THREE.TorusGeometry(2.75, major ? 0.026 : 0.014, 6, 24, major ? 0.22 : 0.1), new THREE.MeshBasicMaterial({ color: hdr(major ? GOLD : TEAL, major ? 1.8 : 1.1), toneMapped: false })));
  m.rotation.x = Math.PI / 2; m.rotation.z = k / 24 * Math.PI * 2; loopRing.add(m); }
const ringLabel = label(`<div class="ring1">1%</div>`); ringLabel.position.set(0, -0.3, 2.75); ringLabel.center.set(0.5, 0.5); baseBB.add(ringLabel);

// ───────────────────────── year tracker ─────────────────────────
const rnd = mulberry(7); const DAYS = [];
for (let d = new Date(Date.UTC(2027, 0, 1)); d.getUTCFullYear() === 2027; d = new Date(d.getTime() + 864e5)) {
  const wk = d.getUTCDay() === 0 || d.getUTCDay() === 6, t = DAYS.length / 365, x = rnd(), pw = .14 + .12 * t, pq = wk ? .38 : .16;
  DAYS.push({ m: d.getUTCMonth(), wd: d.getUTCDay(), st: x < pw ? 'win' : x < pw + pq ? 'quiet' : 'test' });
}
const GY = Y0 - 1.2, PITCH = 0.26, CUBE = 0.2, MGAP = 0.55;
const monthStart = []; let acc = 0;
for (let m = 0; m < 12; m++) { const first = DAYS.findIndex(d => d.m === m), n = DAYS.filter(d => d.m === m).length, off = DAYS[first].wd, nc = Math.floor((off + n - 1) / 7) + 1;
  monthStart.push({ m, s: acc, nc, first, n, off }); acc += nc * PITCH + MGAP; }
const RMID = acc / (Math.PI * 2);
const cubeGeo = new RoundedBoxGeometry(CUBE, 1, CUBE, 2, 0.035); cubeGeo.translate(0, 0.5, 0);
const cubeMat = new THREE.MeshPhysicalMaterial({ metalness: .35, roughness: .3, clearcoat: .6, envMapIntensity: .8 });
const cubes = new THREE.InstancedMesh(cubeGeo, cubeMat, DAYS.length); scene.add(cubes);
const capGeo = new THREE.BoxGeometry(CUBE * 0.9, 0.02, CUBE * 0.9);
const caps = glowOn(new THREE.InstancedMesh(capGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), DAYS.length)); scene.add(caps);
const ghost = new THREE.InstancedMesh(new THREE.BoxGeometry(CUBE, 0.012, CUBE), new THREE.MeshBasicMaterial({ color: 0x1d3466, transparent: true, opacity: .55 }), DAYS.length); scene.add(ghost);
const cellPos = []; const M4 = new THREE.Matrix4(), Qt = new THREE.Quaternion(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']; const monthLabels = [];
monthStart.forEach(ms => {
  for (let k = 0; k < ms.n; k++) { const i = ms.first + k, c = Math.floor((ms.off + k) / 7), r = (ms.off + k) % 7;
    const a = -(ms.s + c * PITCH + CUBE / 2) / RMID + Math.PI / 2, rad = RMID - 3 * PITCH + r * PITCH; cellPos[i] = { a, x: Math.cos(a) * rad, z: Math.sin(a) * rad }; }
  const am = -(ms.s + ms.nc * PITCH / 2) / RMID + Math.PI / 2, rr = RMID + 4 * PITCH + .3;
  const l = label(`<div class="mon">${MON[ms.m]}</div>`); l.position.set(Math.cos(am) * rr, GY + 0.04, Math.sin(am) * rr); scene.add(l); monthLabels.push(l);
});
const CUBEC = { win: new THREE.Color('#e9a93c'), test: new THREE.Color('#0f8f80'), quiet: new THREE.Color('#15254d') };
const CAPC = { win: hdr(HI, 2.4), test: hdr(TEAL, 1.15), quiet: new THREE.Color(0x101d3d) };
const HGT = { win: 0.5, test: 0.26, quiet: 0.07 };
DAYS.forEach((d, i) => { cubes.setColorAt(i, CUBEC[d.st]); caps.setColorAt(i, CAPC[d.st]); const p = cellPos[i]; Qt.setFromAxisAngle(UP, -p.a);
  M4.compose(V3.set(p.x, GY, p.z), Qt, S3.set(1, 1, 1)); ghost.setMatrixAt(i, M4); });
let lv = 0; const winsTot = DAYS.filter(d => d.st === 'win').length; const cl = [];
DAYS.forEach((d, i) => { if (d.st === 'win') lv++; const p = cellPos[i], rr = RMID + 3.55 * PITCH; cl.push(new THREE.Vector3(Math.cos(p.a) * rr, GY + 0.9 + 1.0 * (Math.pow(1.03, lv) - 1) / (Math.pow(1.03, winsTot) - 1), Math.sin(p.a) * rr)); });
const clGeo = new THREE.BufferGeometry().setFromPoints(cl);
const clLine = glowOn(new THREE.Line(clGeo, new THREE.LineBasicMaterial({ color: hdr(GOLD, 2), toneMapped: false }))); scene.add(clLine);
scene.add(new THREE.Line(clGeo.clone(), new THREE.LineBasicMaterial({ color: 0xf2b544, transparent: true, opacity: .1 })));
const clHead = glowOn(new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 16), new THREE.MeshBasicMaterial({ color: hdr(HI, 3), toneMapped: false }))); scene.add(clHead);

// ground: faint polar grid + soft reflection of the beam
const ground = new THREE.Mesh(new THREE.CircleGeometry(16, 96), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
  vertexShader: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float uT; varying vec2 vP; void main(){ float r=length(vP); float a=atan(vP.y,vP.x);
    float ring=1.-smoothstep(0.,.03,abs(fract(r/1.2)-.5)*1.2-.57); float spoke=1.-smoothstep(0.,.012*r+.004,abs(fract(a/6.2831853*36.)-.5)/36.*6.2831853*r);
    float fade=smoothstep(16.,4.,r)*smoothstep(1.,3.,r); float g=max(ring*.5,spoke*.25)*fade*.32;
    float refl=exp(-r*r/3.)*.5; vec3 c=vec3(.07,.42,.5)*g+vec3(1.,.85,.55)*refl*.22;
    gl_FragColor=vec4(c,g+refl*.22); }` }));
ground.rotation.x = -Math.PI / 2; ground.position.y = GY - 0.02; scene.add(ground);

// ───────────────────────── particles ─────────────────────────
const PMAT = (opacity) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPR: { value: renderer.getPixelRatio() }, uOp: { value: opacity } },
  vertexShader: `attribute float size; attribute vec3 color; attribute float alpha; uniform float uPR; varying vec3 vC; varying float vA;
    void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float d=-mv.z; gl_PointSize=size*uPR*(320./d); vA=alpha*smoothstep(120.,25.,d)*smoothstep(2.,6.,d); vC=color; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform float uOp; varying vec3 vC; varying float vA; void main(){ float r=length(gl_PointCoord-.5); float a=smoothstep(.5,0.,r); a*=a; gl_FragColor=vec4(vC*a*vA*uOp,a*vA*uOp); }` });
function pointSet(n, opacity) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1)); g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); const p = new THREE.Points(g, PMAT(opacity)); p.frustumCulled = false; scene.add(p); return p; }
const prnd = mulberry(11);
const NM = MOBILE ? 220 : 700, NSTAR = MOBILE ? 500 : 1600, NDUST = MOBILE ? 160 : 520;
const motes = pointSet(NM, .75), stars = pointSet(NSTAR, .9), dust = pointSet(NDUST, .5);
const mB = []; { const c = motes.geometry.attributes.color, s = motes.geometry.attributes.size;
  for (let i = 0; i < NM; i++) { mB.push([prnd() * 6.283, 0.25 + Math.pow(prnd(), 1.8) * 2.2, prnd(), 1 + Math.floor(prnd() * 2), prnd()]); const col = prnd() < .35 ? HI : new THREE.Color('#bff6ec'); c.setXYZ(i, col.r, col.g, col.b); s.setX(i, 0.05 + Math.pow(prnd(), 3) * 0.16); } }
{ const p = stars.geometry.attributes.position, c = stars.geometry.attributes.color, s = stars.geometry.attributes.size;
  for (let i = 0; i < NSTAR; i++) { const u = prnd() * 2 - 1, th = prnd() * 6.283, r = 55 + prnd() * 45, q = Math.sqrt(1 - u * u); p.setXYZ(i, Math.cos(th) * q * r, u * r * .6 + 4, Math.sin(th) * q * r);
    const w = prnd(); const col = w < .15 ? new THREE.Color('#ffe7b8') : w < .3 ? new THREE.Color('#9ff1e6') : new THREE.Color('#c8d6ff'); c.setXYZ(i, col.r, col.g, col.b); s.setX(i, 0.12 + Math.pow(prnd(), 4) * 0.5); } }
const dB = []; { const c = dust.geometry.attributes.color, s = dust.geometry.attributes.size;
  for (let i = 0; i < NDUST; i++) { dB.push([(prnd() - .5) * 36, (prnd() - .5) * 22, (prnd() - .5) * 30, prnd() * 6.283]); c.setXYZ(i, .56, .64, .78); s.setX(i, 0.04 + prnd() * 0.07); } }
const NSPK = 160; const sparks = glowOn(pointSet(NSPK, 1)); { const c = sparks.geometry.attributes.color; for (let i = 0; i < NSPK; i++) c.setXYZ(i, 1, .9, .6); }
const sDir = []; for (let i = 0; i < 10; i++) { const u = prnd() * 2 - 1, th = prnd() * 6.283, q = Math.sqrt(1 - u * u); sDir.push(new THREE.Vector3(Math.cos(th) * q, u * .6 + .25, Math.sin(th) * q)); }

// ───────────────────────── packets ─────────────────────────
const pk = (c, k, n, r) => { const m = glowOn(new THREE.InstancedMesh(new THREE.SphereGeometry(r, 12, 12), new THREE.MeshBasicMaterial({ color: hdr(c, k), toneMapped: false }), n)); m.frustumCulled = false; scene.add(m); return m; };
const tealP = pk(TEAL, 3.0, 420, 0.06), goldP = pk(HI, 2.6, 420, 0.055);
const pulseCore = glowOn(new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), new THREE.MeshBasicMaterial({ color: hdr(HI, 3), toneMapped: false, transparent: true }))); scene.add(pulseCore);
const pulseRing = glowOn(new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.016, 8, 96), new THREE.MeshBasicMaterial({ color: hdr(GOLD, 2.4), toneMapped: false, transparent: true }))); pulseRing.rotation.x = Math.PI / 2; scene.add(pulseRing);
function mkPath(pts) { const p = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) p.add(new THREE.LineCurve3(pts[i], pts[i + 1])); return p; }
nodes.forEach(n => { const pts = n.c.curve.getSpacedPoints(60); pts.push(new THREE.Vector3(0, n.c.b.y, 0), CROWN.clone().setY(CROWN.y - 0.25));
  n.up = mkPath(pts); n.down = mkPath(n.up.getSpacedPoints(300).reverse()); n.upLen = n.up.getLength(); n.downLen = n.down.getLength(); n.durU = 0.8 + n.upLen / 6.5; n.durD = 0.8 + n.downLen / 6.5; });
const downAll = mkPath([CROWN.clone().setY(CROWN.y - 0.25), new THREE.Vector3(0, Y0 - 0.2, 0)]);
const PT = 3, PG = 5, PP = 5, PDUR = 2.6, FILL0 = 2.0, FILLD = 9.4;
function setP(m, i, p, s) { M4.compose(p, Qt.identity(), S3.set(s, s, s)); m.setMatrixAt(i, M4); }
const tmp = new THREE.Vector3();
function emitTrail(m, idx, path, u, du) { for (let k = 0; k < 6; k++) { const uu = u - k * du; if (uu <= 0) break; setP(m, idx++, path.getPointAt(Math.min(1, uu), tmp), 1 - k * .15); } return idx; }

// ───────────── per-frame update: a pure function of t (deterministic capture) ─────────────
function update(t) {
  const lt = mod(t, L);
  beamMat.uniforms.uT.value = t; haloMat.uniforms.uT.value = t; finishPass.uniforms.uT.value = CAPTURE ? lt : t % 100;
  coreLight.position.set(0, Y0 + (Y1 - Y0) * (.5 + .5 * Math.sin(lt / L * Math.PI * 2)), 0);
  // rising motes (integer laps per loop → seamless), multi-size, swirling
  { const p = motes.geometry.attributes.position, al = motes.geometry.attributes.alpha;
    for (let i = 0; i < NM; i++) { const [a, r, y0, laps, ph] = mB[i]; const u = mod(y0 + laps * lt / L, 1); const y = Y0 - 0.8 + u * (Y1 - Y0 + 2);
      const aa = a + lt / L * Math.PI * 2 * (r < 1 ? 1 : -1) * 0.5; p.setXYZ(i, Math.cos(aa) * r, y, Math.sin(aa) * r); al.setX(i, Math.sin(u * Math.PI) * (.55 + .45 * Math.sin(ph * 6 + lt / L * Math.PI * 6))); }
    p.needsUpdate = true; al.needsUpdate = true; }
  { const p = dust.geometry.attributes.position; for (let i = 0; i < NDUST; i++) { const [x, y, z, ph] = dB[i]; p.setXYZ(i, x + Math.sin(lt / L * 6.283 + ph) * .3, y + Math.sin(lt / L * 12.566 + ph * 1.7) * .22, z + Math.cos(lt / L * 6.283 + ph) * .3); } p.needsUpdate = true; }
  stars.rotation.y = lt / L * 0.06;
  // gold pulse rising from the engine (eased, smooth falloff)
  const dtp = mod(lt - 0.3, PP), pu = dtp / PDUR; let pulseY = -99;
  if (pu < 1) { const e = easeIO(pu); pulseY = Y0 - 0.1 + (CROWN.y - Y0) * e; const o = Math.pow(Math.sin(Math.PI * pu), .6);
    pulseCore.visible = pulseRing.visible = true; pulseCore.position.set(0, pulseY, 0); pulseRing.position.y = pulseY; pulseCore.material.opacity = o; pulseRing.material.opacity = o * .85;
    pulseRing.scale.setScalar(.9 + .35 * Math.sin(Math.PI * pu)); } else { pulseCore.visible = pulseRing.visible = false; }
  const eb = bump(dtp, .25, .9); engGlowMat.opacity = .12 + .22 * eb; engRingMat.color.copy(hdr(GOLD, 1.1 + 1.3 * eb));
  // vertebrae: gentle secondary motion as the pulse passes
  verts.forEach(v => { const k = pulseY > -90 ? Math.exp(-Math.pow((pulseY - v.y) / 0.7, 2)) : 0; v.g.scale.setScalar(v.s * (1 + .045 * k)); });
  let crownB = pulseY > -90 ? Math.exp(-Math.pow((pulseY - CROWN.y) / 0.9, 2)) : 0;
  // packets
  let ti = 0, gi = 0, si = 0; const spk = sparks.geometry.attributes;
  const spark = (c, age, col) => { if (age < 0 || age > .9) return; const e = ease(age / .9); for (let k = 0; k < 10 && si < NSPK; k++, si++) {
      tmp.copy(c).addScaledVector(sDir[k], .15 + e * .85); spk.position.setXYZ(si, tmp.x, tmp.y - e * e * .3, tmp.z); spk.size.setX(si, .09 * (1 - e) + .02); spk.alpha.setX(si, (1 - e)); spk.color.setXYZ(si, col.r, col.g, col.b); } };
  nodes.forEach(n => {
    const dt = mod(lt - n.ph[0], PT); let g = .45 * bump(dt);
    for (let r = 0; r < 2; r++) { const u = (dt + r * PT) / n.durU; if (u < 1) ti = emitTrail(tealP, ti, n.up, easeIO(u), .0075); }
    const arr = mod(lt - n.ph[0] - n.durU, PT); crownB = Math.max(crownB, .55 * bump(arr, .1, .5)); spark(CROWN, arr, { r: .6, g: 1, b: .92 });
    const dg = mod(lt - n.ph[1], PG);
    for (let r = 0; r < 2; r++) { const u = (dg + r * PG) / n.durD; if (u < 1) gi = emitTrail(goldP, gi, n.down, easeIO(u), .0075); }
    const garr = mod(lt - n.ph[1] - n.durD, PG); g = Math.max(g, bump(garr)); spark(n.pos, garr, { r: 1, g: .88, b: .55 });
    if (pulseY > -90) g = Math.max(g, .85 * Math.exp(-Math.pow((pulseY - n.y) / 0.9, 2)));
    n.mod.edgeMat.opacity = .55 + .45 * g; n.mod.coreMat.color.copy(hdr(n.color, 1.0 + 2.8 * g)); n.mod.sp.material.opacity = .22 + .5 * g; n.mod.sp.scale.setScalar(.8 + .5 * g);
    n.mod.core.rotation.y = lt / L * Math.PI * 4 + n.bob; n.mod.core.rotation.x = lt / L * Math.PI * 2; n.mod.core.position.y = Math.sin(lt / L * Math.PI * 6 + n.bob) * .04;
    n.c.tube.material.opacity = .5 + .45 * g;
  });
  // data flowing DOWN the spine into the year tracker while it fills
  const dl = downAll.getLength();
  for (let k = 0; k < 40; k++) { const ts = k * 0.25; if (ts > FILLD + FILL0 - 1.9) break; const age = lt - ts; if (age < 0) continue;
    const u1 = age / 1.35; if (u1 < 1) { gi = emitTrail(goldP, gi, downAll, easeIO(u1), .01); continue; }
    const u = (age - 1.35) / .6; if (u < 1) { const day = Math.min(364, Math.floor(365 * Math.max(0, (ts + 1.95 - FILL0) / FILLD))); const c = cellPos[day]; const e = easeIO(u);
      tmp.set(c.x * e, Y0 - 0.2 + (GY + 0.5 - Y0 + 0.2) * e + Math.sin(e * Math.PI) * .6, c.z * e); setP(goldP, gi++, tmp, .85); } }
  tealP.count = ti; goldP.count = gi; tealP.instanceMatrix.needsUpdate = true; goldP.instanceMatrix.needsUpdate = true;
  for (let i = si; i < NSPK; i++) spk.alpha.setX(i, 0); spk.position.needsUpdate = spk.alpha.needsUpdate = spk.size.needsUpdate = spk.color.needsUpdate = true;
  crownCoreMat.color.copy(hdr(HI, 1.6 + 2.2 * crownB)); crownRingMat.color.copy(hdr(GOLD, 1.6 + 2 * crownB));
  crown.rotation.y = lt / L * Math.PI * 2; crownWire.rotation.y = -lt / L * Math.PI * 4; crownRing.scale.setScalar(1 + .05 * crownB);
  // breathing inbox + off switch (slow sine, offset)
  const b1 = .5 - .5 * Math.cos(lt / 5 * Math.PI * 2), b2 = .5 - .5 * Math.cos((lt / 5 + .5) * Math.PI * 2);
  inbox.edgeMat.opacity = .35 + .65 * b1; inbox.coreMat.color.copy(hdr(TEAL, .8 + 1.8 * b1)); inbox.sp.material.opacity = .15 + .4 * b1;
  offsw.edgeMat.opacity = .35 + .65 * b2; offsw.coreMat.color.copy(hdr(RED, .8 + 1.6 * b2)); offsw.sp.material.opacity = .15 + .35 * b2;
  loopRing.rotation.y = -lt / L * Math.PI * 2; engRing2.rotation.y = lt / L * Math.PI * 2 * 2;
  // tracker: cubes rise with a soft overshoot as their day fills, hold, then settle back
  const reset = lt > 13 ? ease((lt - 13) / 2) : 0; const filled = Math.max(0, Math.min(1, (lt - FILL0) / FILLD)) * 365;
  for (let i = 0; i < DAYS.length; i++) { const p = cellPos[i]; const tf = FILL0 + FILLD * i / 365; const x = Math.max(0, Math.min(1, (lt - tf) / 0.7));
    const spring = x <= 0 ? 0 : 1 - Math.exp(-6 * x) * Math.cos(9 * x); const u = Math.max(0, spring) * (1 - reset);
    const h = Math.max(0.001, HGT[DAYS[i].st] * u), on = u > 0.002 ? 1 : 0.0001; Qt.setFromAxisAngle(UP, -p.a);
    M4.compose(V3.set(p.x, GY, p.z), Qt, S3.set(on, h, on)); cubes.setMatrixAt(i, M4);
    M4.compose(V3.set(p.x, GY + h + 0.011, p.z), Qt, S3.set(on, 1, on)); caps.setMatrixAt(i, M4); }
  cubes.instanceMatrix.needsUpdate = true; caps.instanceMatrix.needsUpdate = true;
  const nShow = reset > 0 ? Math.floor(365 * (1 - reset)) : Math.floor(filled); clGeo.setDrawRange(0, Math.max(0, nShow));
  clHead.position.copy(cl[Math.max(0, Math.min(364, nShow - 1))]); clHead.visible = nShow > 1;
}
function cameraAt(t) {      // slow cinematic orbit with elevation + distance drift
  const a = 0.35 + t * (Math.PI * 2 / 60), r = 34 + Math.sin(t * Math.PI * 2 / 15 + 1) * 0.8;
  camera.position.set(Math.sin(a) * r, 4.2 + Math.sin(t * Math.PI * 2 / 15) * 1.0, Math.cos(a) * r);
  camera.lookAt(0, 0.15, 0);
}
// labels: side-aware, de-overlapped, far side dimmed; month labels hidden under chips
const P1 = new THREE.Vector3(), P2 = new THREE.Vector3(), CP = new THREE.Vector3();
function layoutLabels() {
  const yaw = Math.atan2(camera.position.x, camera.position.z); billboards.forEach(b => b.rotation.y = yaw);
  camera.getWorldPosition(CP); const W = innerWidth, H = innerHeight;
  nodes.forEach(n => { const el = n.lab.element; P1.copy(n.pos).project(camera); P2.set(0, n.pos.y, 0).project(camera);
    const right = P1.x >= P2.x; n.lab.center.set(right ? 0 : 1, 0.5); el.classList.toggle('r', right); el.classList.toggle('l', !right);
    const behind = n.pos.distanceTo(CP) > Math.hypot(CP.x, CP.z) + 0.4; el.classList.toggle('far', behind);
    n.sy = (-P1.y * .5 + .5) * H; n.side = right; });
  for (const side of [true, false]) { const arr = nodes.filter(n => n.side === side).sort((a, b) => a.sy - b.sy); let last = -1e9;
    arr.forEach(n => { const want = Math.max(n.sy, last + 52); n.lab.element.style.marginTop = ((want - n.sy) * 2) + 'px'; last = want; }); }
}
function hideMonthsUnderChips() {
  const rects = [engLabel.element, ringLabel.element].map(e => e.firstElementChild.getBoundingClientRect());
  monthLabels.forEach(l => { const r = l.element.getBoundingClientRect(); const hit = rects.some(q => r.right > q.left - 6 && r.left < q.right + 6 && r.bottom > q.top - 4 && r.top < q.bottom + 4);
    l.element.style.opacity = hit ? 0 : 1; });
}
function render() {
  layoutLabels();
  scene.background = null; scene.fog.density = 0; bloomPrep(true); bloomComposer.render(); bloomPrep(false);
  scene.background = bgTex; scene.fog.density = 0.011; finalComposer.render();
  labels.render(scene, camera); hideMonthsUnderChips();
}
function resize() { const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
  bloomComposer.setSize(w, h); finalComposer.setSize(w, h); labels.setSize(w, h); }
addEventListener('resize', resize);
if (CAPTURE) {
  window.renderAt = (t) => { update(t); cameraAt(t); render(); return true; };
  document.fonts.ready.then(() => { window.READY = true; });
} else {
  const clock = new THREE.Clock(); const speed = REDUCED ? 0.35 : 1;
  cameraAt(0); controls.update();
  let last = 0;
  (function loop() { const t = clock.getElapsedTime() * speed; const dt = Math.min(0.1, t - last); last = t; update(t);
    if (!REDUCED) controls.target.y = 0.2 + Math.sin(t * Math.PI * 2 / 15) * 0.25;
    controls.update(dt); render(); requestAnimationFrame(loop); })();
}
