/* KLIEO QUANTUM — the colonnade of Elysium (three.js)
   A marble walk toward the temple gate; scroll carries the camera through the doors into light. */
import * as THREE from "../vendor/three.module.min.js";

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export function start() {
  const canvas = document.getElementById("temple");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (e) {
    document.documentElement.classList.add("no-webgl");
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xeee6d4, 40, 150);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);

  /* ---------- sky ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x8fa9c2) }, mid: { value: new THREE.Color(0xc9d6df) }, bottom: { value: new THREE.Color(0xf4ecda) } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(bottom, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h)); gl_FragColor = vec4(c,1.0);\n#include <colorspace_fragment>\n}"
    })
  );
  scene.add(sky);

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0xe4ecf4, 0xd9caa8, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(28, 48, 0);
  sun.target.position.set(0, 0, -40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 200 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  /* ---------- materials ---------- */
  const marble = new THREE.MeshStandardMaterial({ color: 0xd8cfbb, roughness: 0.82, metalness: 0 });
  const marbleLight = new THREE.MeshStandardMaterial({ color: 0xe6dfcf, roughness: 0.9 });
  const marbleDoor = new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc8a25a, roughness: 0.32, metalness: 0.9, emissive: 0x3a2a08, emissiveIntensity: 0.4 });

  /* ---------- ground & path ---------- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0xe3d7bd, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const slabGeo = new THREE.BoxGeometry(3.9, 0.12, 3.9);
  const slabs = new THREE.InstancedMesh(slabGeo, marbleLight, 3 * 26);
  const m4 = new THREE.Matrix4();
  let si = 0;
  for (let r = 0; r < 26; r++) for (let c = -1; c <= 1; c++) {
    m4.makeTranslation(c * 4, 0.06, 14 - r * 4);
    slabs.setMatrixAt(si++, m4);
  }
  slabs.receiveShadow = true;
  scene.add(slabs);

  /* ---------- columns (instanced, fluted shafts) ---------- */
  function flutedShaft() {
    const g = new THREE.CylinderGeometry(0.78, 0.9, 10, 72, 1, false);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.z, v.x), r = Math.hypot(v.x, v.z);
      if (r < 0.01) continue;
      const k = 1 - 0.045 * Math.pow(Math.abs(Math.cos(a * 10)), 0.6);
      p.setXYZ(i, Math.cos(a) * r * k, v.y, Math.sin(a) * r * k);
    }
    g.computeVertexNormals();
    return g;
  }
  const parts = [
    [new THREE.BoxGeometry(2.4, 0.5, 2.4), 0.25],
    [new THREE.CylinderGeometry(1.0, 1.08, 0.36, 40), 0.68],
    [flutedShaft(), 5.86],
    [new THREE.CylinderGeometry(1.18, 0.82, 0.55, 40), 11.13],
    [new THREE.BoxGeometry(2.5, 0.45, 2.5), 11.63]
  ];
  const colPos = [];
  for (let i = 0; i < 10; i++) {
    colPos.push([-6.5, 8 - i * 9.2], [6.5, 8 - i * 9.2]);
  }
  colPos.push([-14, -6], [14, -14], [-15, -40], [15, -52]); // outer ruins
  parts.forEach(([geo, y]) => {
    const im = new THREE.InstancedMesh(geo, marble, colPos.length);
    colPos.forEach(([x, z], i) => {
      const outer = i >= 20;
      const s = outer ? 0.85 : 1;
      m4.compose(new THREE.Vector3(x, y * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im);
  });

  /* ---------- the gate ---------- */
  const gate = new THREE.Group();
  gate.position.z = -94;
  scene.add(gate);
  [[24, 0.4, 9, 0.2], [21, 0.4, 7.6, 0.6], [18, 0.4, 6.2, 1.0]].forEach(([w, h, d, y]) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), marbleLight);
    step.position.set(0, y, 0.5); step.receiveShadow = true; step.castShadow = true; gate.add(step);
  });
  const pierGeo = new THREE.BoxGeometry(2.6, 12.8, 2.8);
  [-6.05, 6.05].forEach((x) => { const m = new THREE.Mesh(pierGeo, marble); m.position.set(x, 7.6, 0); m.castShadow = m.receiveShadow = true; gate.add(m); });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(16.4, 2, 3.4), marble);
  lintel.position.set(0, 15, 0); lintel.castShadow = true; gate.add(lintel);
  const triShape = new THREE.Shape();
  triShape.moveTo(-8.6, 0); triShape.lineTo(8.6, 0); triShape.lineTo(0, 3.6); triShape.closePath();
  const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(triShape, { depth: 3, bevelEnabled: false }), marble);
  ped.position.set(0, 16, -1.5); ped.castShadow = true; gate.add(ped);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(17.6, 0.35, 3.8), marbleLight);
  cornice.position.set(0, 16.1, 0); gate.add(cornice);
  // side walls so the opening is the only light
  [-14, 14].forEach((x) => { const w = new THREE.Mesh(new THREE.BoxGeometry(14, 14, 2), marbleLight); w.position.set(x, 8.2, -0.8); w.receiveShadow = true; gate.add(w); });

  // light behind the doors
  const lightPlane = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 12.8), new THREE.MeshBasicMaterial({ color: 0xfff6dc, toneMapped: false, fog: false }));
  lightPlane.position.set(0, 7.6, -1.2);
  gate.add(lightPlane);

  // doors on hinges
  const doorGeo = new THREE.BoxGeometry(4.75, 12.8, 0.35);
  function door(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 4.75, 7.6, 0.6);
    const d = new THREE.Mesh(doorGeo, marbleDoor);
    d.position.x = -side * 2.375; d.castShadow = true; d.receiveShadow = true;
    pivot.add(d);
    // gold inlay panels
    for (let k = 0; k < 2; k++) {
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.8, 0.05), new THREE.MeshStandardMaterial({ color: 0xded7c7, roughness: 0.5 }));
      inlay.position.set(-side * 2.375, k ? -2.9 : 2.9, 0.2);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 6, 4), gold);
      frame.scale.set(4.6, 6.6, 1); frame.rotation.z = Math.PI / 4;
      frame.position.copy(inlay.position); frame.position.z += 0.03;
      pivot.add(inlay, frame);
    }
    gate.add(pivot);
    return pivot;
  }
  const doorL = door(-1), doorR = door(1);

  /* ---------- the quantum orb ---------- */
  const orbGroup = new THREE.Group();
  orbGroup.position.set(0, 7.8, -88.5);
  scene.add(orbGroup);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(1.05, 48, 32), new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffe2a0, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.2 }));
  orbGroup.add(orb);
  const rings = [];
  [[2.3, 0.035, 1.2, 0.3], [3.1, 0.022, -0.5, 0.9], [1.7, 0.025, 0.4, -1.1]].forEach(([r, t, rx, rz]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 12, 160), gold);
    ring.rotation.set(rx, 0, rz); orbGroup.add(ring); rings.push(ring);
  });
  const orbLight = new THREE.PointLight(0xffdc9a, 40, 30, 1.6);
  orbGroup.add(orbLight);

  function glowTexture(inner, outer) {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d"), grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, inner); grd.addColorStop(0.35, outer); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture("rgba(255,250,230,1)", "rgba(255,226,160,.35)"), transparent: true, depthWrite: false, fog: false }));
  halo.scale.set(9, 9, 1);
  orbGroup.add(halo);

  /* ---------- clouds ---------- */
  function cloudTexture(seed) {
    const c = document.createElement("canvas"); c.width = 512; c.height = 256;
    const g = c.getContext("2d");
    let s = seed; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 22; i++) {
      const x = 90 + rnd() * 330, y = 120 + (rnd() - 0.5) * 70, r = 40 + rnd() * 70;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, "rgba(255,255,255,.95)"); grd.addColorStop(0.6, "rgba(255,255,255,.55)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTexture(i * 77 + 3), transparent: true, depthWrite: false, fog: false, opacity: 0.85 }));
    const side = i % 2 ? 1 : -1;
    sp.position.set(side * (20 + Math.random() * 70), 18 + Math.random() * 40, -60 - Math.random() * 160);
    const s = 40 + Math.random() * 50; sp.scale.set(s, s / 2, 1);
    sp.userData.v = 0.4 + Math.random() * 0.6;
    scene.add(sp); clouds.push(sp);
  }

  /* ---------- floating marble fragments ---------- */
  const frags = [];
  const fragGeo = [new THREE.DodecahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 0), new THREE.BoxGeometry(1.4, 1.4, 1.4)];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(fragGeo[i % 3], new THREE.MeshStandardMaterial({ color: 0xe0d8c6, roughness: 0.75, flatShading: true }));
    const side = i % 2 ? 1 : -1;
    m.position.set(side * (3 + Math.random() * 12), 3 + Math.random() * 11, 10 - Math.random() * 95);
    const s = 0.3 + Math.random() * 0.6; m.scale.setScalar(s);
    m.castShadow = true;
    m.userData = { y: m.position.y, ph: Math.random() * 6.28, rs: (Math.random() - 0.5) * 0.6 };
    scene.add(m); frags.push(m);
  }

  /* ---------- gold dust ---------- */
  const N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 30; pos[i * 3 + 1] = Math.random() * 18; pos[i * 3 + 2] = 16 - Math.random() * 110; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xb08a43, size: 0.07, transparent: true, opacity: 0.75, depthWrite: false }));
  scene.add(dust);

  /* ---------- interaction ---------- */
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener("pointermove", (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });
  let enterT = null;
  addEventListener("klieo:enter", () => { enterT = performance.now(); });
  if (!document.body.classList.contains("is-loading")) enterT = performance.now() - 5000;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 72 : 55;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();

  const hero = document.getElementById("hero");
  const clock = new THREE.Clock();
  const look = new THREE.Vector3();
  let smoothP = 0;

  function frame() {
    requestAnimationFrame(frame);
    const r = hero.getBoundingClientRect();
    if (r.bottom < -50) return; // hero off-screen: rest
    const t = clock.getElapsedTime();
    const target = window.__klieoProgress || 0;
    smoothP += (target - smoothP) * 0.08;
    const p = smoothP;

    // entrance dolly after the intro
    const e = enterT == null ? 0 : Math.min(1, (performance.now() - enterT) / 3200);
    const intro = 1 - (1 - Math.pow(1 - e, 3));

    mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05;
    const walk = smooth(0, 1, p);
    const z = lerp(18, -80, walk) + intro * 16;
    camera.position.set(mouse.sx * 2.2 + Math.sin(t * 0.3) * 0.15, lerp(4.2, 7.4, walk) + intro * 3 - mouse.sy * 1.2 + Math.sin(t * 0.5) * 0.06, z);
    look.set(mouse.sx * 4, lerp(6.8, 7.8, walk), -94);
    camera.lookAt(look);

    // doors open, light floods
    const open = smooth(0.3, 0.72, p);
    doorL.rotation.y = open * 1.75;
    doorR.rotation.y = -open * 1.75;
    const flood = smooth(0.45, 1, p);
    renderer.toneMappingExposure = 1.05 + flood * 1.6;
    orb.material.emissiveIntensity = 0.9 + flood * 2.5 + Math.sin(t * 2) * 0.1;
    orbLight.intensity = 40 + flood * 160;
    halo.scale.setScalar(9 + flood * 30 + Math.sin(t * 1.6) * 0.4);

    orbGroup.position.y = 7.8 + Math.sin(t * 0.9) * 0.25;
    orb.rotation.y = t * 0.4;
    rings[0].rotation.y = t * 0.5; rings[1].rotation.x = t * 0.3; rings[2].rotation.z = -t * 0.7;

    clouds.forEach((c) => { c.position.x += c.userData.v * 0.01; if (c.position.x > 110) c.position.x = -110; });
    frags.forEach((m) => { m.position.y = m.userData.y + Math.sin(t * 0.6 + m.userData.ph) * 0.5; m.rotation.x += m.userData.rs * 0.01; m.rotation.y += m.userData.rs * 0.013; });
    dust.rotation.y = Math.sin(t * 0.05) * 0.02;
    dust.position.y = Math.sin(t * 0.2) * 0.3;

    renderer.render(scene, camera);
  }
  frame();
}
