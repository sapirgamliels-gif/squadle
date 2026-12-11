/**
 * Seeds the LOCAL demo database (built by mock-supabase/setup-db.sh) through the local mock:
 * six friends, squads, overlapping free time, upcoming plans, a plan waiting for "Find a time",
 * and past events with photos and notes (Memories) across three months.
 * Writes demo/.seed.json with the users' ids and logins for the recording script.
 *   usage: node demo/seed.mjs   (the mock must be running)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { ANON_KEY, MOCK_URL } from "./mock-supabase/keys.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DB = process.env.DEMO_DB ?? "squadle_demo";
const STORAGE_DIR = path.join(HERE, ".storage");
const PASSWORD = "squadle-demo";

const db = new pg.Client({ database: DB, host: "/var/run/postgresql", user: process.env.PGUSER ?? os.userInfo().username });
await db.connect();

// ------------------------------------------------------------------ dates (Israel time, like the app)
const todayIL = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
const TODAY = todayIL();
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay(); // 0 = Sunday
const nextWeekday = (from, wd, skip = 0) => {
  let d = addDays(from, 1);
  while (weekday(d) !== wd) d = addDays(d, 1);
  return addDays(d, 7 * skip);
};
/** The same day-of-month `months` back from today (clamped to 28) */
const monthsAgo = (months, day) => {
  const [y, m] = TODAY.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - months, Math.min(day, 28)));
  return d.toISOString().slice(0, 10);
};

// ------------------------------------------------------------------ people
const PEOPLE = [
  { key: "emma", first: "Emma", last: "Carter", phone: "0521234501" }, // User A (left phone)
  { key: "liam", first: "Liam", last: "Brooks", phone: "0521234502" }, // User B (right phone)
  { key: "olivia", first: "Olivia", last: "Hayes", phone: "0521234503" },
  { key: "noah", first: "Noah", last: "Bennett", phone: "0521234504" },
  { key: "sophie", first: "Sophie", last: "Turner", phone: "0521234505" },
  { key: "jake", first: "Jake", last: "Morgan", phone: "0521234506" },
];
const U = {};
for (const p of PEOPLE) {
  const sb = createClient(MOCK_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = `${p.key}@squadle.demo`;
  const { data, error } = await sb.auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { first_name: p.first, last_name: p.last, phone: p.phone } },
  });
  if (error) throw new Error(`sign up ${p.key}: ${error.message}`);
  U[p.key] = { ...p, email, id: data.user.id, sb };
}
const ok = async (label, promise) => {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
};
// Nobody sees the product tour or the "take the tour" card in the demo
await db.query(
  "update public.users set main_tour_completed_at = now(), plan_tour_completed_at = now(), tour_offer_count = 2, tour_offer_seen_at = now()",
);

// ------------------------------------------------------------------ friends: everyone with everyone
const keys = Object.keys(U);
for (let i = 0; i < keys.length; i++)
  for (let j = i + 1; j < keys.length; j++) {
    const a = U[keys[i]], b = U[keys[j]];
    await ok("friend request", a.sb.rpc("send_friend_request", { p_user: b.id }));
    await ok("accept", b.sb.from("friendships").update({ status: "accepted" }).eq("requester_id", a.id).eq("addressee_id", b.id));
  }

// ------------------------------------------------------------------ squads (private Friend Groups)
const group = (owner, name, members) =>
  ok("group", U[owner].sb.rpc("save_friend_group", { p_group_id: null, p_name: name, p_member_ids: members.map((k) => U[k].id) }));
const SQUAD = await group("emma", "The Squad", ["liam", "olivia", "noah", "sophie"]);
await group("emma", "Hiking crew", ["noah", "sophie", "jake"]);
await group("emma", "Board game night", ["liam", "jake", "olivia"]);
await group("liam", "The Squad", ["emma", "olivia", "noah", "sophie"]);
await group("liam", "Work friends", ["jake", "noah"]);
await group("olivia", "Girls", ["emma", "sophie"]);
await group("noah", "Football", ["liam", "jake"]);

