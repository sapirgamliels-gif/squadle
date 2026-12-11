/**
 * Records the Squadle demo on two phones (390×844), against the LOCAL mock only:
 *   User A (Emma) makes a plan, invites the squad and opens a place poll;
 *   User B (Liam) gets the invite in the notifications, opens it and votes;
 *   Olivia, Noah, Sophie and Jake react from a script in the background;
 *   the poll closes ("It's decided!" on both phones), the plan moves to Upcoming plans,
 *   then Emma opens Memories and a past event.
 * Two recordings of each phone:
 *   - Playwright's own video (recordVideo, "video: on"): demo/out/user-a.webm, user-b.webm (390×844)
 *   - a sharp 2× capture of every frame the phone paints (Chrome screencast, 780×1688 JPEGs with
 *     their times): demo/out/frames-user-a/, frames-user-b/ + their lists, which compose.mjs turns
 *     into the MP4s. Both phones share one clock, so they line up exactly.
 *   usage: node demo/record.mjs   (mock, seed and the app must be up: see demo/run.sh)
 *   SHOTS=dir node demo/record.mjs   also saves a screenshot at each step (for checking)
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { ANON_KEY, MOCK_URL } from "./mock-supabase/keys.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "out");
const APP = process.env.APP_URL ?? "http://localhost:3000";
const SEED = JSON.parse(fs.readFileSync(path.join(HERE, ".seed.json"), "utf8"));
const SHOTS = process.env.SHOTS;
const VIEW = { width: 390, height: 844 };
const SCALE = 2; // the screencast captures 780×1688, sharp text

if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(APP) || !/^http:\/\/localhost/.test(MOCK_URL))
  throw new Error("The demo records against localhost only");

fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(5)}s]`, ...a);

// ------------------------------------------------------------------ the background friends (a script)
async function bot(key) {
  const u = SEED.users[key];
  const sb = createClient(MOCK_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email: u.email, password: SEED.password });
  if (error) throw new Error(`${key}: ${error.message}`);
  const must = async (label, p) => {
    const { data, error } = await p;
    if (error) throw new Error(`${key} ${label}: ${error.message}`);
    log(`  ${u.first} ${label}`);
    return data;
  };
  return {
    accept: (planId) => must("accepts the invite", sb.from("plan_participants").update({ status: "confirmed" }).eq("plan_id", planId).eq("user_id", u.id)),
    suggest: (planId, location) => must(`suggests ${location}`, sb.from("plan_location_suggestions").insert({ plan_id: planId, suggested_by: u.id, location })),
    vote: async (planId, location) => {
      const { data } = await sb.from("plan_location_suggestions").select("suggestion_id").eq("plan_id", planId).eq("location", location).single();
      return must(`votes for ${location}`, sb.rpc("vote_location", { p_suggestion_id: data.suggestion_id }));
    },
    free: (date, start, end, note = null) =>
      must(`marks free time ${date} ${start}–${end}`, sb.rpc("save_free_slot", {
        p_slot_id: null, p_date: date, p_start: start, p_end: end, p_note: note, p_visibility: "all_friends",
      })),
  };
}

// ------------------------------------------------------------------ phones
/** A soft circle where a finger taps, so viewers can follow along */
const TAP_SCRIPT = `
  addEventListener('pointerdown', (e) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:44px;height:44px;border-radius:50%;' +
      'background:rgba(47,107,255,.28);border:2px solid rgba(47,107,255,.65);transform:translate(-50%,-50%) scale(.6);' +
      'transition:transform .35s ease-out,opacity .45s ease-out;left:' + e.clientX + 'px;top:' + e.clientY + 'px';
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.transform = 'translate(-50%,-50%) scale(1.15)'; d.style.opacity = '0'; });
    setTimeout(() => d.remove(), 600);
  }, true);
`;

async function loginState(browser, key) {
  const ctx = await browser.newContext({ viewport: VIEW });
  const page = await ctx.newPage();
  await page.goto(`${APP}/login`);
  await page.fill("input[name=login]", SEED.users[key].email);
  await page.fill("input[type=password]", SEED.password);
  await page.keyboard.press("Enter");
  await page.waitForURL("**/homepage**", { timeout: 60000 });
  const state = await ctx.storageState();
  await ctx.close();
  return state;
}

async function phone(browser, name, state) {
  const ctx = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: true,
    timezoneId: "Asia/Jerusalem",
    locale: "en-GB",
    storageState: state,
    recordVideo: { dir: path.join(OUT, `raw-${name}`), size: VIEW },
  });
  await ctx.addInitScript(TAP_SCRIPT);
  const page = await ctx.newPage();
  const started = Date.now();
  // The high-quality capture: every painted frame at 2×, with the time it was painted
  const dir = path.join(OUT, `frames-${name}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const frames = [];
  const cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = path.join(dir, `${String(frames.length).padStart(6, "0")}.jpg`);
    frames.push({ t: metadata.timestamp ?? Date.now() / 1000, file });
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: VIEW.width * SCALE,
    maxHeight: VIEW.height * SCALE,
    everyNthFrame: 1,
  });
  page.setDefaultTimeout(20000);
  let n = 0;
  const shot = async (label) => {
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${String(++n).padStart(2, "0")}-${label}.png`) });
  };
  return { ctx, page, started, shot, name, frames, cdp };
}

