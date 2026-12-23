const $ = id => document.getElementById(id);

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
