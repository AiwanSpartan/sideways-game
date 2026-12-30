const $ = id => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Hero slideshow
const slides = [...document.querySelectorAll(".slides img")];
let current = 0, timer;
function show(i) {
  current = i % slides.length;
  slides.forEach((s, n) => s.classList.toggle("on", n === current));
  [...$("dots").children].forEach((d, n) => d.setAttribute("aria-pressed", n === current));
  clearTimeout(timer);
  if (!calm) timer = setTimeout(() => show(current + 1), 5000);
}
slides.forEach((_, i) => {
  const b = document.createElement("button");
  b.type = "button";
  b.setAttribute("aria-label", `Picture ${i + 1}`);
  b.addEventListener("click", () => show(i));
  $("dots").append(b);
});
show(0);

// New screenshots and videos. Put the files in docs/media/ and list them here; the section stays hidden while empty.
const trailer = "media/promo.mp4";  // "media/promo.mp4" (poster: media/promo.jpg) or a YouTube video id
const media = [];  // .jpg or .mp4 files
if (trailer || media.length) $("media").hidden = false;
if (trailer) {
  const file = trailer.endsWith(".mp4");
  const player = document.createElement(file ? "video" : "iframe");
  if (file) { player.controls = player.playsInline = true; player.preload = "none"; player.poster = "media/promo.jpg"; player.src = trailer; }
  else { player.src = `https://www.youtube-nocookie.com/embed/${trailer}`; player.title = "SIDEWAYS trailer"; player.allow = "fullscreen; picture-in-picture"; player.loading = "lazy"; }
  $("trailer").append(player);
  $("trailer").hidden = $("trailer-credits").hidden = false;
}
for (const [src, caption] of media) {
  const figure = document.createElement("figure");
  figure.className = "tile reveal";
  const video = src.endsWith(".mp4");
  const item = document.createElement(video ? "video" : "img");
  if (video) { item.muted = item.loop = item.playsInline = true; item.autoplay = !calm; item.controls = calm; item.preload = "metadata"; }
  else { item.alt = caption; item.loading = "lazy"; }
  item.src = src;
  const text = document.createElement("figcaption");
  text.textContent = caption;
  figure.append(item, text);
  $("gallery").append(figure);
}

// Slideshow of in-game photos and cut-out cars and people. Hidden while both are empty.
const shots = [
  ["media/shots/gardai_night_chase_taxi.webp", "Night chase on the quays"],
  ["media/shots/gardai_chase_garda_side.webp", "From the Garda side"],
  ["media/shots/taxi_beside_luas.webp", "Beside the Luas"],
  ["media/shots/race_neon_harbour_upside_down.webp", "Neon Harbour, upside down"],
  ["media/shots/gardai_chase_from_above.webp", "Chase from above"],
  ["media/shots/taxi_drivers_seat.webp", "From the driver's seat"],
  ["media/shots/taxi_passenger_hails.webp", "Picking up a fare"],
  ["media/shots/race_sunset_canyon_jump.webp", "Sunset Canyon"],
  ["media/shots/gardai_chase_helicopter.webp", "Eyes in the sky"],
  ["media/shots/taxi_rainy_night.webp", "Rainy night in town"],
  ["media/shots/tag_tunnel_it.webp", "Tag: you're it"],
  ["media/shots/race_moonbase_nine.webp", "Moonbase Nine"],
  ["media/shots/taxi_overtakes_bus.webp", "Past the bus on the quays"],
  ["media/shots/race_aurora_peak.webp", "Aurora Peak"],
  ["media/shots/taxi_burnout.webp", "Burnout in the docklands"],
  ["media/shots/race_wonder_pier_lights.webp", "Wonder Pier"],
  ["media/shots/taxi_m50_sunset.webp", "The M50 at sunset"],
  ["media/shots/race_ember_island_chase.webp", "Ember Island"],
];
const cutouts = [
  ["media/cut/taxi_front_right.webp", "The taxi"],
  ["media/cut/comet_front.webp", "Boxer Six"],
  ["media/cut/viper_front.webp", "Screaming V10"],
  ["media/cut/kite_front.webp", "Droptop"],
  ["media/cut/bolt_front.webp", "Hot Hatch"],
  ["media/cut/ronin_front.webp", "Countersteer"],
  ["media/cut/havoc_front.webp", "Big Block"],
  ["media/cut/dune_front.webp", "Twin Turbo"],
  ["media/cut/titan_front.webp", "Launch Control"],
  ["media/cut/garda_car_right.webp", "Garda car"],
  ["media/cut/garda_motorbike.webp", "Garda bike"],
  ["media/cut/bus.webp", "The bus"],
];
if (shots.length || cutouts.length) $("shots").hidden = false;
const picture = ([src, caption]) => {
  const figure = document.createElement("figure"), img = new Image(), text = document.createElement("figcaption");
  img.src = src; img.alt = caption; img.loading = "lazy"; img.decoding = "async";
  text.textContent = caption;
  figure.append(img, text);
  return figure;
};
$("reel").append(...shots.map(picture));
$("cast").append(...cutouts.map(picture));
$("reel").hidden = document.querySelector(".reel-nav").hidden = !shots.length;
const turn = by => {
  const reel = $("reel"), width = reel.firstElementChild.offsetWidth + 16;
  const end = reel.scrollLeft + reel.clientWidth >= reel.scrollWidth - 4;
  reel.scrollTo({ left: by > 0 && end ? 0 : reel.scrollLeft + by * width, behavior: calm ? "auto" : "smooth" });
};
$("prev").addEventListener("click", () => turn(-1));
$("next").addEventListener("click", () => turn(1));
// The slideshow moves by itself while it is on screen and nobody is touching it.
if (!calm && shots.length) {
  let seen = false;
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.5 }).observe($("reel"));
  setInterval(() => { if (seen && !$("reel").matches(":hover, :focus-within")) turn(1); }, 4500);
}

