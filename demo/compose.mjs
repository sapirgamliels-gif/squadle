/**
 * Turns the recordings from record.mjs into MP4s with ffmpeg:
 *   demo/videos/squadle-demo-side-by-side.mp4  both phones next to each other on a light sky-blue
 *                                              background, 1920×1080, in sync (one shared clock)
 *   demo/videos/user-a.mp4, user-b.mp4         each phone on its own, 780×1688 (2×), 30 fps, H.264
 *   demo/videos/user-a.webm, user-b.webm       Playwright's own recordings (390×844), as recorded
 * The background, the phone bodies and the rounded screen mask are drawn by the browser
 * (Playwright) as PNGs, then ffmpeg puts the two screens in.
 *   usage: node demo/compose.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "out");
const VIDEOS = path.join(HERE, "videos");
fs.mkdirSync(VIDEOS, { recursive: true });
const SEED = JSON.parse(fs.readFileSync(path.join(HERE, ".seed.json"), "utf8"));
const FPS = 30;

// Canvas and phone geometry (1920×1080; the screen keeps the 390:844 shape)
const W = 1920, H = 1080;
const SCREEN = { w: 418, h: 904, r: 40 };
const BEZEL = 13;
const BODY = { w: SCREEN.w + 2 * BEZEL, h: SCREEN.h + 2 * BEZEL, r: SCREEN.r + BEZEL };
const GAP = 170;
const TOP = 118;
const left = Math.round((W - (2 * BODY.w + GAP)) / 2);
const phones = [
  { x: left, label: `${SEED.users.emma.first}`, sub: "User A · makes the plan", color: "#FF8A1F" },
  { x: left + BODY.w + GAP, label: `${SEED.users.liam.first}`, sub: "User B · gets the invite", color: "#F7457A" },
];

const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });

// ------------------------------------------------------------------ 1. each phone on its own
for (const name of ["user-a", "user-b"]) {
  const list = path.join(OUT, `frames-${name}.txt`);
  if (!fs.existsSync(list)) throw new Error(`No capture for ${name}: run record.mjs first`);
  ff([
    "-f", "concat", "-safe", "0", "-i", list,
    "-vf", `fps=${FPS},scale=780:1688:flags=lanczos,format=yuv420p`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-movflags", "+faststart",
    path.join(VIDEOS, `${name}.mp4`),
  ]);
  fs.copyFileSync(path.join(OUT, `${name}.webm`), path.join(VIDEOS, `${name}.webm`));
  console.log(`demo/videos/${name}.mp4, demo/videos/${name}.webm`);
}

// ------------------------------------------------------------------ 2. background and mask (browser-drawn)
const tmp = path.join(OUT, "compose-tmp");
fs.mkdirSync(tmp, { recursive: true });
const logo = fs.readFileSync(path.join(HERE, "..", "public", "squadle-wordmark.svg"), "utf8");
const bgHtml = `<!doctype html><html><head><style>
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  body{background:radial-gradient(1200px 700px at 50% 0%,#F2F9FF 0%,#DDF0FF 45%,#C9E6FF 100%)}
  .phone{position:absolute;top:${TOP}px;width:${BODY.w}px;height:${BODY.h}px;border-radius:${BODY.r}px;background:#1D2333;
         box-shadow:0 30px 60px rgba(29,43,83,.28),0 6px 16px rgba(29,43,83,.18),inset 0 0 0 2px #3A4256}
  .screen{position:absolute;left:${BEZEL}px;top:${BEZEL}px;width:${SCREEN.w}px;height:${SCREEN.h}px;border-radius:${SCREEN.r}px;background:#000}
  .label{position:absolute;top:${TOP - 74}px;width:${BODY.w}px;text-align:center;color:#1F2A4D}
  .label b{font-size:30px;font-weight:800;display:inline-flex;align-items:center;gap:10px}
  .label i{display:inline-block;width:14px;height:14px;border-radius:50%}
  .label span{display:block;font-size:17px;font-weight:600;color:#5A6787;margin-top:2px}
  .logo{position:absolute;left:50%;top:${TOP + BODY.h / 2 - 40}px;transform:translateX(-50%);width:${GAP - 30}px;opacity:.95}
  .logo svg{width:100%;height:auto}
</style></head><body>
  ${phones.map((p) => `
    <div class="label" style="left:${p.x}px"><b><i style="background:${p.color}"></i>${p.label}</b><span>${p.sub}</span></div>
    <div class="phone" style="left:${p.x}px"><div class="screen"></div></div>`).join("")}
  <div class="logo">${logo}</div>
</body></html>`;
const maskHtml = `<!doctype html><html><body style="margin:0;background:#000">
  <div style="width:${SCREEN.w}px;height:${SCREEN.h}px;border-radius:${SCREEN.r}px;background:#fff"></div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.setContent(bgHtml);
await page.screenshot({ path: path.join(tmp, "background.png") });
await page.setViewportSize({ width: SCREEN.w, height: SCREEN.h });
await page.setContent(maskHtml);
await page.screenshot({ path: path.join(tmp, "mask.png") });
await browser.close();

// ------------------------------------------------------------------ 3. side by side
const sx = (p) => p.x + BEZEL;
const sy = TOP + BEZEL;
const screen = (i, input) =>
  `[${input}:v]fps=${FPS},scale=${SCREEN.w}:${SCREEN.h}:flags=lanczos,format=rgba[s${i}];` +
  `[s${i}][m${i}]alphamerge[r${i}];`;
const seconds = Math.min(
  ...["user-a", "user-b"].map((n) =>
    Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(VIDEOS, `${n}.mp4`)]).toString()),
  ),
);
ff([
  "-loop", "1", "-framerate", String(FPS), "-t", seconds.toFixed(3), "-i", path.join(tmp, "background.png"),
  "-i", path.join(VIDEOS, "user-a.mp4"),
  "-i", path.join(VIDEOS, "user-b.mp4"),
  "-loop", "1", "-framerate", String(FPS), "-t", seconds.toFixed(3), "-i", path.join(tmp, "mask.png"),
  "-filter_complex",
  `[3:v]format=gray,split=2[m0][m1];` +
    screen(0, 1) +
    screen(1, 2) +
    `[0:v][r0]overlay=${sx(phones[0])}:${sy}:shortest=1[t];` +
    `[t][r1]overlay=${sx(phones[1])}:${sy}:shortest=1,format=yuv420p[v]`,
  "-map", "[v]",
  "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-r", String(FPS), "-t", seconds.toFixed(3), "-movflags", "+faststart",
  path.join(VIDEOS, "squadle-demo-side-by-side.mp4"),
]);
fs.rmSync(tmp, { recursive: true, force: true });
console.log("demo/videos/squadle-demo-side-by-side.mp4");
