/* Sleepyhead – 3D planets
   Renders the moon, Saturn and Uranus (GLB models) on a transparent WebGL canvas that sits
   between the 2D star field (#sky) and the colour tint (#tint).

   Needs to be served over http(s) – browsers block module scripts and GLB requests on file://.
   Models are expected in ./models/ beside this file. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ---------- Config ---------- */
const MODEL_DIR = 'models/';

// One sun for the whole sky: direction *towards* the sun (x right, y up, z towards the viewer).
// At rest it sits upper left and slightly in front, so every body shows a gibbous phase lit from the same side.
// The cursor swings it around that resting position (see updateSun); it always stays in front, so no body goes fully dark.
const SUN_BASE = new THREE.Vector3(-.8, .6, .65);
const SUN = SUN_BASE.clone().normalize();
const SUN_FROM_CURSOR = { x: 2, y: 1.4 }; // how far the light swings from one side of the screen to the other

// Master light strength: 1 = the original look, lower = dimmer planets (scales the sun and the fill together).
const LIGHT = .7;

// When the cursor has been still for a while (app.js adds body.idle, the same moment the greeting and the
// Preferences button fade out) the lights ease down to this fraction of their strength, and ease back on any movement.
const IDLE_LIGHT = .3;
const FADE_OUT = 1, FADE_IN = .6; // seconds (time constants) to dim and to brighten again

const SPIN_FROM_CURSOR = 1.1; // radians of extra spin from one side of the screen to the other
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* fx, fy – position as a fraction of the viewport; r – radius as a fraction of min(width, height);
   depth – parallax in px; unit – the model's own radius, used to scale it to r;
   period – seconds per rotation; phase – starting rotation. */
const BODIES = {
  moon: {
    file: 'moon.glb', fx: .13, fy: .30, r: .055, depth: 26, unit: 1.2718640566,
    period: 180, phase: 0, gain: 1.6, drift: 8, wobble: .02,
    halo: { color: [.72, .77, 1], glow: .15, rim: 0, fall: 2.8, ext: 2.8 }
  },
  saturn: {
    file: 'saturn.glb', fx: .86, fy: .64, r: .055, depth: 38, unit: 500,
    period: 70, phase: 1, gain: .8, drift: 11, wobble: .025,
    open: .42, roll: .38, // ring opening (radians, tilt towards the viewer) and on-screen roll
    halo: { color: [1, .79, .55], glow: .09, rim: .1, fall: 3, ext: 2.6 }
  },
  uranus: {
    file: 'uranus.glb', fx: .68, fy: .17, r: .024, depth: 16, unit: 500,
    period: 90, phase: 2, gain: 1.3, drift: 5, wobble: .03,
    open: .3, roll: 1.71, // Uranus lies on its side: 98° axial tilt
    halo: { color: [.5, .82, 1], glow: .16, rim: .55, fall: 4, ext: 2.4 }
  }
};

/* ---------- Renderer, camera, lights ---------- */
const cv = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'low-power' });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; // keeps the textures' own colours
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
// Orthographic, 1 world unit = 1 CSS px, so every body is seen from exactly the same angle.
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
camera.position.z = 3000;

const SUN_DIST = 1500;
const sun = new THREE.DirectionalLight(0xfff1de, 3.3 * LIGHT);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -.0004;
sun.shadow.normalBias = .6;
sun.shadow.radius = 2;
scene.add(sun, sun.target);

// Faint cool fill from the opposite side – picks up the indigo of the sky so the night side is never dead black.
const fill = new THREE.DirectionalLight(0x5a66d8, .32 * LIGHT);
fill.position.set(SUN.x * -1, SUN.y * -1, -.2).normalize().multiplyScalar(SUN_DIST); // kept opposite the sun in updateSun
scene.add(fill);
const ambient = new THREE.AmbientLight(0x20285e, .55 * LIGHT);
scene.add(ambient);

/* ---------- Helpers ---------- */
// Every model gets the same matte shading model, so no body looks glossier than the others.
function matte(src, gain = 1, extra) {
  const m = new THREE.MeshLambertMaterial({ map: src.map, ...extra });
  m.color.setScalar(gain); // per-body albedo gain: the Moon's real albedo is far darker than a gas giant's, and would otherwise vanish against the sky
  if (m.map) m.map.anisotropy = aniso;
  return m;
}

