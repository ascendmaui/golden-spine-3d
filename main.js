import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ---------- setup ----------
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.has('capture');
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches && !CAPTURE;
const MOBILE = matchMedia('(max-width: 760px), (pointer: coarse)').matches && !CAPTURE;
if (CAPTURE) document.body.classList.add('capture');
const TEAL = new THREE.Color('#12b5a0'), GOLD = new THREE.Color('#f2b544'), HI = new THREE.Color('#FFE29A'), RED = new THREE.Color('#FF6B6B');
const L = 15;                       // master loop (s); every period below divides it
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: CAPTURE });
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x000000, 0);
app.appendChild(renderer.domElement);
const labels = new CSS2DRenderer(); labels.setSize(innerWidth, innerHeight);
Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
app.appendChild(labels.domElement);

const scene = new THREE.Scene();
{ const c = document.createElement('canvas'); c.width = 16; c.height = 512; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#0f2350'); gr.addColorStop(.45, '#0a1a3a'); gr.addColorStop(1, '#06112A'); g.fillStyle = gr; g.fillRect(0, 0, 16, 512);
  const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace; scene.background = bt; }
const billboards = [];   // groups that turn to face the camera's yaw (keeps head + base annotations readable)
scene.fog = new THREE.FogExp2(0x0a1a3a, 0.018);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 4, 33);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.2, 0); controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.enablePan = false; controls.minDistance = 14; controls.maxDistance = 40;
controls.minPolarAngle = 0.9; controls.maxPolarAngle = 1.75;
controls.autoRotate = !REDUCED; controls.autoRotateSpeed = 0.35;

scene.add(new THREE.AmbientLight(0x6f86c0, 0.35));
const key = new THREE.DirectionalLight(0xfff1d6, 1.6); key.position.set(6, 10, 8); scene.add(key);
const rim = new THREE.DirectionalLight(0x12b5a0, 0.9); rim.position.set(-8, 2, -6); scene.add(rim);
const coreLight = new THREE.PointLight(0xfff3dc, 6, 7, 2); scene.add(coreLight);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.32, 0.82);  // restrained
composer.addPass(bloom);
composer.addPass(new OutputPass());

const label = (html, cls = 'lbl') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return new CSS2DObject(d); };
const hdr = (c, k) => c.clone().multiplyScalar(k);
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const bump = (dt, a = .15, d = .7) => dt < 0 ? 0 : dt < a ? dt / a : Math.exp(-(dt - a) / d);
const mod = (x, p) => ((x % p) + p) % p;

// ---------- spine geometry constants ----------
const Y0 = -6.0, Y1 = 7.0;          // engine top .. crown
const CROWN = new THREE.Vector3(0, 7.55, 0);