// ------------------------------------------------------------------ free time: lots of it, overlapping
const slot = (who, date, start, end, note = null) =>
  ok(`slot ${who} ${date}`, U[who].sb.rpc("save_free_slot", {
    p_slot_id: null, p_date: date, p_start: start, p_end: end, p_note: note, p_visibility: "all_friends",
  }));
// Evenings and weekends over the next five weeks; each person has their own rhythm
const PATTERN = {
  emma: { 0: ["18:00", "22:00"], 2: ["19:00", "23:00"], 4: ["18:30", "23:30"], 5: ["10:00", "16:00"], 6: ["11:00", "20:00"] },
  liam: { 1: ["19:00", "23:00"], 2: ["18:00", "22:00"], 4: ["19:00", "23:59"], 5: ["12:00", "18:00"], 6: ["10:00", "18:00"] },
  olivia: { 0: ["19:00", "22:30"], 3: ["18:00", "22:00"], 4: ["20:00", "23:59"], 6: ["12:00", "21:00"] },
  noah: { 2: ["18:30", "22:30"], 3: ["19:00", "23:00"], 4: ["18:00", "23:00"], 5: ["09:00", "14:00"], 6: ["09:00", "13:00"] },
  sophie: { 0: ["17:00", "21:00"], 2: ["20:00", "23:30"], 4: ["19:00", "23:59"], 6: ["14:00", "22:00"] },
  jake: { 1: ["18:00", "21:00"], 3: ["20:00", "23:30"], 5: ["11:00", "17:00"], 6: ["16:00", "23:00"] },
};
const NOTES = { emma: "Up for anything 🎉", liam: "Dinner?", olivia: "Coffee or drinks", noah: "Football or a hike", sophie: null, jake: "Board games?" };
for (const [who, days] of Object.entries(PATTERN)) {
  for (let i = 0; i < 36; i++) {
    const d = addDays(TODAY, i);
    const t = days[weekday(d)];
    // Skip a few days so the calendar isn't a perfect grid
    if (!t || (i + who.length) % 5 === 0) continue;
    await slot(who, d, t[0], t[1], i % 3 === 0 ? NOTES[who] : null);
  }
}

// ------------------------------------------------------------------ upcoming plans (dated)
async function plan(host, { title, date = null, time = null, location = null, invite = [], confirm = [], decline = [] }) {
  const id = await ok(`plan ${title}`, U[host].sb.rpc("create_plan", {
    p_title: title, p_date: date, p_start: time, p_location: location, p_visibility: "all_friends",
    p_invite_friend_ids: invite.map((k) => U[k].id),
  }));
  for (const k of confirm)
    await ok("accept invite", U[k].sb.from("plan_participants").update({ status: "confirmed" }).eq("plan_id", id).eq("user_id", U[k].id));
  for (const k of decline)
    await ok("decline invite", U[k].sb.from("plan_participants").update({ status: "declined" }).eq("plan_id", id).eq("user_id", U[k].id));
  return id;
}
const UPCOMING = [
  await plan("olivia", {
    title: "Friday drinks", date: nextWeekday(TODAY, 5), time: "21:00", location: "Port Said, Tel Aviv",
    invite: ["emma", "liam", "sophie", "noah"], confirm: ["emma", "liam", "sophie"],
  }),
  await plan("noah", {
    title: "Sunset run on the beach", date: nextWeekday(TODAY, 2), time: "17:30", location: "Gordon Beach",
    invite: ["emma", "liam", "jake"], confirm: ["emma", "liam"],
  }),
  await plan("jake", {
    title: "Board games marathon", date: nextWeekday(TODAY, 6, 1), time: "16:00", location: "Jake's place",
    invite: ["emma", "liam", "olivia"], confirm: ["emma", "liam", "olivia"],
  }),
  await plan("emma", {
    title: "Brunch at Benedict", date: nextWeekday(TODAY, 6, 2), time: "11:00", location: "Benedict, Rothschild",
    invite: ["liam", "sophie", "olivia"], confirm: ["liam", "sophie"],
  }),
];

