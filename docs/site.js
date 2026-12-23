// The car list lives only here, so names are easy to change.
const CARS = [
  ["Boxer Six", "Sports coupe", "Boost pads last 50% longer."],
  ["Screaming V10", "Supercar", "Boosts push it 20% harder."],
  ["Droptop", "Open roadster", "Handbrake slides charge their boost 30% faster."],
  ["Hot Hatch", "Compact hatchback", "Hold the gas at GO for a free boost, and spin out for half as long."],
  ["Countersteer", "Drift coupe", "The boost from a slide lasts 50% longer."],
  ["Big Block", "Muscle car", "Nitro lasts 50% longer."],
  ["Twin Turbo", "Sports coupe", "Boost pads and nitro both last 25% longer."],
  ["Launch Control", "Supercar", "Slows down less off the road and grips better on ice."],
];
for (const [name, kind, perk] of CARS) {
  const li = document.createElement("li"), b = document.createElement("b"), i = document.createElement("i");
  b.textContent = name;
  i.textContent = kind;
  li.append(b, i, perk);
  document.getElementById("cars").append(li);
}
// Show the download button once a release exists.
fetch("https://api.github.com/repos/AiwanSpartan/sideways-game/releases/latest")
  .then(r => r.ok ? r.json() : null)
  .then(release => {
    if (!release) return;
    document.querySelector("[data-download]").hidden = false;
    document.querySelector("[data-soon]").hidden = true;
    document.querySelector("[data-version]").textContent = `Free. Windows 10 or 11. Latest: ${release.tag_name}`;
  })
  .catch(() => {});
