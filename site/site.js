import { FEED, SETTLED, Scene, paint } from "./blocks.js";

const $ = (id) => document.getElementById(id);
// The picture. The cards appear once. Then one keeps crumbling and the stream moves. People who don't want motion get a still.
const still = matchMedia("(prefers-reduced-motion: reduce)"), canvas = $("scene"), pause = $("pause");
let scene, cell, clock = 0, last, frame, paused = false, seen = true;
function layOut() {
  const hero = canvas.closest(".hero").getBoundingClientRect(), spot = $("spot").getBoundingClientRect(), sharp = Math.min(devicePixelRatio || 1, 2);
  // Whole device pixels keep the blocks crisp. The feed takes the space beside or below the words.
  cell = Math.max(3, Math.min(9, Math.floor(Math.min(spot.width / (FEED.w + 1), spot.height / (FEED.h + 9)) * sharp) / sharp));
  const columns = Math.ceil(hero.width / cell), rows = Math.ceil(hero.height / cell);
  Object.assign(canvas, { width: columns * cell * sharp, height: rows * cell * sharp });
  canvas.style.width = `${columns * cell}px`;
  canvas.style.height = `${rows * cell}px`;
  const left = (spot.left - hero.left + (spot.width - FEED.w * cell) / 2) / cell, top = (spot.top - hero.top + Math.max(0, spot.height - (FEED.h + 9) * cell) / 2) / cell;
  scene = new Scene(columns, rows, Math.floor(left), Math.floor(top), Math.min(1, cell / 7));
  draw();
}
const draw = () => paint(canvas.getContext("2d"), scene.draw(still.matches ? SETTLED : clock), scene.columns, canvas.width / scene.columns);
function tick(now) {
  frame = undefined;
  if (still.matches || paused || !seen || document.hidden) { last = undefined; return; }
  // About 30 pictures a second are enough for blocks.
  if (last === undefined || now - last > 30) { clock += Math.min(0.1, (now - (last ?? now)) / 1000); last = now; draw(); }
  frame = requestAnimationFrame(tick);
}
const play = () => { frame ??= requestAnimationFrame(tick); };
layOut();
play();
let width = innerWidth;
// Phones change the height while scrolling, which must not start the picture over.
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; layOut(); play(); } });
still.addEventListener("change", () => { pause.hidden = still.matches; draw(); play(); });
document.addEventListener("visibilitychange", play);
new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; play(); }).observe(canvas);
pause.hidden = still.matches;
pause.addEventListener("click", () => {
  paused = !paused;
  // Pausing while the cards appear would leave a mess on screen.
  if (paused && clock < SETTLED) { clock = SETTLED; draw(); }
  pause.textContent = paused ? "Play the picture" : "Pause the picture";
  play();
});

const agent = navigator.userAgent, phone = /Android|iPhone|iPad|Mobile/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1);
const copy = (text) => navigator.clipboard?.writeText(text).then(() => true, () => false) ?? false;
const [chrome, firefox] = document.querySelectorAll("[data-get]");
if (phone) {
  // Phones can't run the extension, so the useful thing is the link.
  firefox.hidden = true;
  chrome.textContent = "Copy the link for your computer";
  chrome.removeAttribute("download");
  chrome.href = "/";
  chrome.addEventListener("click", async (event) => {
    event.preventDefault();
    chrome.textContent = await copy("https://dross.conifer.build") ? "Link copied" : "dross.conifer.build";
  });
} else {
  if (/Firefox/.test(agent)) { firefox.classList.remove("plain"); chrome.classList.add("plain"); $("get").prepend(firefox); }
  if (/Edg\//.test(agent)) { chrome.textContent = "Download for Edge"; $("address").textContent = "edge://extensions"; }
  for (const link of [chrome, firefox]) {
    // The download starts first.
    link.addEventListener("click", () => setTimeout(() => {
      const next = document.querySelector(`[data-next="${link.dataset.get}"]`);
      $("get").hidden = true;
      next.hidden = false;
      next.focus({ preventScroll: true });
    }));
  }
}
for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const code = $(button.dataset.copy);
    if (!await copy(code.textContent)) getSelection().selectAllChildren(code);
    else { button.textContent = "Copied"; setTimeout(() => { button.textContent = "Copy"; }, 2000); }
  });
}