// ------------------------------------------------------------------ a plan with no date yet (Find a time)
const NO_DATE = await plan("sophie", {
  title: "Weekend in the Galilee", location: "Rosh Pina",
  invite: ["emma", "liam", "olivia", "noah"], confirm: ["emma", "liam", "olivia", "noah"],
});
const paint = (who, date, start, end) =>
  ok("paint", U[who].sb.rpc("paint_availability", { p_plan_id: NO_DATE, p_date: date, p_start: start, p_end: end, p_free: true }));
const fri1 = nextWeekday(TODAY, 5, 1), sat1 = addDays(fri1, 1), fri2 = addDays(fri1, 7), sat2 = addDays(fri2, 1);
await paint("sophie", fri1, "10:00", "23:00");
await paint("sophie", sat1, "08:00", "20:00");
await paint("sophie", fri2, "10:00", "23:00");
await paint("olivia", fri1, "12:00", "23:00");
await paint("olivia", sat1, "09:00", "18:00");
await paint("noah", sat1, "08:00", "16:00");
await paint("noah", fri2, "09:00", "20:00");
await paint("noah", sat2, "08:00", "20:00");

// ------------------------------------------------------------------ past events with photos (Memories)
// Plans can't be made in the past through the app, so these go straight into the local database,
// with triggers off (session_replication_role = replica), then the photos are put in local storage.
const PAST = [
  { photo: "beach-gordon", title: "Beach day", host: "sophie", date: monthsAgo(2, 4), time: "11:00", location: "Gordon Beach, Tel Aviv",
    people: ["emma", "liam", "olivia", "noah"], caption: "Best beach day of the year ☀️", notes: [["olivia", "We need to do this again before winter!"], ["liam", "Who has my sunglasses? 😎"], ["sophie", "Best idea ever, thanks for organizing ❤️"]] },
  { photo: "hike-carmel", title: "Carmel hike", host: "noah", date: monthsAgo(2, 17), time: "08:00", location: "Nahal Me'arot, Carmel",
    people: ["emma", "liam", "sophie", "jake"], caption: "Made it to the top 🥾", notes: [["emma", "My legs still hurt. Totally worth it."], ["jake", "That view at the top though"], ["noah", "Next one: Nahal Kziv?"]] },
  { photo: "picnic", title: "Picnic in the park", host: "olivia", date: monthsAgo(1, 7), time: "16:00", location: "Yarkon Park",
    people: ["emma", "liam", "sophie"], caption: "Olivia's lemonade was a hit 🍋", notes: [["liam", "Who brought the speaker? Legend."], ["olivia", "Recipe for the lemonade on request 🍋"]] },
  { photo: "birthday", title: "Liam's birthday 🎂", host: "emma", date: monthsAgo(1, 14), time: "20:00", location: "Emma's place",
    people: ["liam", "olivia", "noah", "sophie", "jake"], caption: "Happy birthday Liam! 🎉", notes: [["liam", "Thank you all, best birthday ever ❤️"], ["emma", "The cake survived the candles, barely 🔥"], ["olivia", "Happy birthday again! 🎈"], ["jake", "Same time next year?"]] },
  { photo: "bar-drinks", title: "Thursday drinks", host: "liam", date: monthsAgo(1, 21), time: "21:30", location: "Imperial Craft Cocktail Bar",
    people: ["emma", "olivia", "noah"], caption: "Cheers to the weekend 🍸", notes: [["noah", "That mezcal cocktail though…"], ["emma", "Liam, you owe me a rematch at darts"]] },
  { photo: "cafe-xoho", title: "Coffee catch-up", host: "emma", date: monthsAgo(0, 2), time: "10:00", location: "Café Xoho",
    people: ["liam", "olivia"], caption: "Morning coffee at Xoho ☕", notes: [["olivia", "Their pastries are unreal."], ["liam", "Same table next week?"]] },
  { photo: "market", title: "Carmel Market food tour", host: "olivia", date: monthsAgo(0, 5), time: "12:00", location: "Carmel Market",
    people: ["emma", "liam", "sophie", "noah"], caption: "Market haul 🍓", notes: [["noah", "Next time we start with the burekas."], ["sophie", "Still full 😅"], ["emma", "Those strawberries were perfect"]] },
  { photo: "board-games", title: "Board game night", host: "jake", date: monthsAgo(0, 9), time: "19:30", location: "Jake's place",
    people: ["emma", "liam", "olivia"], caption: "Catan champion: Olivia (again)", notes: [["jake", "Rematch next week. I demand it."], ["olivia", "Bring snacks and lose again 😇"]] },
].filter((p) => p.date < TODAY);

