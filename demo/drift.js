// A tiny drift demo for the website. Original low-poly shapes, not the game itself.
import * as THREE from "three";

const CARS = [
  { name: "Boxer Six", colour: 0xff5a1f, top: 46, accel: 22, grip: 7.5 },
  { name: "Screaming V10", colour: 0xf2c200, top: 54, accel: 26, grip: 6.5 },
  { name: "Hot Hatch", colour: 0x2f7bff, top: 40, accel: 25, grip: 9 },
];
const HALF = 9; // half the road width

export function createDemo(box, hud) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  box.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf08a5d, 140, 520);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 1400);

  // Sunset sky
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec3 p;void main(){float h=normalize(p).y;vec3 c=mix(vec3(.95,.52,.34),vec3(.42,.2,.38),smoothstep(0.,.22,h));c=mix(c,vec3(.05,.07,.16),smoothstep(.18,.7,h));float s=distance(normalize(p),normalize(vec3(.6,.11,-.8)));c+=vec3(1.,.75,.4)*(smoothstep(.07,.06,s)+.25*smoothstep(.4,0.,s));gl_FragColor=vec4(c,1.);}",
  })));
  scene.add(new THREE.HemisphereLight(0xffd2b0, 0x2b2440, 1.5));
  const sun = new THREE.DirectionalLight(0xffc490, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 200 });
  scene.add(sun, sun.target);

  const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...extra });

  // Track
  const curve = new THREE.CatmullRomCurve3([[0,0],[90,-5],[150,40],[130,110],[60,100],[20,150],[-70,160],[-130,100],[-90,50],[-140,-10],[-90,-60]].map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "centripetal");
  const N = 600;
  const pts = curve.getSpacedPoints(N).slice(0, N);
  const tan = pts.map((_, i) => pts[(i + 1) % N].clone().sub(pts[(i + N - 1) % N]).normalize());
  const side = tan.map(t => new THREE.Vector3(-t.z, 0, t.x));
  function ribbon(from, to, y, colour, every) {
    const v = [], c = [], col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      col.set(colour(i));
      if (every && !every(i)) continue;
      const q = (k, o) => [pts[k].x + side[k].x * o, y, pts[k].z + side[k].z * o];
      for (const p of [q(i, from), q(i, to), q(j, from), q(j, from), q(i, to), q(j, to)]) { v.push(...p); c.push(col.r, col.g, col.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    scene.add(m);
  }
  ribbon(-HALF, HALF, 0.02, i => (i % 20 < 10 ? 0x2b2d33 : 0x292b31));
  ribbon(-HALF - 1.4, -HALF, 0.05, i => (i % 8 < 4 ? 0xff5a1f : 0xf3f4f2));
  ribbon(HALF, HALF + 1.4, 0.05, i => (i % 8 < 4 ? 0xff5a1f : 0xf3f4f2));
  ribbon(-0.2, 0.2, 0.06, () => 0xf3f4f2, i => i % 10 < 5);
  ribbon(-HALF, HALF, 0.07, () => 0xf3f4f2, i => i < 3);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), mat(0x8a5a48));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  scene.add(ground);

  // Scenery
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clear = (x, z, gap) => pts.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > gap * gap);
  function scatter(geo, material, count, gap, place) {
    const mesh = new THREE.InstancedMesh(geo, material, count), o = new THREE.Object3D();
    for (let n = 0; n < count;) {
      const x = rand() * 460 - 225, z = rand() * 420 - 160;
      if (!clear(x, z, gap)) continue;
      place(o, x, z); o.updateMatrix(); mesh.setMatrixAt(n++, o.matrix);
    }
    mesh.castShadow = true;
    scene.add(mesh);
  }
  scatter(new THREE.ConeGeometry(2.6, 9, 6), mat(0x2f5d4a), 320, HALF + 7, (o, x, z) => { const s = 0.6 + rand(); o.position.set(x, 4.5 * s, z); o.scale.setScalar(s); });
  scatter(new THREE.DodecahedronGeometry(3), mat(0x6d4a55), 120, HALF + 8, (o, x, z) => { o.position.set(x, 0.5, z); o.rotation.set(rand() * 3, rand() * 3, 0); o.scale.setScalar(0.4 + rand() * 1.4); });
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2, h = 50 + rand() * 90;
    const m = new THREE.Mesh(new THREE.ConeGeometry(70 + rand() * 40, h, 5), mat(0x4a2f4d));
    m.position.set(Math.cos(a) * 430, h / 2 - 3, Math.sin(a) * 430 + 40);
    scene.add(m);
  }
  // Glowing boost pads
  const pads = [90, 250, 430].map(i => {
    const g = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const chev = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.4, 3), new THREE.MeshBasicMaterial({ color: 0x3df5ff }));
      chev.scale.z = 0.05; chev.rotation.x = Math.PI / 2; chev.position.z = k * 2.6 - 2.6;
      g.add(chev);
    }
    g.position.set(pts[i].x, 0.15, pts[i].z);
    g.rotation.y = Math.atan2(tan[i].x, tan[i].z);
    scene.add(g);
    return g;
  });

  // Car
  const car = new THREE.Group(), body = new THREE.Group(), wheels = [];
  const paint = mat(CARS[0].colour, { roughness: 0.35, metalness: 0.3 });
  const dark = mat(0x15161a, { roughness: 0.4 });
  const part = (w, h, d, m, x, y, z, parent = body) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    p.position.set(x, y, z); p.castShadow = true; parent.add(p); return p;
  };
  part(2.3, 0.6, 4.6, paint, 0, 0.85, 0);
  const cabin = part(2.0, 0.6, 2.1, dark, 0, 1.42, -0.35);
  const roof = part(1.9, 0.16, 1.4, paint, 0, 1.78, -0.45);
  const wing = part(2.3, 0.12, 0.5, dark, 0, 1.55, -2.15);
  part(0.12, 0.4, 0.2, dark, -0.8, 1.3, -2.15); part(0.12, 0.4, 0.2, dark, 0.8, 1.3, -2.15);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff1c4 }), tail = new THREE.MeshBasicMaterial({ color: 0x881111 });
  for (const x of [-0.75, 0.75]) { part(0.5, 0.18, 0.05, lamp, x, 0.95, 2.31); part(0.6, 0.16, 0.05, tail, x, 0.98, -2.31); }
  const tyre = new THREE.CylinderGeometry(0.52, 0.52, 0.42, 14); tyre.rotateZ(Math.PI / 2);
  for (const [x, z] of [[-1.18, 1.45], [1.18, 1.45], [-1.18, -1.45], [1.18, -1.45]]) {
    const hub = new THREE.Group(); hub.position.set(x, 0.52, z);
    const w = new THREE.Mesh(tyre, dark); w.castShadow = true;
    part(0.46, 0.14, 0.6, mat(0xc9ccd2, { metalness: 0.6 }), 0, 0, 0, w);
    hub.add(w); car.add(hub); wheels.push(hub);
  }
  car.add(body);
  scene.add(car);

  // Skid marks and smoke
  const SKIDS = 500;
  const skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x09090b, transparent: true, opacity: 0.55, depthWrite: false }), SKIDS);
  skid.count = 0; skid.frustumCulled = false; scene.add(skid);
  let skidAt = 0;
  const puffs = Array.from({ length: 60 }, () => {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshBasicMaterial({ color: 0xf6d9cf, transparent: true, depthWrite: false }));
    p.visible = false; p.life = 0; scene.add(p); return p;
  });
  let puffAt = 0;
  const dummy = new THREE.Object3D();

  const keys = { up: false, down: false, left: false, right: false, drift: false };
  const pos = new THREE.Vector3(), vel = new THREE.Vector3();
  let heading, near, lapTime, half, best = 0, score, combo, boost, spec = CARS[0], steer = 0;
  try { best = +localStorage.getItem("sideways-demo-best") || 0; } catch {}

  function reset() {
    near = 4; pos.copy(pts[near]); vel.set(0, 0, 0);
    heading = Math.atan2(tan[near].x, tan[near].z);
    lapTime = 0; half = false; score = 0; combo = 0; boost = 0; skid.count = 0; skidAt = 0;
    camera.position.set(pos.x - tan[near].x * 14, 7, pos.z - tan[near].z * 14);
  }
  function setCar(i) {
    spec = CARS[i]; paint.color.set(spec.colour);
    wing.visible = i !== 2;
    cabin.scale.z = roof.scale.z = i === 2 ? 1.5 : 1;
    cabin.position.z = i === 2 ? -0.8 : -0.35; roof.position.z = i === 2 ? -0.9 : -0.45;
    body.scale.y = i === 1 ? 0.85 : 1;
    reset();
  }

  function step(dt) {
    const fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    let along = vel.dot(fwd), across = vel.dot(right);
    steer += ((keys.right ? 1 : 0) - (keys.left ? 1 : 0) - steer) * Math.min(1, dt * 9);
    boost = Math.max(0, boost - dt);
    const top = spec.top + (boost ? 18 : 0);
    if (keys.up || boost) along += (spec.accel + (boost ? 30 : 0)) * dt * Math.max(0, 1 - along / top);
    if (keys.down) along -= (along > 0 ? 40 : 12) * dt;
    along *= 1 - (keys.up ? 0.08 : 0.5) * dt;
    along = Math.max(-14, along);
    const drifting = keys.drift && along > 10;
    heading -= steer * (drifting ? 2.9 : 2.0) * dt * Math.min(1, Math.abs(along) / 12) * Math.sign(along || 1);
    across *= Math.exp(-(drifting ? 1.3 : spec.grip) * dt);
    vel.copy(fwd).multiplyScalar(along).addScaledVector(right, across);
    pos.addScaledVector(vel, dt);

    // Nearest point of the road; the barriers hold you in.
    let bestD = Infinity, at = near;
    for (let k = -12; k <= 12; k++) {
      const i = (near + k + N) % N, d = pos.distanceToSquared(pts[i]);
      if (d < bestD) { bestD = d; at = i; }
    }
    near = at;
    const off = (pos.x - pts[at].x) * side[at].x + (pos.z - pts[at].z) * side[at].z;
    if (Math.abs(off) > HALF) {
      const over = off - Math.sign(off) * HALF;
      pos.addScaledVector(side[at], -over);
      const out = vel.dot(side[at]);
      if (out * off > 0) { vel.addScaledVector(side[at], -out * 1.3); vel.multiplyScalar(0.96); combo = 0; }
    }
    for (const p of pads) if (pos.distanceToSquared(p.position) < 30) boost = 1.2;

    const slip = Math.abs(across), sliding = slip > 6 && Math.abs(along) > 12;
    if (sliding) { combo += slip * dt * 6; }
    else if (combo) { score += Math.round(combo); combo = 0; }
    if (sliding) for (const x of [-1.1, 1.1]) {
      dummy.position.set(pos.x + right.x * x - fwd.x * 1.5, 0.09, pos.z + right.z * x - fwd.z * 1.5);
      dummy.rotation.set(0, Math.atan2(vel.x, vel.z), 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      skid.setMatrixAt(skidAt, dummy.matrix); skidAt = (skidAt + 1) % SKIDS;
      skid.count = Math.min(SKIDS, skid.count + 1); skid.instanceMatrix.needsUpdate = true;
      const p = puffs[puffAt++ % puffs.length];
      p.position.copy(dummy.position).y = 0.5; p.life = 1; p.visible = true;
    }
    for (const p of puffs) if (p.visible) {
      p.life -= dt * 1.4; p.position.y += dt * 1.5; p.scale.setScalar(2.2 - p.life * 1.5);
      p.material.opacity = Math.max(0, p.life * 0.5); p.visible = p.life > 0;
    }

    lapTime += dt;
    if (at > N * 0.45 && at < N * 0.55) half = true;
    if (half && at < 20) {
      if (!best || lapTime < best) { best = lapTime; try { localStorage.setItem("sideways-demo-best", best); } catch {} }
      lapTime = 0; half = false;
    }

    car.position.copy(pos);
    car.rotation.y = heading;
    body.rotation.z = -steer * Math.min(1, Math.abs(along) / 30) * 0.07;
    wheels.forEach((w, i) => { if (i < 2) w.rotation.y = -steer * 0.45; w.children[0].rotation.x += along * dt / 0.52; });
    tail.color.set(keys.down ? 0xff2a1a : 0x881111);

    const follow = vel.lengthSq() > 30 ? fwd.clone().lerp(vel.clone().normalize(), 0.45).normalize() : fwd;
    const want = pos.clone().addScaledVector(follow, -13); want.y = 6.2;
    camera.position.lerp(want, 1 - Math.exp(-6 * dt));
    camera.lookAt(pos.x + follow.x * 5, 1.4, pos.z + follow.z * 5);
    const fov = (camera.aspect < 1 ? 78 : 60) + Math.abs(along) * 0.22 + (boost ? 8 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();
    sun.position.set(pos.x + 40, 50, pos.z - 30); sun.target.position.copy(pos);
    hud(Math.round(Math.abs(along) * 4.2), lapTime, best, score, Math.round(combo), pts, pos);
  }

  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => { resize(); renderer.render(scene, camera); }).observe(box);

  let last = 0, running = false;
  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    step(dt);
    renderer.render(scene, camera);
  }
  resize(); setCar(0);
  return {
    keys, reset, setCar, cars: CARS.map(c => c.name),
    run(on) { if (on !== running) { running = on; last = 0; renderer.setAnimationLoop(on ? frame : null); if (!on) for (const k in keys) keys[k] = false; } },
  };
}