// Soft glow behind/around a body: outside the limb a halo, inside the limb an atmospheric rim.
// Both fade towards the dark side, so the glow follows the same sun as the lighting.
function makeHalo(h) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
    uniforms: {
      uColor: { value: new THREE.Vector3(...h.color) },
      uSun: { value: new THREE.Vector2(SUN.x, SUN.y).normalize() },
      uGlow: { value: h.glow }, uRim: { value: h.rim }, uFall: { value: h.fall }, uExt: { value: h.ext }
    },
    vertexShader: `
      uniform float uExt; varying vec2 vP;
      void main(){ vP = position.xy * uExt; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uColor; uniform vec2 uSun; uniform float uGlow, uRim, uFall, uExt; varying vec2 vP;
      void main(){
        float d = length(vP);
        float lit = mix(.3, 1., smoothstep(-.4, .9, dot(vP / max(d, 1e-4), uSun)));
        float a = d < 1.
          ? uRim * pow(1. - sqrt(1. - d * d), 3.)
          : uGlow * exp(-(d - 1.) * uFall);
        a *= lit * (1. - smoothstep(.8 * uExt, uExt, d)); // no hard edge at the quad's border
        gl_FragColor = vec4(uColor * a, a);
      }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.renderOrder = 10;
  return mesh;
}

/* ---------- Build each body ---------- */
// root (screen position) > tilt (axial tilt / ring opening) > spin (rotation) > model
const made = {};
function assemble(key, gltf) {
  const c = BODIES[key];
  const root = new THREE.Group(), tilt = new THREE.Group(), spin = new THREE.Group(), holder = new THREE.Group();
  tilt.rotation.order = 'ZXY';
  tilt.rotation.set(c.open ?? .12, 0, c.roll ?? .12); // Moon: a gentle 6.7° axial lean
  if (key === 'moon') tilt.rotation.set(0, 0, .117);

  let rings = [];
  if (key === 'saturn') {
    // The planet spins; the ring meshes (the two transparent ones) stay put.
    const kids = [...gltf.scene.children];
    for (const k of kids) {
      const mesh = k.isMesh ? k : null;
      if (mesh && mesh.material.transparent) rings.push(mesh); else spin.add(k);
    }
    const tex = rings[0].material.map;
    tex.anisotropy = aniso;
    const shadowMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: .4 });
    for (const r of rings) {
      r.material = matte(r.material, c.gain, { transparent: true, depthWrite: false });
      r.material.shadowSide = THREE.DoubleSide;
      r.customDepthMaterial = shadowMat;
      r.castShadow = r.receiveShadow = true;
      r.renderOrder = 2;
      tilt.add(r); // rings share the planet's tilt but not its spin
    }
    tilt.add(spin);
    holder.add(tilt);
  } else {
    spin.add(gltf.scene);
    tilt.add(spin);
    holder.add(tilt);
  }

  const planet = [];
  spin.traverse(o => { if (o.isMesh) planet.push(o); });
  for (const o of planet) {
    o.material = matte(o.material, c.gain);
    o.castShadow = o.receiveShadow = true;
  }

  root.add(holder);
  const halo = makeHalo(c.halo);
  root.add(halo);
  scene.add(root);
  // Idle drift: each body gets its own slow, out-of-step wander, so nothing moves in unison or on a loop you can spot.
  const rnd = (a, z) => a + Math.random() * (z - a);
  const drift = { p: Array.from({ length: 8 }, () => rnd(0, 6.283)), w: [rnd(.05, .09), rnd(.11, .19), rnd(.06, .1), rnd(.12, .2), rnd(.04, .07), rnd(.09, .15)] };
  made[key] = { c, root, holder, spin, tilt, halo, drift, base: tilt.rotation.clone(), R: 1 };
}

/* ---------- Layout & animation ---------- */
let W = 1, H = 1, mx = .5, my = .5, sx = .5, sy = .5;

function layout() {
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  camera.left = -W / 2; camera.right = W / 2; camera.top = H / 2; camera.bottom = -H / 2;
  camera.updateProjectionMatrix();
  for (const b of Object.values(made)) {
    b.R = Math.min(W, H) * b.c.r;
    b.holder.scale.setScalar(b.R / b.c.unit);
    b.halo.scale.setScalar(b.R * b.c.halo.ext);
    b.halo.position.z = b.R * 1.2;
  }
  // The shadow camera only needs to cover Saturn and its rings; everything else lies outside it and is simply lit.
  const s = made.saturn;
  if (s) {
    const e = s.R * 2.5, cam = sun.shadow.camera;
    cam.left = -e; cam.right = e; cam.top = e; cam.bottom = -e;
    cam.near = SUN_DIST - e * 1.1; cam.far = SUN_DIST + e * 1.1;
    cam.updateProjectionMatrix();
  }
}

// Two sines at unrelated speeds: smooth, never quite repeating, and never mechanical.
const wander = (t, w1, w2, p1, p2) => .62 * Math.sin(t * w1 + p1) + .38 * Math.sin(t * w2 + p2);

let dim = 1; // 1 = awake, IDLE_LIGHT = resting
function updateDim(dt) {
  const B = document.body, resting = B.classList.contains('idle') && !B.classList.contains('pm'), target = resting ? IDLE_LIGHT : 1;
  dim += (target - dim) * (1 - Math.exp(-dt / (resting ? FADE_OUT : FADE_IN)));
  sun.intensity = 3.3 * LIGHT * dim;
  fill.intensity = .32 * LIGHT * dim;
  ambient.intensity = .55 * LIGHT * dim;
  for (const b of Object.values(made)) { // the glows dim with the light
    const u = b.halo.material.uniforms;
    u.uGlow.value = b.c.halo.glow * dim;
    u.uRim.value = b.c.halo.rim * dim;
  }
}

function updateSun(t) {
  const calm = REDUCED ? 0 : 1;
  const wx = calm * .05 * wander(t, .067, .131, 1.3, 4.1), wy = calm * .04 * wander(t, .083, .149, 2.2, 0.7); // the light drifts a touch on its own
  SUN.set(SUN_BASE.x + (sx - .5) * SUN_FROM_CURSOR.x + wx, SUN_BASE.y - (sy - .5) * SUN_FROM_CURSOR.y + wy, SUN_BASE.z).normalize();
  fill.position.set(-SUN.x, -SUN.y, -.2).normalize().multiplyScalar(SUN_DIST);
  for (const b of Object.values(made)) b.halo.material.uniforms.uSun.value.set(SUN.x, SUN.y).normalize();
}

let last = 0;
function frame(ts) {
  const t = ts / 1000, dt = Math.min(.1, t - last);
  last = t;
  sx += (mx - sx) * .05;
  sy += (my - sy) * .05;
  updateSun(t);
  updateDim(dt);
  const calm = REDUCED ? 0 : 1;
  for (const [key, b] of Object.entries(made)) {
    const d = b.drift, a = b.c.drift * calm;
    const x = b.c.fx * W - (sx - .5) * b.c.depth + a * wander(t, d.w[0], d.w[1], d.p[0], d.p[1]),
      y = b.c.fy * H - (sy - .5) * b.c.depth * .6 + a * .7 * wander(t, d.w[2], d.w[3], d.p[2], d.p[3]);
    b.root.position.set(x - W / 2, H / 2 - y, 0);
    // a faint wobble of the axis / ring tilt (on the Moon it is libration)
    const k = b.c.wobble * calm;
    b.tilt.rotation.x = b.base.x + k * wander(t, d.w[4], d.w[5], d.p[4], d.p[5]);
    b.tilt.rotation.z = b.base.z + k * .8 * wander(t, d.w[5], d.w[4], d.p[6], d.p[7]);
    if (!REDUCED) b.spin.userData.a = (b.spin.userData.a ?? b.c.phase) + dt * Math.PI * 2 / b.c.period;
    b.spin.rotation.y = (b.spin.userData.a ?? b.c.phase) + (sx - .5) * SPIN_FROM_CURSOR;
    if (key === 'saturn') {
      sun.target.position.copy(b.root.position);
      sun.position.copy(b.root.position).addScaledVector(SUN, SUN_DIST);
    }
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

addEventListener('pointermove', e => { mx = e.clientX / W; my = e.clientY / H; });
addEventListener('resize', layout);

/* ---------- Go ---------- */
const loader = new GLTFLoader();
const results = await Promise.allSettled(
  Object.entries(BODIES).map(async ([key, c]) => assemble(key, await loader.loadAsync(MODEL_DIR + c.file)))
);
results.forEach(r => { if (r.status === 'rejected') console.warn('Sleepyhead: could not load a model –', r.reason); });
if (!Object.keys(made).length) {
  console.warn('Sleepyhead: no planets loaded. Serve the folder over http (e.g. "npx serve") and check the models/ folder.');
} else {
  layout();
  requestAnimationFrame(frame);
  requestAnimationFrame(() => cv.classList.add('on'));
  document.documentElement.dataset.planets = 'ready';
}
