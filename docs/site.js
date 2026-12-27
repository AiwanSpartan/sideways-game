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

// Sections slide up as you reach them; the top bar and progress line follow the scroll.
const seen = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); }
}, { threshold: 0.15 });
document.documentElement.classList.add("js");
for (const node of document.querySelectorAll(".reveal")) seen.observe(node);
function scrolled() {
  $("nav").classList.toggle("solid", scrollY > innerHeight * 0.6);
  $("progress").style.transform = `scaleX(${scrollY / (document.documentElement.scrollHeight - innerHeight) || 0})`;
}
addEventListener("scroll", scrolled, { passive: true });
scrolled();

// Show which version the download button gives.
fetch("https://api.github.com/repos/AiwanSpartan/sideways-game/releases/latest")
  .then(r => r.ok ? r.json() : null)
  .then(release => { if (release) document.querySelector("[data-version]").textContent = `Version ${release.tag_name.slice(1)} for Windows 10 and 11`; })
  .catch(() => {});