// Headings arrive letter by letter.
for (const title of document.querySelectorAll(".title")) {
  let i = 0;
  title.setAttribute("aria-label", title.textContent);
  const split = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType !== 3) { split(child); continue; }
      child.replaceWith(...child.textContent.split(/( )/).map(word => {
        if (word === " ") return document.createTextNode(" ");
        const w = document.createElement("span");
        w.className = "word"; w.ariaHidden = true;
        for (const ch of word) {
          const s = document.createElement("span");
          s.className = "ch"; s.textContent = ch; s.style.setProperty("--i", i++);
          w.append(s);
        }
        return w;
      }));
    }
  };
  split(title);
}

// The big sentence lights up word by word.
const statement = document.querySelector("[data-light]");
statement.innerHTML = statement.textContent.split(" ").map(w => `<span${/friends|town|Dublin|taxi/.test(w) ? ' class="hot"' : ""}>${w}</span>`).join(" ");
const words = [...statement.children];

// The line under the logo types itself.
const typed = document.querySelector("[data-type]");
const lines = typed.dataset.type.split("|");
if (!calm) {
  let line = 0, n = lines[0].length, step = -1;
  const type = () => {
    n += step;
    typed.textContent = lines[line].slice(0, n);
    let wait = step > 0 ? 55 : 25;
    if (n === 0) { step = 1; line = (line + 1) % lines.length; }
    else if (step > 0 && n === lines[line].length) { step = -1; wait = 1800; }
    setTimeout(type, wait);
  };
  setTimeout(type, 3200);
}

// Things slide in as you reach them; numbers count up.
const seen = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add("in");
    seen.unobserve(e.target);
    const num = e.target.querySelector("[data-count]");
    if (num && !calm) {
      const end = +num.dataset.count, t0 = performance.now();
      const up = t => { const k = Math.max(0, Math.min(1, (t - t0) / 900)); num.textContent = Math.round(end * k); if (k < 1) requestAnimationFrame(up); };
      requestAnimationFrame(up);
    }
  }
}, { threshold: 0.15 });
document.documentElement.classList.add("js");
for (const node of document.querySelectorAll(".reveal")) seen.observe(node);