// beam: soft white core, faint iridescence (~15%), slow flow
const beamMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 w=modelMatrix*vec4(position,1.); vY=w.y; vN=normalize(normalMatrix*normal); vec4 mv=viewMatrix*w; vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform float uT; varying vec3 vN; varying vec3 vV; varying float vY;
    vec3 hsv(float h){ return clamp(abs(mod(h*6.+vec3(0,4,2),6.)-3.)-1.,0.,1.); }
    void main(){ float f=abs(dot(vN,vV)); float core=pow(f,2.2);
      vec3 iri=hsv(fract(vY*0.045-uT*0.035+f*0.15));
      vec3 c=mix(vec3(1.0,0.985,0.95),iri,0.16);
      gl_FragColor=vec4(c*(0.55+1.35*core),core*0.95+0.05); }`
});
const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, Y1 - Y0 + 0.6, 32, 1, true), beamMat);
beam.position.y = (Y0 + Y1) / 2; scene.add(beam);
const haloMat = new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 w=modelMatrix*vec4(position,1.); vY=w.y; vN=normalize(normalMatrix*normal); vec4 mv=viewMatrix*w; vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `uniform float uT; varying vec3 vN; varying vec3 vV; varying float vY;
    void main(){ float f=abs(dot(vN,vV)); float g=pow(f,3.0)*0.16; float flow=0.75+0.25*sin(vY*1.3-uT*1.2);
      gl_FragColor=vec4(vec3(0.85,0.95,1.0)*g*flow,g); }`
});
const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, Y1 - Y0 + 0.4, 32, 1, true), haloMat);
halo.position.y = beam.position.y; scene.add(halo);

// vertebrae: gold modules around the core
const goldMat = new THREE.MeshStandardMaterial({ color: 0xe9ad43, metalness: 1, roughness: 0.3, emissive: 0x5a3608, emissiveIntensity: 0.35 });
const discMat = new THREE.MeshStandardMaterial({ color: 0x0b2a4a, emissive: TEAL, emissiveIntensity: 0.55, metalness: .3, roughness: .4, transparent: true, opacity: .85 });
const bodyProfile = []; { const R = 0.52, r = 0.16, h = 0.17, b = 0.06;
  bodyProfile.push(new THREE.Vector2(r, -h), new THREE.Vector2(R - b, -h), new THREE.Vector2(R, -h + b), new THREE.Vector2(R, h - b), new THREE.Vector2(R - b, h), new THREE.Vector2(r, h)); }
const bodyGeo = new THREE.LatheGeometry(bodyProfile, 48);
const wingGeo = new THREE.CapsuleGeometry(0.07, 0.62, 6, 12); wingGeo.rotateZ(Math.PI / 2);
const spinGeo = new THREE.ConeGeometry(0.09, 0.42, 12); spinGeo.rotateX(Math.PI / 2);
const discGeo = new THREE.TorusGeometry(0.36, 0.035, 10, 48); discGeo.rotateX(Math.PI / 2);
const vert = [];
const NV = 15;
for (let i = 0; i < NV; i++) {
  const y = Y0 + 0.75 + i * ((Y1 - Y0 - 1.3) / (NV - 1));
  const g = new THREE.Group(); g.position.y = y; g.rotation.y = i * 0.21;
  const s = 0.8 + 0.25 * Math.sin(Math.PI * (1 - i / (NV - 1)) * 0.9);  // larger toward the base, like a real column
  g.scale.setScalar(s);
  g.add(new THREE.Mesh(bodyGeo, goldMat));
  for (const sg of [-1, 1]) { const w = new THREE.Mesh(wingGeo, goldMat); w.position.set(sg * 0.78, 0.04, -0.12); w.rotation.y = sg * 0.35; w.rotation.z = sg * -0.18; g.add(w); }
  const sp = new THREE.Mesh(spinGeo, goldMat); sp.position.set(0, -0.05, -0.62); sp.rotation.x = 0.5; g.add(sp);
  scene.add(g); vert.push(g);
  if (i < NV - 1) { const d = new THREE.Mesh(discGeo, discMat); d.position.y = y + ((Y1 - Y0 - 1.3) / (NV - 1)) / 2; scene.add(d); }
}

// crown (Ascend)
const crown = new THREE.Group(); crown.position.copy(CROWN); scene.add(crown);
const crownCoreMat = new THREE.MeshStandardMaterial({ color: 0xffe29a, emissive: 0xf2b544, emissiveIntensity: 1.2, metalness: .6, roughness: .2 });
const crownCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), crownCoreMat); crown.add(crownCore);
const crownWire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.58, 0)), new THREE.LineBasicMaterial({ color: hdr(HI, 1.6), toneMapped: false, transparent: true, opacity: .8 }));
crown.add(crownWire);
const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: hdr(GOLD, 2.2), toneMapped: false }));
crownRing.rotation.x = Math.PI / 2; crown.add(crownRing);
for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.28, 8), goldMat); c.position.set(Math.cos(a) * 0.95, 0.14, Math.sin(a) * 0.95); crown.add(c); }
const headBB = new THREE.Group(); headBB.position.copy(CROWN); scene.add(headBB); billboards.push(headBB);
{ const l = label(`<div class="chip crown"><i>Owner · the head</i><b>Ascend · John Matveyev</b></div>`); l.position.set(0, 0.95, 0); l.center.set(0.5, 1); headBB.add(l); }

// ---------- modules ----------
const glassMat = (c) => new THREE.MeshStandardMaterial({ color: 0x0e1f45, metalness: .35, roughness: .12, transparent: true, opacity: .62, emissive: c, emissiveIntensity: .06 });
function makeModule(color, size = [0.95, 0.55, 0.55]) {
  const g = new THREE.Group();
  const geo = new RoundedBoxGeometry(...size, 3, 0.09);
  const body = new THREE.Mesh(geo, glassMat(color)); g.add(body);
  const edgeMat = new THREE.LineBasicMaterial({ color: hdr(color, 1.4), toneMapped: false, transparent: true, opacity: .55 });
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...size.map(v => v * 0.99))), edgeMat));
  const coreMat = new THREE.MeshBasicMaterial({ color: hdr(color, 1.2), toneMapped: false });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), coreMat); g.add(core);
  return { g, edgeMat, coreMat, core, body, color };
}
const AGENTS = [
  ['Coordinator', 'Growth lead'], ['Marketing', 'Content & SEO'], ['Sales', 'Contractor leads'],
  ['Onboarding', 'Runs the daily 1% loop'], ['Pricing', 'Scenarios & memos'], ['Feedback', 'Voice of customer'], ['Reviewer', 'Checks every draft']];
const nodes = [];  // {name, mod, pos, y, inCurve(path agent->spine), up, down}
const tubeMat = (c) => new THREE.MeshBasicMaterial({ color: hdr(c, .9), toneMapped: false, transparent: true, opacity: .55 });
function connect(pos, joinY, color) {
  const dir = new THREE.Vector3(pos.x, 0, pos.z).normalize();
  const a = pos.clone().addScaledVector(dir, -0.5);
  const mid = new THREE.Vector3().lerpVectors(a, new THREE.Vector3(0, joinY, 0), 0.5); mid.y += 0.35;
  const b = new THREE.Vector3(dir.x * 0.55, joinY, dir.z * 0.55);
  const curve = new THREE.CatmullRomCurve3([a, mid, b]);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.022, 8, false), tubeMat(color)); scene.add(tube);
  const join = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), new THREE.MeshBasicMaterial({ color: hdr(color, 2), toneMapped: false })); join.position.copy(b); scene.add(join);
  return { curve, tube, b };
}
const HR = 4.3;
AGENTS.forEach(([n, sub], i) => {
  const y = 4.25 - i * 1.38, ang = i * (Math.PI * 2 * 0.29) + 0.35;
  const pos = new THREE.Vector3(Math.cos(ang) * HR, y, Math.sin(ang) * HR);
  const color = n === 'Onboarding' ? TEAL : GOLD;
  const m = makeModule(color); m.g.position.copy(pos); m.g.lookAt(0, y, 0); scene.add(m.g);
  const c = connect(pos, y - 0.25, color);
  const l = label(`<div class="chip ${n === 'Onboarding' ? 'teal' : 'gold'}"><i>${String(i + 1).padStart(2, '0')} · ${sub}</i><b>${n}</b></div>`);
  m.g.add(l);
  nodes.push({ lab: l, name: n, mod: m, pos, y, c, color, ph: [mod(i * 0.618 * 3, 3), mod(i * 0.382 * 5 + 1.3, 5)] });
});
// site assistant near the top
{ const y = 5.55, ang = -0.9, pos = new THREE.Vector3(Math.cos(ang) * 2.6, y, Math.sin(ang) * 2.6);
  const m = makeModule(TEAL, [0.8, 0.5, 0.5]); m.g.position.copy(pos); m.g.lookAt(0, y, 0); scene.add(m.g);
  const c = connect(pos, y - 0.2, TEAL);
  const l = label(`<div class="chip teal"><i>Live · roles set by login</i><b>Site assistant</b></div>`); m.g.add(l);
  nodes.push({ lab: l, name: 'Site assistant', mod: m, pos, y, c, color: TEAL, ph: [1.9, 3.7] }); }
// approval inbox + off switch beside the crown
function sideModule(x, color, title, sub, cls) {
  const m = makeModule(color, [0.9, 0.58, 0.16]); m.g.position.set(x, -0.15, 0); headBB.add(m.g);
  const l = label(`<div class="chip ${cls} ${x < 0 ? 'sl' : 'sr'}"><i>${sub}</i><b>${title}</b></div>`); l.position.set(x < 0 ? -0.55 : 0.55, 0, 0); l.center.set(x < 0 ? 1 : 0, 0.5); m.g.add(l);
  const s = Math.sign(x), pts = [new THREE.Vector3(x - s * 0.47, -0.15, 0), new THREE.Vector3(x * 0.55, 0.05, 0), new THREE.Vector3(s * 1.0, 0, 0)];
  headBB.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.015, 6), tubeMat(color)));
  return m;
}
const inbox = sideModule(-2.6, TEAL, 'Approval inbox', 'Every send, price & logic change', 'teal');
const offsw = sideModule(2.6, RED, 'Master off switch', 'Pauses every agent instantly', 'red');

// engine plate
const engine = new THREE.Group(); engine.position.y = Y0 - 0.25; scene.add(engine);
engine.add(new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.15, 0.22, 96), new THREE.MeshStandardMaterial({ color: 0x0c1c40, metalness: .85, roughness: .3 })));
const engRingMat = new THREE.MeshBasicMaterial({ color: hdr(GOLD, 1.4), toneMapped: false });
const engRing = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.02, 8, 160), engRingMat); engRing.rotation.x = Math.PI / 2; engRing.position.y = 0.11; engine.add(engRing);
const engRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.012, 8, 120), new THREE.MeshBasicMaterial({ color: hdr(TEAL, 1.2), toneMapped: false })); engRing2.rotation.x = Math.PI / 2; engRing2.position.y = 0.12; engine.add(engRing2);
const engGlowMat = new THREE.SpriteMaterial({ map: glowTex('#f2b544'), color: 0xffffff, transparent: true, opacity: .25, depthWrite: false, blending: THREE.AdditiveBlending });
const engGlow = new THREE.Sprite(engGlowMat); engGlow.scale.set(3.2, 1.4, 1); engGlow.position.y = 0.25; engine.add(engGlow);
const baseBB = new THREE.Group(); baseBB.position.y = Y0 - 0.25; scene.add(baseBB); billboards.push(baseBB);
{ const l = label(`<div class="chip gold engine"><i>Engine · Nemotron 3.5 Super backup</i><b>NVIDIA NIM · Kimi K3.1 Pro</b></div>`); l.position.set(2.25, 0.05, 0); l.center.set(0, 0.5); baseBB.add(l); }

// 1% ring (daily loop) around the base
const loopRing = new THREE.Group(); loopRing.position.y = Y0 - 0.55; scene.add(loopRing);
{ const segs = 24; for (let k = 0; k < segs; k++) { const a0 = k / segs * Math.PI * 2; const len = (k % 6 === 0) ? 0.2 : 0.11;
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.75, k % 6 === 0 ? 0.03 : 0.016, 6, 16, len), new THREE.MeshBasicMaterial({ color: hdr(k % 6 === 0 ? GOLD : TEAL, k % 6 === 0 ? 2 : 1.2), toneMapped: false }));
    m.rotation.x = Math.PI / 2; m.rotation.z = a0; loopRing.add(m); } }
{ const l = label(`<div class="ring1">1%</div>`); l.position.set(0, 0.32, 2.12); l.center.set(0.5, 1); baseBB.add(l); }

// ---------- year tracker: 12 month blocks of day cubes around the base ----------
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry(7); const DAYS = [];
for (let d = new Date(Date.UTC(2027, 0, 1)); d.getUTCFullYear() === 2027; d = new Date(d.getTime() + 864e5)) {
  const wk = d.getUTCDay() === 0 || d.getUTCDay() === 6, t = DAYS.length / 365, x = rnd(), pw = .14 + .12 * t, pq = wk ? .38 : .16;
  DAYS.push({ m: d.getUTCMonth(), dom: d.getUTCDate(), wd: d.getUTCDay(), st: x < pw ? 'win' : x < pw + pq ? 'quiet' : 'test' });
}
const GY = Y0 - 1.2, PITCH = 0.26, CUBE = 0.2, R0 = 4.6, MGAP = 0.5;
const cols = []; let acc = 0; const monthStart = [];
for (let m = 0; m < 12; m++) { const first = DAYS.findIndex(d => d.m === m); const n = DAYS.filter(d => d.m === m).length; const off = DAYS[first].wd; const nc = Math.floor((off + n - 1) / 7) + 1; monthStart.push({ m, s: acc, nc, first, n, off }); acc += nc * PITCH + MGAP; }
const CIRC = acc, RMID = CIRC / (Math.PI * 2);   // ring radius set so blocks wrap the full circle
const cubeGeo = new RoundedBoxGeometry(CUBE, 1, CUBE, 2, 0.04); cubeGeo.translate(0, 0.5, 0);
const cubeMat = new THREE.MeshStandardMaterial({ metalness: .2, roughness: .35, vertexColors: false });
const cubes = new THREE.InstancedMesh(cubeGeo, cubeMat, DAYS.length); scene.add(cubes);
const ghost = new THREE.InstancedMesh(new THREE.BoxGeometry(CUBE, 0.02, CUBE), new THREE.MeshBasicMaterial({ color: 0x1f3769, transparent: true, opacity: .7 }), DAYS.length); scene.add(ghost);
const cellPos = []; const M4 = new THREE.Matrix4(), Qt = new THREE.Quaternion(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3();
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
monthStart.forEach(ms => {
  for (let k = 0; k < ms.n; k++) { const i = ms.first + k, c = Math.floor((ms.off + k) / 7), r = (ms.off + k) % 7;
    const arc = ms.s + c * PITCH + CUBE / 2, a = -arc / RMID + Math.PI / 2, rad = RMID - 3 * PITCH + r * PITCH;
    cellPos[i] = { a, rad, x: Math.cos(a) * rad, z: Math.sin(a) * rad }; }
  const am = -(ms.s + ms.nc * PITCH / 2) / RMID + Math.PI / 2, rr = RMID + 4 * PITCH + .25;
  const l = label(`<div class="mon">${MON[ms.m]}</div>`); l.position.set(Math.cos(am) * rr, GY + 0.05, Math.sin(am) * rr); scene.add(l);
});
const COLS = { win: hdr(GOLD, 1.0), test: new THREE.Color('#12b5a0').multiplyScalar(0.75), quiet: new THREE.Color('#1a2d5c') };
const H = { win: 0.5, test: 0.26, quiet: 0.08 };
DAYS.forEach((d, i) => { cubes.setColorAt(i, COLS[d.st]); const p = cellPos[i]; Qt.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -p.a);
  M4.compose(V3.set(p.x, GY, p.z), Qt, S3.set(1, 1, 1)); ghost.setMatrixAt(i, M4); });
cubeMat.emissive = new THREE.Color(0x000000);
const cubeEmis = new THREE.InstancedMesh(new RoundedBoxGeometry(CUBE * 1.02, 0.04, CUBE * 1.02, 1, 0.01), new THREE.MeshBasicMaterial({ toneMapped: false }), DAYS.length); scene.add(cubeEmis);
DAYS.forEach((d, i) => cubeEmis.setColorAt(i, d.st === 'win' ? hdr(HI, 2.2) : d.st === 'test' ? hdr(TEAL, 1.2) : new THREE.Color(0x1a2d5c)));
// compounding line (rises around the ring, above the cubes)
let lv = 0; const winsTot = DAYS.filter(d => d.st === 'win').length; const cl = [];
DAYS.forEach((d, i) => { if (d.st === 'win') lv++; const p = cellPos[i]; const a = p.a, rr = RMID + 3.6 * PITCH; const h = GY + 0.95 + 1.0 * (Math.pow(1.03, lv) - 1) / (Math.pow(1.03, winsTot) - 1); cl.push(new THREE.Vector3(Math.cos(a) * rr, h, Math.sin(a) * rr)); });
const clGeo = new THREE.BufferGeometry().setFromPoints(cl);
const clLine = new THREE.Line(clGeo, new THREE.LineBasicMaterial({ color: hdr(GOLD, 2.2), toneMapped: false })); scene.add(clLine);
const clGhost = new THREE.Line(clGeo, new THREE.LineBasicMaterial({ color: 0xf2b544, transparent: true, opacity: .12 })); scene.add(clGhost);
const clHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), new THREE.MeshBasicMaterial({ color: hdr(HI, 3), toneMapped: false })); scene.add(clHead);


// ---------- particles ----------
function glowTex(hex) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, hex); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const dotTex = glowTex('rgba(255,255,255,.5)');
const NP = MOBILE ? 260 : 900, ND = MOBILE ? 220 : 700;
const pGeo = new THREE.BufferGeometry(); const pBase = new Float32Array(NP * 4); const pPos = new Float32Array(NP * 3); const pCol = new Float32Array(NP * 3);
const prnd = mulberry(11);
for (let i = 0; i < NP; i++) { pBase.set([prnd() * Math.PI * 2, 0.25 + Math.pow(prnd(), 1.6) * 1.9, prnd(), 0.5 + prnd()], i * 4);
  const c = prnd() < .3 ? HI : new THREE.Color('#bff6ec'); pCol.set([c.r, c.g, c.b], i * 3); }
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const parts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.07, map: dotTex, vertexColors: true, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })); scene.add(parts);
const dGeo = new THREE.BufferGeometry(); const dBase = new Float32Array(ND * 3); const dPos = new Float32Array(ND * 3);
for (let i = 0; i < ND; i++) dBase.set([(prnd() - .5) * 34, (prnd() - .5) * 22, (prnd() - .5) * 26], i * 3);
dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
const dust = new THREE.Points(dGeo, new THREE.PointsMaterial({ size: 0.045, map: dotTex, color: 0x8fa3c8, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(dust);
// sparse sparkles on the beam
const NS = 26; const sGeo = new THREE.BufferGeometry(); const sPos = new Float32Array(NS * 3); const sBase = [];
for (let i = 0; i < NS; i++) sBase.push([prnd() * Math.PI * 2, Y0 + prnd() * (Y1 - Y0), prnd() * L]);
sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
const sMat = new THREE.PointsMaterial({ size: 0.16, map: dotTex, color: 0xffffff, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending });
const sparks = new THREE.Points(sGeo, sMat); scene.add(sparks);
const sAlpha = new Float32Array(NS);

// ---------- packets ----------
const pk = (c, k, n, r) => { const m = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 10, 10), new THREE.MeshBasicMaterial({ color: hdr(c, k), toneMapped: false }), n); m.frustumCulled = false; scene.add(m); return m; };
const tealP = pk(TEAL, 3.2, 200, 0.065), goldP = pk(HI, 3.0, 200, 0.06), pulseP = pk(HI, 4, 2, 0.16);
const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.018, 8, 64), new THREE.MeshBasicMaterial({ color: hdr(GOLD, 2.6), toneMapped: false, transparent: true })); pulseRing.rotation.x = Math.PI / 2; scene.add(pulseRing);
// route helpers: agent curve then spine centre line
function routeUp(n) { const pts = n.c.curve.getSpacedPoints(40); pts.push(new THREE.Vector3(0, n.c.b.y, 0), CROWN.clone().setY(CROWN.y - 0.2)); return new THREE.CurvePath().add ? mkPath(pts) : null; }
function mkPath(pts) { const p = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) p.add(new THREE.LineCurve3(pts[i], pts[i + 1])); return p; }
nodes.forEach(n => { n.up = routeUp(n); const pts = n.up.getSpacedPoints(200).reverse(); n.down = mkPath(pts); n.upLen = n.up.getLength(); n.downLen = n.down.getLength(); });
const downAll = mkPath([CROWN.clone().setY(CROWN.y - 0.2), new THREE.Vector3(0, Y0 - 0.2, 0)]);
const VT = 5.2, VG = 5.0, PT = 3, PG = 5, PP = 5, VP = 6.5, FILL0 = 1.9, FILLD = 9.5;
function setP(m, i, p, s) { M4.compose(p, Qt.identity(), S3.set(s, s, s)); m.setMatrixAt(i, M4); }

// ---------- per-frame update (pure function of t, so capture is deterministic) ----------
const tmp = new THREE.Vector3();
function update(t) {
  const lt = mod(t, L);
  beamMat.uniforms.uT.value = t; haloMat.uniforms.uT.value = t;
  coreLight.position.set(0, Y0 + mod(t * 0.6, Y1 - Y0), 0);
  // spine particles: slow upward drift + swirl; integer laps per loop for seamless loops
  for (let i = 0; i < NP; i++) { const a = pBase[i * 4], r = pBase[i * 4 + 1], y0 = pBase[i * 4 + 2], sp = Math.round(pBase[i * 4 + 3] * 2) ;
    const y = Y0 - 0.6 + mod(y0 + sp * lt / L, 1) * (Y1 - Y0 + 1.6); const aa = a + lt / L * Math.PI * 2 * (r < 0.8 ? 1 : -1);
    pPos[i * 3] = Math.cos(aa) * r; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = Math.sin(aa) * r; }
  pGeo.attributes.position.needsUpdate = true;
  for (let i = 0; i < ND; i++) { dPos[i * 3] = dBase[i * 3] + Math.sin(lt / L * Math.PI * 2 + i) * 0.25; dPos[i * 3 + 1] = dBase[i * 3 + 1] + Math.sin(lt / L * Math.PI * 4 + i * 1.7) * 0.18; dPos[i * 3 + 2] = dBase[i * 3 + 2]; }
  dGeo.attributes.position.needsUpdate = true;
  for (let i = 0; i < NS; i++) { const [a, y, ph] = sBase[i]; const tw = Math.max(0, Math.sin((lt - ph) / L * Math.PI * 2 * 3)); sPos.set([Math.cos(a) * 0.12, y + mod(lt * 0.15, 0.6), Math.sin(a) * 0.12], i * 3); sAlpha[i] = tw; }
  sGeo.attributes.position.needsUpdate = true; sMat.opacity = 0.35 + 0.35 * Math.sin(lt / L * Math.PI * 2 * 5) ** 2;
  // engine pulse
  const dtp = mod(lt - 0.3, PP); const py = Y0 + dtp * VP; let pc = 0;
  if (py < CROWN.y) { tmp.set(0, py, 0); setP(pulseP, 0, tmp, 1); pc = 1; pulseRing.visible = true; pulseRing.position.y = py; pulseRing.material.opacity = Math.min(1, dtp / .25) * .8; pulseRing.scale.setScalar(1 + 0.15 * Math.sin(dtp * 6)); } else pulseRing.visible = false;
  pulseP.count = pc; pulseP.instanceMatrix.needsUpdate = true;
  engGlowMat.opacity = 0.16 + 0.22 * bump(dtp, .12, .6); engRingMat.color.copy(hdr(GOLD, 1.2 + 1.2 * bump(dtp, .1, .6)));
  // crown glow when teal arrives / pulse arrives
  let crownB = bump(mod(lt - 0.3 - (CROWN.y - Y0) / VP, PP), .1, .8);
  // agents
  let ti = 0, gi = 0;
  nodes.forEach((n, k) => {
    let g = 0;
    const dt = mod(lt - n.ph[0], PT); g = Math.max(g, .5 * bump(dt));
    for (let r = 0; r < 3; r++) { const d = (dt + r * PT) * VT; if (d < n.upLen) { for (let tr = 0; tr < 4; tr++) { const dd = d - tr * 0.13; if (dd < 0) break; setP(tealP, ti++, n.up.getPointAt(dd / n.upLen, tmp), 1 - tr * 0.22); } } }
    crownB = Math.max(crownB, .6 * bump(mod(lt - n.ph[0] - n.upLen / VT, PT), .1, .5));
    const dg = mod(lt - n.ph[1], PG);
    for (let r = 0; r < 2; r++) { const d = (dg + r * PG) * VG; if (d < n.downLen) { for (let tr = 0; tr < 4; tr++) { const dd = d - tr * 0.13; if (dd < 0) break; setP(goldP, gi++, n.down.getPointAt(dd / n.downLen, tmp), 1 - tr * 0.22); } } }
    g = Math.max(g, bump(mod(lt - n.ph[1] - n.downLen / VG, PG)));
    g = Math.max(g, .85 * bump(mod(lt - 0.3 - (n.y - Y0) / VP, PP), .12, .8));
    n.mod.edgeMat.opacity = .45 + .55 * g; n.mod.coreMat.color.copy(hdr(n.color, 1.1 + 2.6 * g));
    n.mod.body.material.emissiveIntensity = .05 + .35 * g; n.mod.core.rotation.y = lt / L * Math.PI * 2 * 2; n.mod.core.scale.setScalar(1 + .25 * g);
    n.c.tube.material.opacity = .4 + .5 * g;
  });
  // data flows DOWN into the tracker while it fills
  const fillT = lt - FILL0;
  for (let k = 0; k < 40; k++) { const ts = k * 0.25; if (ts > FILLD + FILL0 - 1.9) break; const age = lt - ts; if (age < 0) continue;
    const dl = downAll.getLength(), d1 = age * 7.5;
    if (d1 < dl) { for (let tr = 0; tr < 3; tr++) { const dd = d1 - tr * 0.15; if (dd < 0) break; setP(goldP, gi++, downAll.getPointAt(dd / dl, tmp), .8 - tr * .2); } }
    else { const u = (d1 - dl) / 3.2; if (u < 1) { const day = Math.min(364, Math.floor(365 * Math.max(0, (ts + (dl + 3.2) / 7.5 - FILL0) / FILLD))); const c = cellPos[day];
        tmp.set(c.x * ease(u), Y0 - 0.2 + (GY + 0.5 - Y0 + 0.2) * u + Math.sin(u * Math.PI) * 0.5, c.z * ease(u)); setP(goldP, gi++, tmp, .8); } } }
  tealP.count = ti; goldP.count = gi; tealP.instanceMatrix.needsUpdate = true; goldP.instanceMatrix.needsUpdate = true;
  crownCoreMat.emissiveIntensity = 1.0 + 1.6 * crownB; crownRing.material.color.copy(hdr(GOLD, 1.8 + 2 * crownB));
  crown.rotation.y = lt / L * Math.PI * 2; crownWire.rotation.y = -lt / L * Math.PI * 4;
  // breathing inbox + off switch
  const b1 = .5 - .5 * Math.cos(lt / 5 * Math.PI * 2), b2 = .5 - .5 * Math.cos((lt / 5 + .5) * Math.PI * 2);
  inbox.edgeMat.opacity = .3 + .6 * b1; inbox.coreMat.color.copy(hdr(TEAL, .8 + 1.8 * b1)); inbox.body.material.emissiveIntensity = .05 + .25 * b1;
  offsw.edgeMat.opacity = .3 + .6 * b2; offsw.coreMat.color.copy(hdr(RED, .8 + 1.6 * b2)); offsw.body.material.emissiveIntensity = .05 + .25 * b2;
  // rotating 1% ring + engine inner ring
  loopRing.rotation.y = -lt / L * Math.PI * 2; engRing2.rotation.z = lt / L * Math.PI * 2 * 2;
  // tracker: cubes rise as days fill, hold, then gently reset
  const reset = lt > 13 ? ease((lt - 13) / 2) : 0; const filled = Math.max(0, Math.min(1, fillT / FILLD)) * 365;
  for (let i = 0; i < DAYS.length; i++) { const p = cellPos[i]; const tf = FILL0 + FILLD * i / 365; const u = ease((lt - tf) / 0.6) * (1 - reset);
    const hgt = Math.max(0.001, H[DAYS[i].st] * u); Qt.setFromAxisAngle(V3.set(0, 1, 0), -p.a);
    M4.compose(V3.set(p.x, GY, p.z), Qt, S3.set(u > 0 ? 1 : 0.0001, hgt, u > 0 ? 1 : 0.0001)); cubes.setMatrixAt(i, M4);
    M4.compose(V3.set(p.x, GY + hgt + 0.012, p.z), Qt, S3.set(u > 0 ? 1 : 0.0001, 1, u > 0 ? 1 : 0.0001)); cubeEmis.setMatrixAt(i, M4); }
  cubes.instanceMatrix.needsUpdate = true; cubeEmis.instanceMatrix.needsUpdate = true;
  const nShow = Math.floor(filled * (1 - reset)); clGeo.setDrawRange(0, Math.max(0, reset > 0 ? Math.floor(365 * (1 - reset)) : nShow));
  const hi = Math.max(0, Math.min(364, (reset > 0 ? Math.floor(365 * (1 - reset)) : nShow) - 1)); clHead.position.copy(cl[hi]); clHead.visible = nShow > 1 && reset < .98;
}
function cameraAt(t) {      // capture camera: slow orbit + gentle bob
  const a = 0.35 + t * (Math.PI * 2 / 60), r = 33;
  camera.position.set(Math.sin(a) * r, 4.0 + Math.sin(t * Math.PI * 2 / 15) * 0.6, Math.cos(a) * r);
  camera.lookAt(0, 0.15, 0);
}
const P1 = new THREE.Vector3(), P2 = new THREE.Vector3(), CP = new THREE.Vector3();
function layoutLabels() {
  const yaw = Math.atan2(camera.position.x, camera.position.z); billboards.forEach(b => b.rotation.y = yaw);
  camera.getWorldPosition(CP);
  nodes.forEach(n => { const el = n.lab.element; P1.copy(n.pos).project(camera); P2.set(0, n.pos.y, 0).project(camera);
    const right = P1.x >= P2.x; n.lab.center.set(right ? 0 : 1, 0.5); el.classList.toggle('r', right); el.classList.toggle('l', !right);
    const behind = n.pos.distanceTo(CP) > Math.hypot(CP.x, CP.z) + 0.4; el.style.opacity = behind ? 0.5 : 1;
    n.sy = (-P1.y * .5 + .5) * innerHeight; n.side = right; });
  // keep labels on the same side from stacking: push apart in screen space
  for (const side of [true, false]) { const arr = nodes.filter(n => n.side === side).sort((a, b) => a.sy - b.sy); let last = -1e9;
    arr.forEach(n => { const want = Math.max(n.sy, last + 50); n.lab.element.style.marginTop = ((want - n.sy) * 2) + 'px'; last = want; }); }
}
function render() { layoutLabels(); composer.render(); labels.render(scene, camera); }
function resize() { const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); composer.setSize(w, h); labels.setSize(w, h); bloom.setSize(w, h); }
addEventListener('resize', resize);
if (CAPTURE) {
  window.renderAt = (t, camT = t) => { update(t); cameraAt(camT); render(); return true; };
  document.fonts.ready.then(() => { window.READY = true; });
} else {
  const clock = new THREE.Clock(); const speed = REDUCED ? 0.35 : 1;
  cameraAt(0); controls.update();
  (function loop() { const t = clock.getElapsedTime() * speed; update(t);
    if (!REDUCED) controls.target.y = 0.2 + Math.sin(t * Math.PI * 2 / 15) * 0.25;
    controls.update(); render(); requestAnimationFrame(loop); })();
}
