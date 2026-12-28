// The web demo: a lap of the game's Sunset Canyon with its own road, rocks, cars and sounds (packed by pack.py).
import * as THREE from "three";

const G = "game/";
const CARS = [ // names, paint colours and wheel placement as in the game
  { id: "comet", name: "Boxer Six", paint: 0xa80f18, top: 56, accel: 17, grip: 7.5, wheels: [0.7471, 0.7537, -1.225, 1.225, 0.3293, 0.329] },
  { id: "viper", name: "Screaming V10", paint: 0x257d3c, top: 62, accel: 20, grip: 6.8, wheels: [0.8169, 0.8169, -1.31, 1.31, 0.3546, 0.376] },
  { id: "bolt", name: "Hot Hatch", paint: 0xd9a514, top: 50, accel: 18, grip: 8.8, wheels: [0.7325, 0.767, -1.367, 1.367, 0.3003, 0.3003] },
];
const LAPS = 3;

async function pack(name) {
  const [meta, bin] = await Promise.all([
    fetch(`${G}${name}.json`).then(r => r.json()),
    fetch(`${G}${name}.bin`).then(r => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()),
  ]);
  meta.bin = bin;
  return meta;
}
function geometry(rec, bin) {
  const g = new THREE.BufferGeometry(), n = rec.nv, at = rec.at;
  const set = (key, name, Type, size, norm) => { if (key in at) g.setAttribute(name, new THREE.BufferAttribute(new Type(bin, at[key], n * size), size, norm)); };
  set("pos", "position", Float32Array, 3);
  set("nrm", "normal", Int8Array, 3, true);
  set("uv", "uv", Float32Array, 2);
  set("uv2", "uv2", Float32Array, 2);
  set("col", "color", Uint8Array, 4, true);
  if ("idx" in at) {
    // Godot winds its triangles the other way round.
    const idx = new (rec.short ? Uint16Array : Uint32Array)(bin, at.idx, rec.ni).slice();
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  } else {
    for (const a of Object.values(g.attributes)) {
      const s = a.itemSize, v = a.array = a.array.slice();
      for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const t = v[(i + 1) * s + k]; v[(i + 1) * s + k] = v[(i + 2) * s + k]; v[(i + 2) * s + k] = t; }
    }
  }
  return g;
}

