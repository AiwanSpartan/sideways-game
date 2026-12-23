// The car list lives only here, so names are easy to change.
// bars: speed, acceleration, handling, drift, off-road, weight (copied from the game's car_catalog.gd)
const CARS = [
  {"id": "comet", "name": "Boxer Six", "kind": "Sports coupe", "perk": "Boost pads last 50% longer.", "bars": [0.75, 0.65, 0.75, 0.6, 0.4, 0.55]},
  {"id": "viper", "name": "Screaming V10", "kind": "Supercar", "perk": "Boosts push it 20% harder.", "bars": [1.0, 1.0, 1.0, 0.4, 0.15, 0.65]},
  {"id": "kite", "name": "Droptop", "kind": "Open roadster", "perk": "Slides charge boost 30% faster.", "bars": [0.25, 0.25, 0.3, 0.75, 0.35, 0.25]},
  {"id": "bolt", "name": "Hot Hatch", "kind": "Compact hatchback", "perk": "Free boost at GO, shorter spin-outs.", "bars": [0.65, 0.5, 0.8, 0.5, 0.4, 0.55]},
  {"id": "ronin", "name": "Countersteer", "kind": "Drift coupe", "perk": "Slide boosts last 50% longer.", "bars": [0.35, 0.35, 0.25, 1.0, 0.25, 0.4]},
  {"id": "havoc", "name": "Big Block", "kind": "Muscle car", "perk": "Nitro lasts 50% longer.", "bars": [0.95, 0.75, 0.45, 0.65, 0.3, 1.0]},
  {"id": "dune", "name": "Twin Turbo", "kind": "Sports coupe", "perk": "Pads and nitro last 25% longer.", "bars": [0.45, 0.6, 0.5, 0.8, 0.3, 0.65]},
  {"id": "titan", "name": "Launch Control", "kind": "Supercar", "perk": "Better off-road and on ice.", "bars": [0.95, 1.0, 0.6, 0.35, 0.8, 0.8]},
];
const STATS = ["Speed", "Acceleration", "Handling", "Drift", "Off-road", "Weight"];
const $ = id => document.getElementById(id);
const el = (tag, text = "", cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const press = (box, chosen) => { for (const b of box.children) b.setAttribute("aria-pressed", b === chosen); };

// Garage
let current = 0;
function showCar(i) {
  current = (i + CARS.length) % CARS.length;
  const car = CARS[current], img = $("car-img");
  press($("cars"), $("cars").children[current]);
  img.src = `img/cars/${car.id}.webp`;
  img.alt = car.name;
  img.classList.remove("drive-in");
  void img.offsetWidth; // restarts the animation
  img.classList.add("drive-in");
  $("car-name").textContent = car.name;
  $("car-kind").textContent = car.kind;
  $("car-perk").textContent = car.perk;
  car.bars.forEach((v, n) => { $("stats").children[n].lastChild.firstChild.style.width = `${v * 100}%`; });
}
for (const name of STATS) {
  const row = el("div"), track = el("span");
  track.append(el("i"));
  row.append(el("b", name), track);
  $("stats").append(row);
}
CARS.forEach((car, i) => {
  const b = el("button"), img = el("img");
  b.type = "button";
  b.setAttribute("aria-label", car.name);
  img.src = `img/cars/${car.id}.webp`;
  img.alt = "";
  b.append(img);
  b.addEventListener("click", () => showCar(i));
  $("cars").append(b);
});
$("prev").addEventListener("click", () => showCar(current - 1));
$("next").addEventListener("click", () => showCar(current + 1));
showCar(0);

// Sections slide up as you reach them; the top bar appears after the hero.
const seen = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
}, { threshold: 0.15 });
document.documentElement.classList.add("js");
for (const node of document.querySelectorAll(".reveal")) seen.observe(node);
const nav = () => $("nav").classList.toggle("solid", scrollY > innerHeight * 0.6);
addEventListener("scroll", nav, { passive: true });
nav();
if (matchMedia("(prefers-reduced-motion: reduce)").matches) document.querySelector("video").pause();

// Controls: click a key, or press it on your keyboard.
const keys = [...document.querySelectorAll("[data-action]")];
function light(action) {
  for (const k of keys) k.classList.toggle("lit", k.dataset.action === action);
  $("action").textContent = action;
}
for (const k of keys) k.addEventListener("click", () => light(k.dataset.action));
addEventListener("keydown", e => {
  const key = keys.find(k => k.dataset.code.split(" ").includes(e.code));
  if (!key) return;
  // Stop Space and the arrows scrolling the page while the keyboard is on screen.
  const box = $("keyboard").getBoundingClientRect();
  if (box.top < innerHeight && box.bottom > 0) e.preventDefault();
  light(key.dataset.action);
});

// Show the download button once a release exists.
fetch("https://api.github.com/repos/AiwanSpartan/sideways-game/releases/latest")
  .then(r => r.ok ? r.json() : null)
  .then(release => {
    if (!release) return;
    for (const a of document.querySelectorAll("[data-download]")) a.hidden = false;
    for (const s of document.querySelectorAll("[data-soon]")) s.hidden = true;
    document.querySelector("[data-version]").textContent = `Free for Windows 10 and 11. Latest: ${release.tag_name}`;
  })
  .catch(() => {});
