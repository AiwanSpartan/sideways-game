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
let demo, outline;
const KEYS = { ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "drift" };
function hud(speedNow, lap, best, score, combo, pts, pos) {
  $("kmh").textContent = speedNow;
  $("lap").textContent = lap.toFixed(1);
  $("best").textContent = best ? best.toFixed(1) : "--";
  $("score").textContent = score;
  $("combo").textContent = combo > 5 ? `+${combo}` : "";
  const g = $("map").getContext("2d");
  const at = p => [(p.x + 160) * 0.42 + 6, (p.z + 80) * 0.42 + 12];
  if (!outline) { outline = new Path2D(); pts.forEach((p, i) => outline[i ? "lineTo" : "moveTo"](...at(p))); outline.closePath(); }
  g.clearRect(0, 0, 140, 140);
  g.strokeStyle = "#f3f4f2"; g.lineWidth = 5; g.stroke(outline);
  g.fillStyle = "#ff5a1f"; g.beginPath(); g.arc(...at(pos), 6, 0, 7); g.fill();
}
start.addEventListener("click", async () => {
  start.disabled = true; start.textContent = "Loading…";
  try {
    const { createDemo } = await import("./demo.js");
    demo = createDemo(stage, hud);
  } catch (err) {
    console.error(err);
    start.textContent = "3D isn't available here";
    return;
  }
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
  // Sleep when it is off screen.
  new IntersectionObserver(([e]) => demo.run(e.isIntersecting), { threshold: 0.2 }).observe(stage);
});
// Keys only reach the car while the demo has focus, so the page still scrolls normally.
for (const [type, down] of [["keydown", true], ["keyup", false]]) stage.addEventListener(type, e => {
  if (!demo) return;
  if (e.code === "Escape") return stage.blur();
  if (e.code === "KeyR" && down) return demo.reset();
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
$("full").addEventListener("click", () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.());

// Show which version the download button gives.
fetch("https://api.github.com/repos/AiwanSpartan/sideways-game/releases/latest")
  .then(r => r.ok ? r.json() : null)
  .then(release => { if (release) document.querySelector("[data-version]").textContent = `Version ${release.tag_name.slice(1)} for Windows 10 and 11`; })
  .catch(() => {});