// World-position helpers shared by the game's materials.
function patch(material, uniforms, vhead, vbody, fhead, fbody, extra = {}) {
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = "varying vec3 wPos; varying vec3 wNrm;\n" + vhead + s.vertexShader.replace("#include <fog_vertex>", `#include <fog_vertex>
      vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal;
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;
      #endif
      wPos = (modelMatrix * wp).xyz; wNrm = normalize(mat3(modelMatrix) * wn);
      ${vbody}`);
    s.fragmentShader = "varying vec3 wPos; varying vec3 wNrm;\n" + fhead + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>\n{ ${fbody} }`);
    for (const [from, to] of Object.entries(extra)) s.fragmentShader = s.fragmentShader.replace(from, `${from}\n${to}`);
  };
  material.customProgramCacheKey = () => fbody + JSON.stringify(extra);
  return material;
}
const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float band(float v, float at, float half_){ float w = fwidth(v) + 1e-4; return 1.0 - smoothstep(half_ - w, half_ + w, abs(v - at)); }
`;

export async function createDemo(box, hud, progress = () => {}) {
  const phone = matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  let ratio = Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !phone;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const textures = new Map(), loader = new THREE.TextureLoader(), waiting = [];
  function tex(file, srgb = true) {
    const name = file.replace(/\.(jpg|png)$/, ".webp");
    if (!textures.has(name)) {
      let done;
      waiting.push(new Promise((ok, fail) => done = [ok, fail]));
      const t = loader.load(G + name, () => done[0](), undefined, done[1]);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = phone ? 4 : 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      textures.set(name, t);
    }
    return textures.get(name);
  }

  progress("Loading the canyon…");
  const [track, ...carPacks] = await Promise.all([pack("track"), ...CARS.map(c => pack(c.id))]);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 4000);
  const fogColor = new THREE.Color(0.91, 0.66, 0.52);
  scene.fog = new THREE.FogExp2(fogColor, 0.0011);
  const sunDir = new THREE.Vector3(...track.sun[0].dir).normalize();

  // The sky photo from the game, warmed for sunset.
  const skyTex = tex("sky.webp");
  skyTex.wrapT = THREE.ClampToEdgeWrapping;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { map: { value: skyTex }, sun: { value: sunDir }, haze: { value: fogColor } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform sampler2D map; uniform vec3 sun; uniform vec3 haze; varying vec3 p;
      void main(){ vec3 d = normalize(p); float el = asin(clamp(d.y,-1.0,1.0)) / 1.5708;
        vec3 c = texture2D(map, vec2(atan(d.z,d.x)/6.28318 + 0.5, clamp(el, 0.01, 0.99))).rgb;
        c *= mix(vec3(1.05,0.72,0.55), vec3(0.34,0.47,0.82), smoothstep(0.02,0.5,el));
        c = mix(haze, c, smoothstep(-0.01, 0.14, el));
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0,0.55,0.22) * (pow(s, 12.0)*0.45 + pow(s, 900.0)*9.0);
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment> }`,
  }));
  sky.frustumCulled = false;
  scene.add(sky);
  {
    const envScene = new THREE.Scene(); envScene.add(sky.clone());
    const pmrem = new THREE.PMREMGenerator(renderer);
    await skyReady();
    scene.environment = pmrem.fromScene(envScene, 0, 1, 4000).texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
  }
  function skyReady() { return Promise.all(waiting); }

  scene.add(new THREE.HemisphereLight(0xbcd0ff, 0x7a4028, 1.1));
  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.72, 0.48), 3.4);
  if (!phone) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 10, far: 500 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.5;
  }
  scene.add(sun, sun.target);

  const clock = { value: 0 };
  // The game's materials, rebuilt for the browser.
  function material(m) {
    const u = {};
    if (m.shader === "ground") {
      Object.assign(u, {
        rockTex: { value: tex(m.rock_color_tex) }, flatTex: { value: tex(m.flat_color_tex) }, rockN: { value: tex(m.rock_normal_tex, false) },
        rockTint: { value: new THREE.Color().setRGB(...m.rock_tint, THREE.SRGBColorSpace) },
      });
      const fine = phone ? "" : `
        float close = 1.0 - smoothstep(8.0, 45.0, length(wPos - cameraPosition));
        vec3 gx = texture2D(rockTex, ux*4.3).rgb*aw.x + texture2D(rockTex, uz*4.3).rgb*aw.y;
        rock *= mix(1.0, clamp(dot(gx, vec3(0.333))/0.255, 0.55, 1.6), close*0.55);`;
      return patch(new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.6, side: m.ceiling ? THREE.DoubleSide : THREE.FrontSide }), u, "", "",
        "uniform sampler2D rockTex, flatTex, rockN; uniform vec3 rockTint;\n" + NOISE, `
        vec3 n = normalize(wNrm), p = wPos;
        vec2 aw = pow(abs(n.xz) + 0.001, vec2(6.0)); aw /= aw.x + aw.y;
        vec2 ux = p.zy / ${m.rock_tile.toFixed(1)}, uz = p.xy / ${m.rock_tile.toFixed(1)};
        vec3 rc = texture2D(rockTex, ux).rgb*aw.x + texture2D(rockTex, uz).rgb*aw.y;
        vec3 rf = texture2D(rockTex, ux*0.23+0.3).rgb*aw.x + texture2D(rockTex, uz*0.23+0.3).rgb*aw.y;
        float lum = dot(mix(rc,rf,0.5), vec3(0.333)) / 0.255;
        vec3 rock = mix(rc,rf,0.5) * rockTint;
        float y = p.y + (noise(vec2(p.x+p.z, p.y*0.4)*0.02) - 0.5) * 7.0;
        float b1 = noise(vec2(3.1, y*0.11)), b2 = noise(vec2(7.7, y*0.42)), b3 = noise(vec2(1.3, y*1.3));
        vec3 bed = mix(vec3(0.33,0.125,0.06), vec3(0.50,0.235,0.12), smoothstep(0.3,0.65,b1*0.55+b2*0.45));
        bed = mix(bed, vec3(0.58,0.37,0.23), smoothstep(0.58,0.74,b2)*0.55);
        bed = mix(bed, vec3(0.21,0.085,0.05), smoothstep(0.62,0.78,b3)*0.55);
        rock = mix(rock, bed*(0.45+lum*0.6), ${(m.strata || 0).toFixed(2)});
        ${fine}
        vec3 dirt = texture2D(flatTex, p.xz/3.0).rgb;
        dirt = mix(dirt, texture2D(flatTex, p.zx*0.071).rgb, 0.5) * (0.8 + noise(p.xz*0.06)*0.45);
        float flat_ = smoothstep(${(m.slope_from ?? 0.7).toFixed(2)}, ${(m.slope_to ?? 0.86).toFixed(2)}, n.y) * ${(m.loose ?? 1).toFixed(2)};
        diffuseColor.rgb = mix(rock, dirt, flat_) * ${(m.darken ?? 1).toFixed(2)};
      `, phone ? {} : { "#include <normal_fragment_maps>": `{
        vec3 wn2 = normalize(wNrm); vec2 w2 = pow(abs(wn2.xz)+0.001, vec2(6.0)); w2 /= w2.x+w2.y;
        vec2 a = texture2D(rockN, wPos.zy/${m.rock_tile.toFixed(1)}).xy - 0.5, b = texture2D(rockN, wPos.xy/${m.rock_tile.toFixed(1)}).xy - 0.5;
        vec3 bend = vec3(0.0, a.y, a.x)*w2.x + vec3(b.x, b.y, 0.0)*w2.y;
        normal = normalize(normal + (viewMatrix * vec4(bend*1.6, 0.0)).xyz); }` });
    }
    if (m.shader === "road") {
      Object.assign(u, { tar: { value: tex(m.tar_color_tex) }, tarN: { value: tex(m.tar_normal_tex, false) }, cover: { value: tex(m.cover_color_tex) } });
      return patch(new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.7, side: THREE.DoubleSide }), u,
        "attribute vec2 uv2; attribute vec4 color; varying vec2 road; varying float hw; varying vec4 kind;\n", "road = uv; hw = uv2.x; kind = color;",
        "uniform sampler2D tar, tarN, cover; varying vec2 road; varying float hw; varying vec4 kind;\n" + NOISE, `
        float x = road.x, s = road.y, ax = abs(x);
        float fine = noise(road*2.2), mid = noise(road*0.3), big = noise(road*0.05);
        float shoulder = step(0.75, kind.g), side_ = step(0.25, kind.g) * (1.0-shoulder);
        vec3 t = mix(texture2D(tar, road/4.0).rgb, texture2D(tar, road.yx*0.0575+0.37).rgb, 0.4);
        vec3 col = t * vec3(0.88,0.83,0.79) * (0.78 + mid*0.44);
        float rubber = exp(-pow((ax-hw*0.32)/1.25, 2.0)) * (1.0-shoulder) * smoothstep(0.3,0.75,noise(vec2(x*2.0, s*0.04)));
        col *= 1.0 - 0.42*rubber;
        float wear = smoothstep(0.30,0.52, fine*0.55 + mid*0.5);
        float kerb = smoothstep(hw-0.95, hw-0.92, ax) * (1.0-side_) * (1.0-shoulder);
        vec3 kc = mix(vec3(0.55,0.04,0.02), vec3(0.75,0.73,0.68), step(0.5, fract(s/2.4))) * (0.7 + fine*0.4);
        col = mix(col, kc, kerb);
        float lines = max(band(ax, hw-1.2, 0.075), band(x, 0.0, 0.065)*step(fract(s/9.0), 0.36)) * (1.0-side_) * (1.0-shoulder) * mix(0.35,1.0,wear);
        col = mix(col, vec3(0.48,0.42,0.3), lines*0.92);
        float grid = step(s, 2.4) * (1.0-side_) * step(ax, hw-1.3);
        col = mix(col, mix(vec3(0.02), vec3(0.6), mod(floor(s/0.6)+floor((x+120.0)/0.6), 2.0)), grid*0.85);
        vec3 sand = texture2D(cover, road/3.0).rgb;
        float pile = big*0.35 + mid*0.45 + fine*0.2 + smoothstep(0.55,1.05, ax/max(hw,0.1))*0.42;
        float heap = max(smoothstep(0.62,0.84,pile)*0.75, 0.12*smoothstep(0.35,0.7,mid)*(1.0-rubber));
        heap = max(mix(heap*(1.0-kerb*0.7), 1.0, shoulder), (1.0-kind.a)*step(ax, hw-0.1));
        diffuseColor.rgb = mix(col, sand, heap);
      `, phone ? {} : {
        "#include <roughnessmap_fragment>": "roughnessFactor = mix(0.62, 0.95, noise(road*0.4));",
        "#include <normal_fragment_maps>": "{ vec2 b = texture2D(tarN, road/4.0).xy - 0.5; normal = normalize(normal + (viewMatrix * vec4(b.x*0.9, 0.0, b.y*0.9, 0.0)).xyz); }",
      });
    }
    if (m.shader === "solid" || m.shader === "barrier") {
      const metal = m.shader === "barrier";
      u.photo = { value: tex(metal ? m.body_color_tex : m.detail_color_tex) };
      const tile = (metal ? m.body_tile : m.detail_tile) || 1;
      const mat = new THREE.MeshStandardMaterial({
        roughness: metal ? 0.42 : m.roughness ?? 0.8, metalness: (m.metallic || 0) * (metal ? 0.85 : 0.6),
        vertexColors: true, side: THREE.DoubleSide,
      });
      const body = metal ? `
        float l = dot(texture2D(photo, vec2(wPos.x+wPos.z, wPos.y)/${tile.toFixed(2)}).rgb, vec3(0.333));
        diffuseColor.rgb *= (0.55 + l*0.8) * 0.8;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30,0.12,0.06), 0.3*smoothstep(0.35,0.8, noise(wPos.xz*0.7 + wPos.y*2.0)));` : `
        vec3 a = abs(wNrm);
        vec2 q = ${m.own_uv ? "vUv2" : "(a.y > 0.6 ? wPos.xz : (a.x > a.z ? wPos.zy : wPos.xy))"};
        float l = dot(texture2D(photo, q/${tile.toFixed(2)}).rgb, vec3(0.333)) / ${(m.detail_mean || 0.4).toFixed(3)};
        diffuseColor.rgb *= mix(1.0, l, ${(m.detail ?? 0.5).toFixed(2)}) * (1.0 - ${(m.grime ?? 0.2).toFixed(2)} * 0.55 * smoothstep(0.45,0.7, noise(q*0.6)));`;
      return patch(mat, u, m.own_uv && !metal ? "varying vec2 vUv2;\n" : "", m.own_uv && !metal ? "vUv2 = uv;" : "",
        "uniform sampler2D photo;\n" + (m.own_uv && !metal ? "varying vec2 vUv2;\n" : "") + NOISE, body);
    }
    if (m.shader === "foliage") {
      const mat = new THREE.MeshStandardMaterial({ map: tex(m.card), color: new THREE.Color().setRGB(...m.tint, THREE.SRGBColorSpace), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
      mat.onBeforeCompile = s => {
        s.uniforms.time = clock;
        s.vertexShader = "attribute vec4 color; uniform float time;\n" + s.vertexShader.replace("#include <begin_vertex>",
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            transformed.x += sin(time*2.1 + instanceMatrix[3].x*0.7) * 0.12 * color.a;
          #endif`);
      };
      return mat;
    }
    if (m.shader === "boost_panel") {
      return new THREE.ShaderMaterial({
        uniforms: { time: clock }, side: THREE.DoubleSide,
        vertexShader: "varying vec2 v; void main(){ v = uv; vec4 p = vec4(position,1.0);\n#ifdef USE_INSTANCING\n p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * p; }",
        fragmentShader: "uniform float time; varying vec2 v; void main(){ float c = step(0.5, fract(v.y*3.0 + abs(v.x-0.5)*1.6 + time*2.5)); gl_FragColor = vec4(mix(vec3(0.35,0.08,0.0), vec3(3.0,1.3,0.2), c), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      });
    }
    // Lamps glow in their own colour.
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.9), side: THREE.DoubleSide });
  }

  progress("Building the road…");
  const mats = track.mats.map(material), pads = [];
  for (const rec of track.meshes) {
    const m = track.mats[rec.mat], geo = geometry(rec, track.bin);
    let mesh;
    if (rec.count) {
      const all = new Float32Array(track.bin, rec.at.inst, rec.count * 16);
      const step = phone && m.shader === "foliage" ? 2 : 1, count = Math.ceil(rec.count / step);
      mesh = new THREE.InstancedMesh(geo, mats[rec.mat], count);
      const t = new THREE.Matrix4();
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, t.fromArray(all, i * step * 16));
      mesh.computeBoundingSphere();
      if (m.shader === "boost_panel") for (let i = 0; i < count; i++) pads.push(new THREE.Vector3().setFromMatrixPosition(t.fromArray(all, i * 16)));
    } else mesh = new THREE.Mesh(geo, mats[rec.mat]);
    if (m.shader === "boost_panel" && !rec.count) { geo.computeBoundingBox(); pads.push(geo.boundingBox.getCenter(new THREE.Vector3())); }
    mesh.castShadow = !phone && m.shader !== "road" && m.shader !== "boost_panel";
    mesh.receiveShadow = !phone;
    scene.add(mesh);
  }

  // Cars, with the game's own models.
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.04, metalness: 0.9, envMapIntensity: 1.6 });
  const makeParts = () => {
  const parts = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  parts.onBeforeCompile = s => {
    s.vertexShader = "varying float vMetal;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvMetal = uv.x;");
    s.fragmentShader = "varying float vMetal;\n" + s.fragmentShader
      .replace("#include <color_fragment>", "diffuseColor.rgb = vColor.rgb * vColor.rgb;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vColor.a, 0.08, 1.0);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = step(0.5, vMetal);");
  };
  return parts;
  };
  renderer.localClippingEnabled = true;
  const nose = new THREE.Plane(); // in cockpit view, only your car's body ahead of the windscreen is drawn
  const blob = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, "#000d"); r.addColorStop(1, "#0000"); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  })();
  function buildCar(i) {
    const spec = CARS[i], data = carPacks[i];
    const paint = phone
      ? new THREE.MeshStandardMaterial({ color: spec.paint, roughness: 0.22, metalness: 0.45, envMapIntensity: 1.8 })
      : new THREE.MeshPhysicalMaterial({ color: spec.paint, roughness: 0.35, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6 });
    const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.01, 0.01) });
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.45, 1.2) });
    const parts = makeParts();
    const by = { glass, paint, parts, tail, lamp }, meshes = {};
    for (const rec of data.meshes) {
      const [node, surface] = rec.name.split(".");
      if (node === "shadow") continue;
      const m = new THREE.Mesh(geometry(rec, data.bin), by[surface] || parts);
      m.castShadow = !phone;
      (meshes[node] ||= []).push(m);
    }
    const root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group(), wheels = [];
    const add = (name, parent) => { const g = new THREE.Group(); for (const m of meshes[name] || []) g.add(m.clone()); parent.add(g); return g; };
    add("body", body);
    const [xf, xr, zf, zr, rf, rr] = spec.wheels;
    for (let w = 0; w < 4; w++) {
      const front = w < 2, side = w % 2 ? 1 : -1, pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set((front ? xf : xr) * side, front ? rf : rr, front ? zf : zr);
      add(front ? "wheel_front" : "wheel_rear", spin).rotation.y = side > 0 ? 0 : Math.PI;
      pivot.add(spin);
      if (meshes["caliper_" + (front ? "front" : "rear")]) {
        const c = add("caliper_" + (front ? "front" : "rear"), pivot);
        c.rotation.set((side > 0) === front ? 0 : Math.PI, side > 0 ? 0 : Math.PI, 0, "YXZ");
      }
      model.add(pivot); wheels.push({ pivot, spin, front, r: front ? rf : rr });
    }
    model.add(body);
    model.rotation.y = Math.PI; // the game's cars face -Z
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(3, 5.4).rotateX(-Math.PI / 2), blob);
    shade.position.y = 0.04;
    root.add(model, shade);
    scene.add(root);
    return { spec, root, body, wheels, tail, clipped: [paint, parts, tail, lamp] };
  }

  // Inside view. The game's cars have no interiors in the pack, so this cabin is made for the web.
  const cabin = new THREE.Group(), wheel = new THREE.Group();
  const screen = document.createElement("canvas"); screen.width = 256; screen.height = 112;
  const screenTex = new THREE.CanvasTexture(screen); screenTex.colorSpace = THREE.SRGBColorSpace;
  {
    const leather = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.75, envMapIntensity: 0.35 });
    const soft = new THREE.MeshStandardMaterial({ color: 0x25262b, roughness: 0.9, envMapIntensity: 0.3 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.5 });
    const add = (geo, mat, x, y, z, parent = cabin) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
    const bar = (from, to, r, mat) => {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), m = add(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 10), mat, 0, 0, 0);
      m.position.lerpVectors(a, b, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    };
    // Positions are measured from the driver's eyes. +z is forward, and the driver sits on the right (-x).
    const dash = new THREE.Shape([[0.56, -0.62], [0.56, -0.34], [0.64, -0.29], [0.92, -0.27], [0.92, -0.62]].map(p => new THREE.Vector2(...p)));
    add(new THREE.ExtrudeGeometry(dash, { depth: 1.66, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015 }).rotateY(-Math.PI / 2), leather, 1.19, 0, 0);
    add(new THREE.BoxGeometry(1.66, 0.012, 0.012), accent, 0.36, -0.345, 0.55);
    add(new THREE.SphereGeometry(0.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 0.55), leather, 0, -0.29, 0.66);
    add(new THREE.PlaneGeometry(0.25, 0.11).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: screenTex }), 0, -0.285, 0.535);
    for (const x of [-0.46, 1.18]) bar([x, -0.3, 0.95], [x * 0.82 + 0.06, 0.34, 0.22], 0.035, leather); // windscreen pillars
    add(new THREE.BoxGeometry(1.6, 0.07, 0.16), soft, 0.36, 0.38, 0.2);
    add(new THREE.BoxGeometry(0.24, 0.075, 0.03), leather, 0.36, 0.26, 0.56);
    add(new THREE.PlaneGeometry(0.22, 0.058).rotateY(Math.PI), new THREE.MeshStandardMaterial({ color: 0x8fa4b8, metalness: 1, roughness: 0.08 }), 0.36, 0.26, 0.543);
    for (const x of [-0.5, 1.22]) add(new THREE.BoxGeometry(0.1, 0.3, 1.3), soft, x, -0.55, 0.1);
    add(new THREE.BoxGeometry(0.26, 0.2, 0.9), soft, 0.36, -0.68, 0.2);
    // Steering wheel
    wheel.position.set(0, -0.35, 0.45);
    add(new THREE.TorusGeometry(0.175, 0.022, 12, 40), soft, 0, 0, 0, wheel);
    add(new THREE.BoxGeometry(0.33, 0.035, 0.02), leather, 0, -0.01, 0, wheel);
    add(new THREE.BoxGeometry(0.04, 0.17, 0.02), leather, 0, -0.085, 0, wheel);
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 20).rotateX(Math.PI / 2), leather, 0, 0, 0, wheel);
    add(new THREE.BoxGeometry(0.03, 0.012, 0.03), accent, 0, 0.175, -0.012, wheel);
    cabin.add(wheel);
  }
  let inside = false, shown = -1;
  try { inside = localStorage.getItem("sideways-camera") === "inside"; } catch {}
  function drawScreen(kmh, g, revs) {
    const c = screen.getContext("2d");
    c.fillStyle = "#0b0c10"; c.fillRect(0, 0, 256, 112);
    for (let k = 0; k < 16; k++) { c.fillStyle = k / 16 < revs ? (k > 12 ? "#ff2a1a" : "#ff5a1f") : "#2a2d33"; c.fillRect(8 + k * 15.2, 8, 11, 18); }
    c.fillStyle = "#f3f4f2"; c.textAlign = "center"; c.font = "900 italic 62px Archivo, sans-serif"; c.fillText(kmh, 108, 92);
    c.fillStyle = "#ff5a1f"; c.fillText(g, 218, 92);
    screenTex.needsUpdate = true;
  }
  const EYES = { comet: [-0.34, 1.19, -0.05], viper: [-0.36, 1.11, 0.05], bolt: [-0.34, 1.27, -0.05] };
  function dress() { // show the cabin in your own car, and only the bonnet and paint around it
    cars.forEach((c, n) => {
      const hide = inside && n === choice;
      c.body.traverse(o => { if (o.isMesh) o.visible = !hide || o.material !== glass; });
      for (const m of c.clipped) { m.clippingPlanes = hide ? [nose] : null; m.needsUpdate = true; }
      // Seen at a shallow angle from the seat, a mirror-like bonnet turns white, so tone it down.
      const paint = c.clipped[0];
      paint.envMapIntensity = hide ? 0.35 : phone ? 1.8 : 1.6;
      paint.roughness = hide ? 0.5 : phone ? 0.22 : 0.35;
      paint.metalness = hide ? 0.2 : phone ? 0.45 : 0.5;
      if (!phone) paint.clearcoat = hide ? 0.15 : 1;
      for (const w of c.wheels) w.pivot.visible = !hide;
    });
    const eyes = EYES[cars[choice].spec.id];
    cabin.position.set(...eyes); cars[choice].root.add(cabin); cabin.visible = inside;
    camera.near = inside ? 0.06 : 0.3;
  }

  // The road as a line to drive along.
  const L = track.line, N = L.length, STEP = track.step;
  const P = L.map(l => new THREE.Vector3(l[0], l[1], l[2])), R = L.map(l => new THREE.Vector3(l[3], l[4], l[5]).normalize());
  const T = P.map((_, i) => P[(i + 1) % N].clone().sub(P[(i + N - 1) % N]).normalize());
  const HW = L.map(l => l[6]), GAP = L.map(l => l[7]);
  const gaps = [];
  for (let i = 0; i < N; i++) if (GAP[i] && !GAP[(i + N - 1) % N]) {
    let n = 1; while (GAP[(i + n) % N]) n++;
    gaps.push({ from: (i + N - 2) % N, len: n + 3 });
  }
  const wrap = d => ((d % N) + N) % N;
  function ground(i, f, off) { // height of the road at point i + f, off metres from the middle
    for (const g of gaps) {
      const d = wrap(i - g.from) + f;
      if (d < g.len) {
        const k = d / g.len, a = P[g.from], b = P[(g.from + g.len) % N];
        return { y: a.y + (b.y - a.y) * k + Math.sin(k * Math.PI) * 3.2, air: true };
      }
    }
    const j = (i + 1) % N, c = Math.max(0, Math.min(1, f));
    return { y: P[i].y + (P[j].y - P[i].y) * c + R[i].y * off, air: false };
  }
  function locate(o) { // nearest point of the road
    let best = Infinity, at = o.i;
    for (let k = -8; k <= 8; k++) {
      const i = wrap(o.i + k), d = (o.pos.x - P[i].x) ** 2 + (o.pos.z - P[i].z) ** 2 + (o.pos.y - P[i].y) ** 2 * 0.3;
      if (d < best) { best = d; at = i; }
    }
    const dx = o.pos.x - P[at].x, dz = o.pos.z - P[at].z, flat = Math.hypot(T[at].x, T[at].z) || 1;
    let f = (dx * T[at].x + dz * T[at].z) / flat / STEP, i = at;
    if (f < 0) { i = wrap(at - 1); f += 1; }
    o.i = at;
    return { i, f, off: dx * R[at].x + dz * R[at].z, at };
  }

  // Effects
  const puffTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, "#fff"); r.addColorStop(0.5, "#fff7"); r.addColorStop(1, "#fff0"); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const puffs = Array.from({ length: phone ? 40 : 90 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false }));
    s.visible = false; scene.add(s); return s;
  });
  let puffAt = 0;
  function puff(at, colour, size) {
    const p = puffs[puffAt++ % puffs.length];
    p.position.copy(at); p.material.color.set(colour); p.userData = { life: 1, size }; p.visible = true;
  }
  const SKIDS = 700;
  const skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 1.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), SKIDS);
  skid.count = 0; skid.frustumCulled = false; scene.add(skid);
  let skidAt = 0;

  // Sound: the game's own engine recordings, tyres, boost and canyon music.
  let audio, engines = {}, skidGain, muted = false, buffers = {}, master, music;
  async function sound() {
    if (audio) return;
    audio = new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    master = audio.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(audio.destination);
    const load = async n => { buffers[n] ||= await audio.decodeAudioData(await (await fetch(`${G}${n}.mp3`)).arrayBuffer()); return buffers[n]; };
    const loop = async (n, volume) => {
      const src = audio.createBufferSource(), gain = audio.createGain();
      src.buffer = await load(n); src.loop = true; gain.gain.value = volume;
      src.connect(gain).connect(master); src.start();
      return { src, gain };
    };
    await load("boost").catch(() => {});
    skidGain = await loop("skid_loop", 0);
    for (const c of CARS) engines[c.id] = await Promise.all([1, 3, 5].map(i => loop(`${c.id}_${i}`, 0)));
    music = await loop("music", 0.3);
  }
  function play(n, volume) {
    if (!buffers[n]) return;
    const src = audio.createBufferSource(), gain = audio.createGain();
    src.buffer = buffers[n]; gain.gain.value = volume; src.connect(gain).connect(master); src.start();
  }
  function beep(freq, len) {
    if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq; g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + len);
    o.connect(g).connect(master); o.start(); o.stop(audio.currentTime + len);
  }

  const keys = { up: false, down: false, left: false, right: false, drift: false };
  const cars = [], me = { i: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  let choice = 0, rivals = [], heading = 0, steer = 0, boost = 0, score = 0, combo = 0, count = 0, lap, lapTime, best = 0, dist, gear = 1, rpm = 0, total = 0, finished = false, shake = 0;
  try { best = +localStorage.getItem("sideways-canyon-best") || 0; } catch {}

  const START = wrap(-6);
  function reset() {
    me.i = START; me.pos.copy(P[START]).addScaledVector(R[START], -2.5); me.vel.set(0, 0, 0);
    heading = Math.atan2(T[START].x, T[START].z);
    dist = -6 * STEP; lap = 1; lapTime = 0; total = 0; finished = false;
    score = combo = boost = 0; skid.count = skidAt = 0; count = 3.6; gear = 1;
    rivals.forEach((r, n) => { r.d = -2 * STEP + n * 5; r.lane = n ? -2.6 : 2.6; r.v = 0; r.i = wrap(Math.floor(r.d / STEP)); });
    camera.position.copy(me.pos).addScaledVector(T[START], -9).y += 4;
  }
  function setCar(i) {
    choice = i;
    while (cars.length < CARS.length) cars.push(buildCar(cars.length));
    cars.forEach((c, n) => { if (n !== i) c.tail.color.setRGB(0.5, 0.01, 0.01); });
    rivals = cars.filter((_, n) => n !== i).map(c => ({ car: c, d: 0, v: 0, lane: 0, i: 0 }));
    dress();
    reset();
  }

  function orient(car, i, yaw, air) {
    const slope = air ? T[i].y * 0.4 : T[i].y;
    const forward = Math.sin(yaw) * T[i].x + Math.cos(yaw) * T[i].z;
    car.root.rotation.set(-Math.asin(Math.max(-1, Math.min(1, slope))) * forward, yaw, air ? 0 : -Math.asin(Math.max(-0.5, Math.min(0.5, R[i].y))) * forward, "YXZ");
  }

  const label = () => count <= 0 || count > 3 ? "" : count > 0.6 ? String(Math.ceil((count - 0.6) / 0.8)) : "GO";
  const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), v = new THREE.Vector3(), look = new THREE.Vector3();
  function step(dt) {
    clock.value += dt;
    const car = cars[choice], spec = car.spec;
    if (count > 0) {
      const before = label(); count -= dt; const now = label();
      if (now && now !== before) beep(now === "GO" ? 880 : 440, now === "GO" ? 0.5 : 0.18);
    }
    const go = count <= 0.6;
    fwd.set(Math.sin(heading), 0, Math.cos(heading)); right.set(-fwd.z, 0, fwd.x);
    let along = me.vel.dot(fwd), across = me.vel.dot(right);
    steer += ((keys.right ? 1 : 0) - (keys.left ? 1 : 0) - steer) * Math.min(1, dt * 8);
    boost = Math.max(0, boost - dt);
    const up = go && !finished && keys.up, top = spec.top + (boost ? 16 : 0);
    if (up || boost) along += (spec.accel + (boost ? 26 : 0)) * dt * Math.max(0, 1 - (along / top) ** 2);
    if (keys.down && go) along -= (along > 0 ? 34 : 10) * dt;
    along *= 1 - (up ? 0.02 : 0.35) * dt;
    along = Math.max(-12, along);
    const drifting = keys.drift && along > 9;
    heading -= steer * (drifting ? 2.5 : 1.75) * dt * Math.min(1, Math.abs(along) / 10) * Math.sign(along || 1) / (1 + Math.abs(along) / 90);
    across *= Math.exp(-(drifting ? 1.4 : spec.grip) * dt);
    // A little help: the nose follows the road when you aren't steering.
    const where = locate(me);
    if (along > 8 && !keys.left && !keys.right && !drifting) {
      let want = Math.atan2(T[wrap(where.at + 6)].x, T[wrap(where.at + 6)].z) - heading;
      want = Math.atan2(Math.sin(want), Math.cos(want));
      heading += want * Math.min(1, dt * 0.9);
    }
    me.vel.copy(fwd).multiplyScalar(along).addScaledVector(right, across);
    me.pos.addScaledVector(me.vel, dt);
    const wall = HW[where.at] - 1.1;
    if (Math.abs(where.off) > wall) {
      const over = where.off - Math.sign(where.off) * wall;
      me.pos.addScaledVector(R[where.at], -over);
      const out = me.vel.dot(R[where.at]);
      if (out * where.off > 0) {
        me.vel.addScaledVector(R[where.at], -out * 1.25).multiplyScalar(1 - Math.min(0.25, Math.abs(out) / 90));
        if (Math.abs(out) > 4) { shake = 0.3; combo = 0; puff(me.pos, 0xffc070, 1.2); }
      }
    }
    const road = ground(where.i, where.f, where.off);
    me.pos.y = road.y;
    if (road.air && me.vel.length() < 30) me.vel.setLength(30);
    for (const p of pads) if (boost < 1 && me.pos.distanceToSquared(p) < 26) { boost = 1.5; if (audio) play("boost", 0.7); }

    // Laps
    const moved = (T[where.at].dot(me.vel)) * dt;
    dist += moved;
    if (go && !finished) {
      lapTime += dt; total += dt;
      const length = N * STEP;
      if (dist >= length * lap) {
        if (!best || lapTime < best) { best = lapTime; try { localStorage.setItem("sideways-canyon-best", best); } catch {} }
        lapTime = 0;
        if (lap === LAPS) finished = true; else lap++;
      }
    }

    // Rivals follow the racing line, braking for corners.
    let place = 1;
    for (const [n, r] of rivals.entries()) {
      const i = wrap(Math.floor(r.d / STEP)), f = r.d / STEP - Math.floor(r.d / STEP), j = (i + 1) % N;
      let bend = 0;
      for (let k = 4; k < 24; k += 4) bend = Math.max(bend, 1 - T[i].dot(T[wrap(i + k)]));
      const gapToMe = dist - r.d;
      const want = count <= 0.6 ? Math.max(24, r.car.spec.top * 0.86 - n * 2 - bend * 38) + Math.max(-7, Math.min(9, gapToMe * 0.05)) : 0;
      r.v += Math.max(-24 * dt, Math.min((r.car.spec.accel * 0.8) * dt, want - r.v));
      r.d += r.v * dt;
      const lane = Math.max(-HW[i] + 2, Math.min(HW[i] - 2, r.lane + Math.sin(r.d * 0.018 + n * 2) * 2));
      const g = ground(i, f, lane);
      r.car.root.position.lerpVectors(P[i], P[j], f).addScaledVector(R[i], lane).y = g.y;
      const yaw = Math.atan2(T[i].x + (T[j].x - T[i].x) * f, T[i].z + (T[j].z - T[i].z) * f);
      orient(r.car, i, yaw, g.air);
      for (const w of r.car.wheels) w.spin.rotation.x -= r.v * dt / w.r;
      if (r.d > dist) place++;
      // Bumping
      v.subVectors(me.pos, r.car.root.position);
      const d = v.length();
      if (d < 3 && d > 0.01) { me.pos.addScaledVector(v, (3 - d) / d); me.vel.multiplyScalar(0.985); shake = Math.max(shake, 0.12); }
    }

    // Drift score and smoke
    const speed = Math.abs(along), slip = Math.abs(across), sliding = slip > 5 && speed > 12 && !road.air;
    if (sliding) combo += slip * dt * 9;
    else if (combo) { score += Math.round(combo); combo = 0; }
    const dusty = Math.abs(where.off) > HW[where.at] - 2 && speed > 10 && !road.air;
    if (sliding || dusty) for (const x of [-0.85, 0.85]) {
      v.copy(me.pos).addScaledVector(right, x).addScaledVector(fwd, -1.3).y += 0.3;
      if (Math.random() < dt * 40) puff(v, dusty ? 0xc8825a : 0xe8ddd6, dusty ? 1.6 : 1.1);
      if (sliding) {
        const o = new THREE.Object3D();
        o.position.copy(v).y -= 0.25;
        o.rotation.set(-Math.asin(T[where.at].y) * Math.sign(fwd.dot(T[where.at]) || 1), Math.atan2(me.vel.x, me.vel.z), 0, "YXZ");
        o.updateMatrix(); skid.setMatrixAt(skidAt, o.matrix); skidAt = (skidAt + 1) % SKIDS;
        skid.count = Math.min(SKIDS, skid.count + 1); skid.instanceMatrix.needsUpdate = true;
      }
    }
    if (boost) { v.copy(me.pos).addScaledVector(fwd, -2.3).y += 0.35; puff(v, 0xff8a30, 0.55); }
    for (const p of puffs) if (p.visible) {
      const d = p.userData; d.life -= dt * 1.5; p.position.y += dt * 1.1;
      p.scale.setScalar(d.size * (2.6 - d.life * 1.8)); p.material.opacity = Math.max(0, d.life * 0.55); p.visible = d.life > 0;
    }

    car.root.position.copy(me.pos);
    orient(car, where.at, heading, road.air);
    car.body.rotation.z = -steer * Math.min(1, speed / 30) * 0.045;
    car.body.rotation.x = (keys.down ? -0.025 : up ? 0.012 : 0);
    for (const w of car.wheels) { w.spin.rotation.x -= along * dt / w.r; if (w.front) w.pivot.rotation.y = -steer * 0.42 + (drifting ? steer * 0.6 : 0); }
    car.tail.color.setRGB(keys.down ? 4 : 0.5, 0.01, 0.01);

    // Gears and revs for the dial and the engine sound.
    const per = spec.top / 6;
    gear = Math.max(1, Math.min(6, 1 + Math.floor(speed / per)));
    const into = Math.min(1, (speed - (gear - 1) * per) / per);
    const target = count > 0.6 ? (keys.up ? 0.75 : 0.18) : 0.22 + into * 0.72 + (up ? 0.05 : 0);
    rpm += (target - rpm) * Math.min(1, dt * 10);
    if (audio && engines[spec.id]) {
      const t = audio.currentTime;
      for (const [id, loops] of Object.entries(engines)) loops.forEach((l, k) => {
        const near = Math.max(0, 1 - Math.abs(rpm - [0.2, 0.55, 0.9][k]) / 0.36);
        l.gain.gain.setTargetAtTime(id === spec.id ? near * (up || keys.up ? 0.6 : 0.35) : 0, t, 0.05);
        l.src.playbackRate.setTargetAtTime(Math.max(0.5, Math.min(1.8, 1 + (rpm - [0.2, 0.55, 0.9][k]) * 0.9)), t, 0.05);
      });
      skidGain.gain.gain.setTargetAtTime(sliding ? Math.min(0.5, slip / 26) : 0, t, 0.06);
    }

    // Chase camera
    look.copy(fwd);
    if (speed > 6 && along > 0) look.lerp(v.copy(me.vel).setY(0).normalize(), 0.45).normalize();
    const back = camera.aspect < 1 ? 8.6 : 7.2;
    v.copy(me.pos).addScaledVector(look, -back); v.y += (camera.aspect < 1 ? 3.7 : 2.7) - T[where.at].y * back * 0.6;
    const intro = Math.max(0, count - 0.9) / 2.7;
    if (intro) v.addScaledVector(right, intro * 7).addScaledVector(look, intro * 9).y -= intro * 1.2;
    if (!inside) camera.position.lerp(v, 1 - Math.exp(-9 * dt));
    shake = Math.max(0, shake - dt);
    if (shake || boost) camera.position.y += (Math.random() - 0.5) * (shake * 0.5 + (boost ? 0.04 : 0));
    if (inside) {
      car.root.updateMatrixWorld();
      camera.position.copy(cabin.position).applyMatrix4(car.root.matrixWorld);
      nose.normal.set(0, 0, 1).applyQuaternion(car.root.quaternion);
      nose.constant = -nose.normal.dot(v.set(0, 0, 0.95).applyMatrix4(car.root.matrixWorld));
      if (shake || boost) camera.position.y += (Math.random() - 0.5) * (shake * 0.08 + (boost ? 0.006 : 0));
      camera.quaternion.copy(car.root.quaternion).multiply(TURN);
      wheel.rotation.z = steer * 1.9;
      const kmh = Math.round(speed * 3.6);
      if (kmh !== shown) drawScreen(shown = kmh, along < -0.5 ? "R" : gear, rpm);
    } else camera.lookAt(me.pos.x + look.x * 5, me.pos.y + 1.1 + T[where.at].y * 3, me.pos.z + look.z * 5);
    const fov = (camera.aspect < 1 ? (inside ? 80 : 72) : (inside ? 62 : 56)) + speed * (inside ? 0.18 : 0.28) + (boost ? 9 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    sun.position.copy(me.pos).addScaledVector(sunDir, 200); sun.target.position.copy(me.pos);

    hud({
      kmh: Math.round(speed * 3.6), gear: along < -0.5 ? "R" : gear, rpm, boost: boost > 0, lap, laps: LAPS, time: lapTime, total, best, score, combo: Math.round(combo),
      place, finished, count: label(),
      line: P, me: me.pos, others: rivals.map(r => r.car.root.position),
    });
  }

  box.prepend(renderer.domElement);
  function resize() {
    const w = box.clientWidth, h = box.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  box.classList.toggle("inside", inside);
  resize(); setCar(0); step(0.001);
  progress("Polishing the paint…");
  await Promise.all(waiting);
  new ResizeObserver(() => { resize(); renderer.render(scene, camera); }).observe(box);

  let last = 0, running = false, slow = 0, frames = 0;
  function frame(t) {
    const raw = (t - last) / 1000 || 0.016, dt = Math.min(0.05, raw);
    last = t;
    // On a slow device, draw fewer pixels rather than stutter.
    slow += raw; if (++frames === 60) { if (slow / 60 > 0.03 && ratio > 0.8) { ratio = Math.max(0.8, ratio - 0.25); renderer.setPixelRatio(ratio); resize(); } slow = frames = 0; }
    step(dt);
    renderer.render(scene, camera);
  }
  renderer.render(scene, camera);
  return {
    keys, reset, setCar, sound,
    camera() {
      inside = !inside; shown = -1; dress();
      try { localStorage.setItem("sideways-camera", inside ? "inside" : "chase"); } catch {}
      if (!inside) camera.position.copy(me.pos).addScaledVector(T[me.i], -8).y += 3;
      step(0.001); renderer.render(scene, camera);
      box.classList.toggle("inside", inside);
      return inside;
    }, cars: CARS.map(c => c.name),
    mute(on) { muted = on; if (master) master.gain.value = on ? 0 : 0.8; },
    run(on) {
      if (on === running) return;
      running = on; last = 0; renderer.setAnimationLoop(on ? frame : null);
      if (audio) on ? audio.resume() : audio.suspend();
      if (!on) for (const k in keys) keys[k] = false;
    },
  };
}
