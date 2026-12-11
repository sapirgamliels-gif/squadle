# Demo video (local only)

Records Squadle on two phones side by side. **Everything runs locally**: a fresh PostgreSQL
database on your machine and a small Supabase stand-in. Nothing connects to the real Supabase project.

## The videos

`demo/run.sh` writes them to `demo/videos/` (not in git):

| File | What it is |
|---|---|
| `videos/squadle-demo-side-by-side.mp4` | Both phones next to each other on a light sky-blue background, 1920×1080, 30 fps, in sync |
| `videos/user-a.mp4`, `videos/user-b.mp4` | Each phone on its own, 780×1688 (2×), 30 fps, H.264 |
| `videos/user-a.webm`, `videos/user-b.webm` | Playwright's own recordings (`recordVideo`, 390×844), as recorded |

The scene: Emma (User A) makes "Sushi night", invites The Squad and sends a place poll. Liam (User B)
gets the invite in the notifications, opens it, says "I'm in" and votes. Olivia, Noah, Sophie and Jake
react from a script (accept, suggest a place, vote, mark free time), so both screens update live.
The last vote closes the poll and "It's decided!" pops up on both phones. Both see the plan in
Upcoming plans, then Emma opens Memories and a past event (Liam's birthday).

## Re-running it

The pop-up step needs the "It's decided!" fixes (the place poll and the plan sheet covering the pop-up),
which are in their own PR. Until that's merged, the recording waits for the pop-up and stops there.

Needs Node 20+, PostgreSQL running locally (`createdb` and `psql` work for your user), ffmpeg, and
Playwright with Chromium (`npm i -g playwright`, then `npx playwright install chromium`).

```bash
demo/run.sh
```

It builds the database (`squadle_demo`), starts the mock on port 54321, seeds the data, builds the
app against the mock into `.next-demo/` (`SKIP_BUILD=1` reuses it), serves it on port 3000, records
and writes `demo/videos/`. Takes about 3–4 minutes. Ports 54321 and 3000 must be free.

## The pieces

- `mock-supabase/server.mjs`: Auth (password sessions), REST (a PostgREST subset with embeds), RPC,
  Storage (files in `demo/.storage/`) and Realtime (`postgres_changes`), on top of the local database.
  RLS applies as on Supabase: each request runs as `authenticated` with the caller's user id.
- `mock-supabase/setup-db.sh`: a fresh local database with the test stub, every migration and the mock's extras.
- `seed.mjs`: 6 friends, squads, five weeks of overlapping free time, 4 upcoming plans, a plan with
  no date yet ("Weekend in the Galilee", with marks for Find a time), and 8 past events in three
  months with the photos in `assets/memories/`, captions and notes.
- `record.mjs`: the two-phone scene. `SHOTS=<dir>` also saves a screenshot at each step.
- `compose.mjs`: the MP4s (ffmpeg).