// One loop for everything that follows the scroll.
const bands = [...document.querySelectorAll("[data-band]")].map(el => ({ p: el.firstElementChild, dir: +el.dataset.band, x: 0 }));
const track = document.querySelector(".track"), rail = document.querySelector(".rail"), panels = [...rail.children];
const road = document.querySelector(".road"), speedo = $("speedo"), dial = speedo.querySelector(".fill"), kmh = speedo.querySelector("b");
const clamp = v => Math.max(0, Math.min(1, v));
let lastY = scrollY, speed = 0, before = performance.now();
function tick(now) {
  const dt = Math.max(0.001, Math.min(0.05, (now - before) / 1000)); before = now;
  const y = scrollY;
  speed += (Math.min(320, Math.abs(y - lastY) / dt / 12) - speed) * 0.12;
  lastY = y;
  $("nav").classList.toggle("solid", y > innerHeight * 0.6);
  $("progress").style.transform = `scaleX(${y / (document.documentElement.scrollHeight - innerHeight) || 0})`;
  speedo.classList.toggle("on", speed > 4);
  dial.style.strokeDashoffset = 100 - Math.min(100, speed / 3.2);
  kmh.textContent = Math.round(speed);
  if (!calm) {
    for (const b of bands) {
      const half = b.p.scrollWidth / 2;
      b.x = (b.x + (50 + speed * 4) * dt) % half;
      b.p.style.transform = `translateX(${b.dir > 0 ? -b.x : b.x - half}px)`;
    }
  }
  const sideways = getComputedStyle(rail).position === "sticky";
  const r = track.getBoundingClientRect();
  const k = clamp(-r.top / (r.height - innerHeight));
  rail.style.transform = sideways ? `translateX(${-k * 2 * track.clientWidth}px)` : "";
  panels.forEach((p, i) => p.style.setProperty("--shift", sideways ? `${(k * 2 - i) * 8}%` : "0%"));
  const s = statement.getBoundingClientRect();
  const lit = clamp((innerHeight * 0.9 - s.top) / (s.height + innerHeight * 0.3)) * words.length;
  words.forEach((w, i) => w.classList.toggle("lit", i < lit));
  road.style.setProperty("--run", `${clamp((innerHeight * 0.95 - road.getBoundingClientRect().top) / (innerHeight * 0.6)) * 100}%`);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// Mouse: the hero leans, tiles tilt.
if (!calm && matchMedia("(pointer: fine)").matches) {
  const slideBox = document.querySelector(".slides");
  document.querySelector(".hero").addEventListener("pointermove", e => {
    slideBox.style.setProperty("--mx", `${(0.5 - e.clientX / innerWidth) * 26}px`);
    slideBox.style.setProperty("--my", `${(0.5 - e.clientY / innerHeight) * 18}px`);
  });
  for (const tile of document.querySelectorAll(".tile")) {
    tile.addEventListener("pointermove", e => {
      const r = tile.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      for (const [k, v] of [["--rx", `${(0.5 - y) * 7}deg`], ["--ry", `${(x - 0.5) * 7}deg`], ["--px", `${x * 100}%`], ["--py", `${y * 100}%`]]) tile.style.setProperty(k, v);
    });
    tile.addEventListener("pointerleave", () => { tile.style.removeProperty("--rx"); tile.style.removeProperty("--ry"); });
  }
}

// The driving demo. Nothing 3D is loaded until you ask for it.
const stage = $("stage"), start = $("start");
let demo, outline, box2;
const KEYS = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "drift" };
const clockText = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
const set = (id, value) => { const el = $(id); if (el.textContent !== String(value)) el.textContent = value; };
function hud(d) {
  set("kmh", d.kmh); set("gear", d.gear); set("place", d.place); set("lapno", d.lap);
  set("lap", clockText(d.time)); set("best", d.best ? clockText(d.best) : "--");
  set("score", d.score); set("combo", d.combo > 5 ? `+${d.combo}` : "");
  set("note", d.finished ? `${["1st", "2nd", "3rd"][d.place - 1]} · ${clockText(d.total)} · R to go again` : d.count);
  $("note").classList.toggle("small", d.finished);
  $("rev").style.strokeDashoffset = 100 - d.rpm * 100;
  stage.classList.toggle("boosting", d.boost);
  const g = $("map").getContext("2d");
  if (!outline) {
    const xs = d.line.map(p => p.x), zs = d.line.map(p => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs);
    const k = 140 / Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0);
    box2 = p => [10 + (p.x - x0) * k, 10 + (p.z - z0) * k];
    outline = new Path2D(); d.line.forEach((p, i) => outline[i ? "lineTo" : "moveTo"](...box2(p))); outline.closePath();
  }
  g.clearRect(0, 0, 160, 160);
  g.strokeStyle = "#f3f4f2"; g.lineWidth = 5; g.lineJoin = "round"; g.stroke(outline);
  const dot = (p, colour, r) => { g.fillStyle = colour; g.beginPath(); g.arc(...box2(p), r, 0, 7); g.fill(); };
  for (const p of d.others) dot(p, "#9aa3ad", 5);
  dot(d.me, "#ff5a1f", 7);
}
start.addEventListener("click", async () => {
  start.disabled = true; start.textContent = "Loading…";
  try {
    const { createDemo } = await import("./demo.js");
    let steps = 0;
    $("load").hidden = false;
    demo = await createDemo(stage, hud, text => { start.textContent = text; $("load").style.setProperty("--done", [15, 55, 85][steps++] + "%"); });
  } catch (err) {
    console.error(err);
    start.textContent = "Couldn't load. Try again"; start.disabled = false; $("load").hidden = true;
    return;
  }
  demo.sound().catch(err => console.warn(err));
  $("cover").hidden = true; $("hud").hidden = false; $("picker").hidden = false;
  demo.cars.forEach((name, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = name; b.setAttribute("aria-pressed", i === 0);
    b.addEventListener("click", () => {
      demo.setCar(i);
      [...$("picker").children].forEach((c, n) => c.setAttribute("aria-pressed", n === i));
      stage.focus({ preventScroll: true });
    });
    $("picker").append(b);
  });
  stage.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  stage.focus({ preventScroll: true });
  demo.run(true);
  // Sleep when it is off screen or the tab is hidden.
  let seenNow = true;
  const awake = () => demo.run(seenNow && !document.hidden);
  new IntersectionObserver(([e]) => { seenNow = e.isIntersecting; awake(); }, { threshold: 0.2 }).observe(stage);
  document.addEventListener("visibilitychange", awake);
});
$("view").addEventListener("click", () => { demo?.camera(); stage.focus({ preventScroll: true }); });
let quiet = false;
$("mute").addEventListener("click", () => { quiet = !quiet; demo?.mute(quiet); $("mute").textContent = quiet ? "Sound off" : "Sound on"; });
// Keys only reach the car while the demo has focus, so the page still scrolls normally.
for (const [type, down] of [["keydown", true], ["keyup", false]]) stage.addEventListener(type, e => {
  if (!demo) return;
  if (e.code === "Escape") return stage.blur();
  if (e.code === "KeyR" && down) return demo.reset();
  if (e.code === "KeyC" && down && !e.repeat) return demo.camera();
  const k = KEYS[e.code];
  if (k) { demo.keys[k] = down; e.preventDefault(); }
});
stage.addEventListener("focusout", e => { if (demo && !stage.contains(e.relatedTarget)) for (const k in demo.keys) demo.keys[k] = false; });
stage.addEventListener("pointerdown", () => { if (demo) stage.focus({ preventScroll: true }); });
for (const b of document.querySelectorAll("[data-key]")) {
  const set = on => e => { e.preventDefault(); if (demo) demo.keys[b.dataset.key] = on; };
  b.addEventListener("pointerdown", set(true));
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(t, set(false));
}
$("stage").addEventListener("contextmenu", e => { if (demo) e.preventDefault(); });
$("full").addEventListener("click", () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.());

// Show which version the download button gives.
fetch("https://api.github.com/repos/AiwanSpartan/sideways-game/releases/latest")
  .then(r => r.ok ? r.json() : null)
  .then(release => { if (release) document.querySelector("[data-version]").textContent = `Version ${release.tag_name.slice(1)} for Windows 10 and 11`; })
  .catch(() => {});