/** Types like a person */
const typeIn = async (locator, text) => {
  await locator.click();
  await locator.pressSequentially(text, { delay: 70 });
};
/** Scrolls an element into the middle of its scroller, smoothly */
const reveal = (locator) =>
  locator.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));

// ------------------------------------------------------------------ the scene
const browser = await chromium.launch();
log("logging in (not recorded)");
const [stateA, stateB] = await Promise.all([loginState(browser, "emma"), loginState(browser, "liam")]);
const [olivia, noah, sophie, jake] = await Promise.all(["olivia", "noah", "sophie", "jake"].map(bot));

const A = await phone(browser, "user-a", stateA);
const B = await phone(browser, "user-b", stateB);
const marks = {};
const mark = (label) => (marks[label] = Date.now());

// Plan date: next Thursday at 20:30
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
let planDate = addDays(SEED.today, 1);
while (new Date(`${planDate}T12:00:00Z`).getUTCDay() !== 4) planDate = addDays(planDate, 1);
if (planDate < addDays(SEED.today, 4)) planDate = addDays(planDate, 7);

try {
  await Promise.all([A.page.goto(`${APP}/homepage`), B.page.goto(`${APP}/homepage`)]);
  await Promise.all([A.page.waitForLoadState("networkidle"), B.page.waitForLoadState("networkidle")]);
  mark("start");
  log("both phones on the calendar");
  await sleep(2500);
  await A.shot("home");

  // ---- A: make a plan, invite the squad
  log("A: Make a plan");
  await A.page.getByRole("button", { name: "Make a plan" }).click();
  await sleep(1200);
  await typeIn(A.page.getByPlaceholder("Pizza night"), "Sushi night 🍣");
  await sleep(600);
  await A.page.getByRole("button", { name: /The Squad/ }).click();
  await sleep(1200);
  await A.shot("squad-picked");
  const date = A.page.locator("input[type=date]");
  await reveal(date);
  await sleep(700);
  await date.fill(planDate);
  await sleep(500);
  await A.page.locator("input[type=time]").fill("20:30");
  await sleep(900);
  await A.shot("form-filled");
  await A.page.getByRole("button", { name: "Make the plan" }).click();
  await A.page.waitForURL(/plan=\d+/);
  const planId = Number(new URL(A.page.url()).searchParams.get("plan"));
  log(`A: plan ${planId} made`);
  await sleep(1800);
  await A.shot("plan-open");
  await B.shot("invite-arrived");

  // ---- A: two place ideas; Olivia accepts and adds a third (live on A's phone)
  const suggest = A.page.getByPlaceholder("Suggest a place");
  await reveal(suggest);
  await sleep(800);
  await typeIn(suggest, "Moon Sushi Bar");
  await A.page.getByRole("button", { name: "Add", exact: true }).click();
  await sleep(1000);
  await typeIn(suggest, "Yakimono");
  await A.page.getByRole("button", { name: "Add", exact: true }).click();
  await sleep(900);
  await olivia.accept(planId);
  await sleep(700);
  await olivia.suggest(planId, "Sushi Samba");
  await sleep(1800);
  await A.shot("ideas");

  // ---- A: send the poll
  log("A: Send a poll");
  await reveal(A.page.getByRole("button", { name: "Send a poll" }));
  await sleep(700);
  await A.page.getByRole("button", { name: "Send a poll" }).click();
  await sleep(1500);
  await A.shot("poll-open");
  await noah.accept(planId);
  await jake.free(addDays(SEED.today, 2), "19:00", "23:00", "Anyone for drinks?");

  // ---- B: the invite in the notifications → the plan → I'm in → vote
  log("B: opens the notifications");
  await B.page.getByRole("button", { name: /^Menu/ }).click();
  await sleep(1000);
  await B.shot("menu");
  await B.page.getByRole("menuitem", { name: /Notifications/ }).click();
  await sleep(1600);
  await B.shot("notifications");
  await B.page.getByRole("link", { name: /invited you|Sushi night/ }).first().click();
  await B.page.waitForURL(/plan=\d+/);
  await sleep(1800);
  await B.shot("plan");
  log("B: I'm in");
  await B.page.getByRole("button", { name: "I'm in" }).first().click();
  await sleep(1600);

  // A votes meanwhile
  log("A: votes");
  const cardA = A.page.getByRole("button", { name: /Moon Sushi Bar/ }).first();
  await reveal(cardA);
  await sleep(600);
  await cardA.click();
  await sleep(900);
  await olivia.vote(planId, "Sushi Samba");
  await sleep(1200);

  log("B: votes");
  const cardB = B.page.getByRole("button", { name: /Moon Sushi Bar/ }).first();
  await reveal(cardB);
  await sleep(1000);
  await B.shot("poll");
  await cardB.click();
  await sleep(1600);
  await noah.vote(planId, "Moon Sushi Bar");
  await sleep(1800);
  await sophie.free(addDays(SEED.today, 3), "18:00", "22:00");
  await sleep(600);
  mark("last-vote");
  await sophie.accept(planId);
  await sleep(500);
  await sophie.vote(planId, "Moon Sushi Bar"); // everyone has voted: the poll closes by itself

  // ---- It's decided! on both phones
  log("waiting for It's decided!");
  await Promise.all([
    A.page.getByText("It's decided!").waitFor({ timeout: 15000 }),
    B.page.getByText("It's decided!").waitFor({ timeout: 15000 }),
  ]);
  mark("decided");
  await sleep(3500);
  await A.shot("decided");
  await B.shot("decided");
  await B.page.getByRole("button", { name: "Yay, got it" }).click();
  await sleep(500);
  await A.page.getByRole("button", { name: "Yay, got it" }).click();
  await sleep(1500);

  // ---- both: back to the calendar, the plan is in Upcoming plans
  log("both: close the plan, Upcoming plans");
  await Promise.all([
    B.page.getByRole("button", { name: "Close" }).last().click(),
    sleep(400).then(() => A.page.getByRole("button", { name: "Close" }).last().click()),
  ]);
  await sleep(1500);
  const upA = A.page.getByRole("heading", { name: "Upcoming plans" });
  const upB = B.page.getByRole("heading", { name: "Upcoming plans" });
  await Promise.all([reveal(upA), reveal(upB)]);
  await sleep(1200);
  await Promise.all([
    reveal(A.page.getByText("Sushi night 🍣").first()),
    reveal(B.page.getByText("Sushi night 🍣").first()),
  ]);
  mark("upcoming");
  await sleep(3000);
  await A.shot("upcoming");
  await B.shot("upcoming");

  // ---- A: Memories → a past event
  log("A: Memories");
  const mem = A.page.getByRole("link", { name: /Memories/ }).last();
  await reveal(mem);
  await sleep(1200);
  await mem.click();
  await A.page.waitForURL("**/history**");
  await A.page.waitForLoadState("networkidle");
  await sleep(3000);
  await A.shot("memories");
  log("A: previous month");
  await A.page.getByRole("link", { name: "Previous month" }).click();
  await A.page.waitForURL(/month=/);
  await A.page.waitForLoadState("networkidle");
  await sleep(3000);
  await A.shot("memories-prev");
  const day = A.page.getByRole("link", { name: /birthday/i }).first();
  await day.click();
  await A.page.waitForURL("**/album/**");
  await A.page.waitForLoadState("networkidle");
  await sleep(3500);
  await A.shot("album");
  await reveal(A.page.getByRole("heading", { name: "Notes" }));
  await sleep(3000);
  await A.shot("album-scrolled");
  log("done");
} catch (e) {
  await A.page.screenshot({ path: path.join(OUT, "error-a.png") }).catch(() => {});
  await B.page.screenshot({ path: path.join(OUT, "error-b.png") }).catch(() => {});
  throw e;
} finally {
  mark("end");
  await Promise.all([A.cdp.send("Page.stopScreencast").catch(() => {}), B.cdp.send("Page.stopScreencast").catch(() => {})]);
  // ffmpeg concat lists: each frame shows until the next one, from the scene's start to its end
  for (const p of [A, B]) {
    const from = (marks.start ?? 0) / 1000, to = marks.end / 1000;
    const f = p.frames.filter((x, i) => x.t >= from || p.frames[i + 1]?.t > from).filter((x) => x.t <= to);
    const lines = f.map((x, i) => {
      const s = Math.max(x.t, from), e = i + 1 < f.length ? f[i + 1].t : to;
      return `file '${x.file}'\nduration ${Math.max(0, e - s).toFixed(4)}`;
    });
    if (f.length) lines.push(`file '${f.at(-1).file}'`);
    fs.writeFileSync(path.join(OUT, `frames-${p.name}.txt`), lines.join("\n") + "\n");
    log(`${p.name}: ${f.length} frames`);
  }
  const pathA = await A.page.video()?.path();
  const pathB = await B.page.video()?.path();
  await A.ctx.close();
  await B.ctx.close();
  await browser.close();
  // Fixed names next to the raw recordings
  if (pathA) fs.renameSync(pathA, path.join(OUT, "user-a.webm"));
  if (pathB) fs.renameSync(pathB, path.join(OUT, "user-b.webm"));
  fs.rmSync(path.join(OUT, "raw-user-a"), { recursive: true, force: true });
  fs.rmSync(path.join(OUT, "raw-user-b"), { recursive: true, force: true });
  // Seconds into each recording where the scene starts and ends, so both line up
  const at = (t, p) => (t - p.started) / 1000;
  fs.writeFileSync(
    path.join(OUT, "timing.json"),
    JSON.stringify({
      a: { start: at(marks.start, A), end: at(marks.end, A) },
      b: { start: at(marks.start, B), end: at(marks.end, B) },
      marks: Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, (v - marks.start) / 1000])),
    }, null, 2),
  );
}