await db.query("begin");
await db.query("set local session_replication_role = replica");
for (const p of PAST) {
  const created = `${addDays(p.date, -6)} 12:00+02`;
  const { rows } = await db.query(
    `insert into public.plans (host_id, title, plan_date, start_time, location, created_at)
     values ($1, $2, $3, $4, $5, $6) returning plan_id`,
    [U[p.host].id, p.title, p.date, p.time, p.location, created],
  );
  const planId = rows[0].plan_id;
  for (const k of [p.host, ...p.people])
    await db.query(
      "insert into public.plan_participants (plan_id, user_id, status, created_at, responded_at) values ($1, $2, 'confirmed', $3, $3)",
      [planId, U[k].id, created],
    );
  const uploader = p.people[0] === "emma" ? "emma" : p.people.includes("liam") ? "liam" : p.host;
  const name = `${planId}/${U[uploader].id}/${p.photo}.jpg`;
  fs.mkdirSync(path.join(STORAGE_DIR, "plan-photos", path.dirname(name)), { recursive: true });
  fs.copyFileSync(path.join(HERE, "assets", "memories", `${p.photo}.jpg`), path.join(STORAGE_DIR, "plan-photos", name));
  await db.query("insert into storage.objects (bucket_id, name, mimetype) values ('plan-photos', $1, 'image/jpeg')", [name]);
  const after = `${p.date} ${p.time}+02`;
  await db.query(
    "insert into public.plan_photos (plan_id, uploaded_by, file_url, caption, uploaded_at) values ($1, $2, $3, $4, $5::timestamptz + interval '2 hours')",
    [planId, U[uploader].id, name, p.caption, after],
  );
  for (const [i, [by, body]] of p.notes.entries())
    await db.query(
      "insert into public.plan_notes (plan_id, author_id, body, created_at) values ($1, $2, $3, $4::timestamptz + make_interval(hours => 3 + $5 * 5))",
      [planId, U[by].id, body, after, i],
    );
}
await db.query("commit");

// Old notifications are read, so the new invite stands out on the bell
// and spread over the last days instead of all "now"
await db.query(`update public.notifications n set read_at = now(),
  created_at = now() - (((select max(notification_id) from public.notifications) - n.notification_id + 1) * interval '47 minutes')`);

fs.writeFileSync(
  path.join(HERE, ".seed.json"),
  JSON.stringify({
    today: TODAY,
    password: PASSWORD,
    squadGroupId: SQUAD,
    upcoming: UPCOMING,
    noDatePlan: NO_DATE,
    users: Object.fromEntries(Object.values(U).map((u) => [u.key, { id: u.id, email: u.email, first: u.first, last: u.last }])),
  }, null, 2),
);
await db.end();
console.log(`Seeded ${PEOPLE.length} users, ${UPCOMING.length} upcoming plans, 1 waiting for a time, ${PAST.length} memories (today ${TODAY})`);
