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
const MODES = {
  race: { img: ["hero", "canyon", "neon", "aurora"], alt: "Racing", points: ["3 tracks, 3 laps", "2 to 8 online, or vs computer", "Items, drifting, fuel stops"] },
  tag: { img: ["town"], alt: "The seaside town for tag", points: ["Classic, Infection, Hot Bomb", "Open mountain town with tunnels", "Portals and power-ups"] },
  taxi: { img: ["taxi"], alt: "Driving a taxi past pedestrians", points: ["Pick people up, drop them off", "Lights, limits, keep left", "Set around Blanchardstown, Dublin"] },
};

const $ = id => document.getElementById(id);
const el = (tag, text = "", cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const press = (box, chosen) => { for (const b of box.children) b.setAttribute("aria-pressed", b === chosen); };

// Modes
function showMode(key, button) {
  const mode = MODES[key];
  press($("modes"), button);
  const show = name => { $("shot").src = `img/${name}.jpg`; $("shot").alt = mode.alt; };
  show(mode.img[0]);
  $("thumbs").replaceChildren(...(mode.img.length > 1 ? mode.img : []).map(name => {
    const b = el("button");
    b.type = "button";
    b.setAttribute("aria-label", `Picture: ${name}`);
    b.style.backgroundImage = `url(img/${name}.jpg)`;
    b.addEventListener("click", () => { show(name); press($("thumbs"), b); });
    return b;
  }));
  if ($("thumbs").firstChild) press($("thumbs"), $("thumbs").firstChild);
  $("points").replaceChildren(...mode.points.map(p => el("li", p)));
}
for (const b of $("modes").children) b.addEventListener("click", () => showMode(b.dataset.mode, b));
showMode("race", $("modes").firstElementChild);

// Car picker
function showCar(car, button) {
  press($("cars"), button);
  $("car-img").src = `img/cars/${car.id}.webp`;
  $("car-img").alt = car.name;
  $("car-name").textContent = car.name;
  $("car-kind").textContent = car.kind;
  $("car-perk").textContent = car.perk;
  car.bars.forEach((v, i) => { $("stats").children[i].lastChild.firstChild.style.width = `${v * 100}%`; });
}
for (const name of STATS) {
  const row = el("div"), track = el("span");
  track.append(el("i"));
  row.append(el("b", name), track);
  $("stats").append(row);
}
for (const car of CARS) {
  const b = el("button", car.name);
  b.type = "button";
  b.addEventListener("click", () => showCar(car, b));
  $("cars").append(b);
}
showCar(CARS[0], $("cars").firstElementChild);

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
    document.querySelector("[data-download]").hidden = false;
    document.querySelector("[data-soon]").hidden = true;
    document.querySelector("[data-version]").textContent = `Free for Windows 10 and 11. Latest: ${release.tag_name}`;
  })
  .catch(() => {});
