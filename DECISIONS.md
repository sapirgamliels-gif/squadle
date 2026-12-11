# Squadle – Decisions

These decisions override SPEC.md wherever the two differ.

## Which documents to use
- The spec is SPEC.md (English, "Product Requirements & Feature Specification").
- Ignore the old Hebrew spec ("מסמך אפיון – אפליקציה לתיאום מפגשים בין חברים", with ERD/DSD tabs). It is outdated.
  There are no group pages and no group coordination rounds ("תיאום") in this app.

## Homepage
- The homepage (/homepage) is the calendar. Month view, navigate between months, day cells show plans, my free time and friends' visible free time.
- Homepage order: "Make a plan", the overlap filter, the calendar, Upcoming plans (plans with a date from today on, any month, soonest first: name, date and time, place; up to 10), No date yet (active plans with no date), then Memories.
- The Squadle logo in the header links to the homepage. The header shows the logo only (no tagline).
- Header menu: one button on the right of the header (a rounded white frame with 2×3 dots in the friend colors, the green one a little bigger: "the day everyone's free"). Unread notifications show as a small white badge with the count on its corner. It opens a small card: Profile (my avatar and name), Notifications (with the unread count; opens the notifications panel) and ERD (/erd, on screens 1024px and wider only). It closes on a tap outside it or Escape.
- Splash: when the app opens, a navy screen for about 1.5 seconds: four dots in the friend colors fly in from the corners and shrink into the middle, the logo pops out of that point and "Shared schedule with the squad." fades in under it, then it fades into the app. Once per browser session (not on every page), skippable by a tap, and a plain fade with reduced motion.
- Calm screens: few explanatory sentences. The calendar's color legend is behind a small ⓘ button; the drag/swipe hint in a plan's day view shows only the first time someone opens a day.

## General
- App name: Squadle.
- All UI text is in English, left-to-right.
- Mobile-first web app.
- The main create button says "Make a plan" / "New plan" (not "Activity").

## Authentication
(Replaces the earlier "phone number + password only" decision.)
- Register with: first name, last name, email, phone number, password. Email and phone are both unique.
- Log in with phone number OR email, plus password.
- Password recovery by email (standard Supabase email auth). No internal-email workaround.
  - The emails go out through a real email provider connected to Supabase as custom SMTP (Resend recommended; setup in docs/EMAIL_SETUP.md). Supabase's built-in sender only reaches the project team.
  - The reset link works on any phone or browser, not only the one that asked for it.
- No SMS verification in the MVP.

## Users
- A user's name is two fields: first name and last name.
- Where space is short (overlap chips, the heatmap filter, Find a time columns, "Dana K.'s idea", "Dana K. invited you"), a person shows as first name + last initial: "Dana K.". Elsewhere, the full name.

## Friends & Groups
- Friend requests must be accepted before two users become friends.
- Friend Groups are private lists owned by one user (e.g. "Close Friends", "Work Crew"). Group members don't see the group and don't know they are in it.
- In the app, Friend Groups are called "squads" ("Your squads", "New squad"). This is wording only: the database keeps its names (friend_groups). Messages from the database rules that say "group" are shown with "squad".
- A group is NOT a shared space: it has no chat, no album and no activities of its own.
- Only confirmed friends can be added to a group.
- Friends are searched by phone number.
- Add a friend while inviting: when inviting people to a plan (at creation or later), the host can search by phone and invite someone who isn't a friend yet. A friend request goes out with the plan invite waiting on it. Once they accept the friendship, the invite is sent (if the plan is still active). Until then they don't see the plan. If they decline, the waiting invite is dropped. The host sees them under "Waiting on your friend request".
- Invite someone who isn't on Squadle yet: if the phone number isn't registered, an "Invite to Squadle" button opens the phone's share sheet (WhatsApp, SMS, etc.) with a personal join link. Squadle never sends SMS itself. Whoever registers through the link automatically gets a friend request from the inviter, and if the invite came from a plan, the plan invite too (waiting on the friendship, as above). Invitations are stored in their own table.
  - In the plan, the host sees each number invited by link as pending ("Invited via link, waiting to join") until they sign up with it (or the link expires). Only the host sees it, since it shows a phone number.
  - The automatic friend request goes out only if they register with the phone number that was invited (so a forwarded link doesn't make a stranger your friend). Otherwise it's an ordinary sign-up.
  - One personal link per person invited; it works for 30 days and is used once.
- When a friendship ends, the two people are removed from each other's private groups and visibility lists, and pending invites/requests between them are cancelled. Plans they already joined stay as they are.

## Activities (plans)
- You create a plan, not a group. A plan can start with only a title.
  Date, time, location and invited people are all optional at creation and can be added later.
- Details the creator didn't set are worked out inside the plan: "Find a time" for the date and time, and location suggestions for the place (below).
- The people invited to an activity are the "group" of that activity only. Don't mix them with Friend Groups.
- Inviting a Friend Group = invite the people who are in the group at that moment (a one-time shortcut). Later changes to the group don't affect the activity.
- Visibility by Friend Group is live: adding or removing someone from the group immediately changes what they can see.
- The host (creator) approves or declines every join request.
- Any participant can leave an activity.
- The host can cancel an activity. All participants are notified.
- The album of an activity is visible only to its confirmed participants.
- A plan opens as an overlay on top of the calendar: a bottom sheet on mobile, a centered modal with a dimmed page behind it on desktop. It has its own URL (e.g. /homepage?plan=ID) so it can be shared by link.
- A cancelled plan is shown as cancelled (greyed out, "This plan was cancelled") to everyone who was in it when it was cancelled: the host, confirmed participants, and people who were invited or had asked to join (they get the cancellation notification, and it opens this screen). It doesn't appear in history or albums.
- ~~When requesting to join, a friend can suggest a date, time or location.~~ Replaced by "Find a time" and location suggestions below (the JOIN_SUGGESTIONS table is removed). A join request can carry an optional short message to the host (up to 200 characters).
- Only the host can invite people.
- Anyone who can see a plan can see its confirmed participants. Everyone in a plan (host, invitees, participants) sees all its invitees and participants, including pending invites. (Replaces "pending invites are visible only to the host".) Join requests are visible only to the host.
- When the host changes the date, time or location, participants are notified.
- Someone who left a plan or was declined can request to join again, with only one pending request at a time.
- A plan's album (photos and notes) opens when the plan starts: its date and start time (Israel time). A plan with a date but no time opens at the start of that day. A plan without a date has no album yet. A plan shows in Memories from the same moment.
- Memories is a month calendar (same look as the home calendar, ‹ › between months), opening on the most recent month with memories. A day with a memory shows a photo from it as the day's background, the day number on top; several plans that day show the first one's photo (earliest start) and a "+N" badge, and tapping the day lists them to pick one. A memory without photos shows 📸 on a lavender day. Tapping a day with one memory opens its album. Other days look like empty calendar days. The home screen's "📸 Memories" card leads there.

## Finding a time for a plan (when it has no date yet)
- Happens after the plan is created. A plan without a date shows a "Find a time" section.
- Everyone in the plan (the host, invitees and confirmed participants) can mark the dates and time windows they're free for this plan, and change their marks until the host decides. "All day" is a quick choice besides a time window.
- Dates must be today or later. This is enforced when a mark is added (insert logic / RLS), not by a CHECK constraint on the current date.
- It looks and feels like the homepage calendar, with two views:
  - **Month view** (days only): each day is shaded by the most people in the plan free at the same time that day (the number is shown), with a dot on days I marked. "All day" switches to a mode where tapping days marks or clears them as free all day (00:00–24:00). Swipe or the arrows move between months (this month and the next 3).
  - **Day view** (tap a day): an hour timeline from 07:00 to midnight. A "Together" column shows how many are free each hour (the best hours ringed), then my column and one column per person with their free time. I mark my time by dragging on my column (dragging from a marked hour clears it). There's also "I'm free all day" and "+ From my calendar" (my calendar's free time shows as a dashed outline). Swipe or the arrows move between days.
- Tapping an hour on Together (or another person's column) opens a small sheet: who's free the whole time, who's free for part of it, and how many aren't. The overlap is computed, not stored, and updates live. Touching or overlapping marks are merged, and clearing the middle of a mark splits it.
- In the day view the host picks by tapping or dragging on Together; the sheet then asks for the exact start time within those hours: the plan gets that date and time, marking closes, and everyone in the plan is notified.
- Only the host is notified when someone marks their availability (once per person). The others see the marks live inside the plan.
- The host can still set the date directly at any time, without waiting for marks. Marking is open only while the plan has no date.

## Location suggestions (when a plan has no location yet)
- Anyone in the plan (host, invitees, participants) can suggest a location. Suggestions appear as a list inside the plan, with who suggested each one.
- The host has two separate paths:
  - **Decide:** the host sets the location directly: types it, or taps one of the suggestion cards and confirms ("Go with Rooftop bar?"). No poll. Everyone in the plan is notified, and the notification names the place ("Dana picked Rooftop bar for Friday drinks").
  - **Send a poll** (at least 2 suggestions): from that moment the group decides. The host votes like everyone else and can't pick or type the place. Suggestions can't be added or removed while the poll is out.
- The poll ends when everyone in the plan (host, confirmed and invited) has voted, or when the host taps "End poll". It is also checked when someone leaves or declines.
- The option with the most votes becomes the plan's location automatically, and everyone in the plan (the host too) is notified that the poll is over.
- If there's a tie (including no votes at all), the poll closes and the host is notified. The host picks between the tied options only, and everyone is notified.
- Each person has one vote and can change it until the poll ends. Everyone sees the counts live.
- The places are game cards for everyone, the host included, before and during a poll. Before a poll, "Send a poll" sits below the cards. During a poll, the host sees exactly what everyone sees and votes the same way, plus an "End poll" button (with a confirm).
- With 2 options, two cards sit side by side with "VS" between them. With 3 or more, the cards are a stacked deck: the cards behind peek out at the edges, swiping flips through them, and a "1 of 3" counter and dots show where you are. Swiping only moves between cards and never votes. Tapping the top card votes: it bounces and its vote bar fills live. My vote is clearly marked ("Your vote ✓"), and tapping another card moves it.
- Everyone in the plan is notified when a poll opens. Only the host is notified of new suggestions.

## Free time
- A user's free time slots can't overlap each other.

## Overlap (heatmap)
- Homepage calendar heatmap: by default it includes all friends whose free time I'm allowed to see. A filter above the calendar narrows it to a Friend Group or to specific friends.
- The filter choice is remembered after a reload (on that browser, for that user). A group that was deleted or a friend who was removed drops out of it.
- In plan creation: after the host picks invitees, show when all of them are free.

## Notifications
- All requests and updates (friend requests, activity invitations, join requests, cancellations) appear in a notifications panel that opens as an overlay (from the header menu) on top of the current page.
- It is not a separate page.
- MVP: in-app notifications only. No push, no email.
- Real-time: new notifications appear immediately, without refreshing (Supabase Realtime). The header menu's badge updates live, and a small toast briefly shows the new notification (e.g. "Dana marked her availability for Friday drinks").
- Inside an open plan, new availability marks and location suggestions also appear live.
- What the squad decided together also pops up in the middle of the screen for everyone told about it: "It's decided! 🎉" with what was decided, and a button to close it. Two kinds: the place (the poll picked it, or the host picked on a tie: "We're going to …") and the date and time (the host picked them in a plan where people used Find a time). A date set without Find a time, or a place set without a poll, gets only the notification. It shows while the notification is unread and until it's closed on that device; the notification stays in the panel.

## Database design rules
Design the database as a relational model normalized to 3NF:
- No arrays or lists inside a column. Every many-to-many relationship gets its own junction table.
- A date is one DATE / TIMESTAMP column, never separate day/month/year fields.
- Every table has a primary key. Junction tables use a composite key, unless the row has its own lifecycle (a status that changes) — then use a surrogate id.
- The foreign key goes on the "many" side. A 1:1 relationship = FK with UNIQUE.
- Don't store derived values (counts, "is past", overlaps) — compute them in queries.
- Closed value lists (statuses) are enforced with CHECK constraints.
- Permissions are enforced in the database with Row Level Security, not only in the UI.

## How to work with us
- Build step by step. Before each step, propose a short plan and wait for our approval.
- If something in the spec is unclear, ask us instead of deciding.

## Answered questions
- SPEC.md section 3.4 (Shared Albums & Activity History) is the last section of the spec.
- The database is rebuilt from scratch for the new design (the cloud database holds test data only).
- The DSD in docs/DSD.md is approved.

## Speed
- The app's server (Vercel functions) runs in the same region as the database (Supabase, Singapore: Vercel region `sin1`), so each database query is a short local hop instead of a trip across the world.
- Every button that waits for the server shows it's working (a spinner, and it can't be pressed twice). Where it's safe, the result shows right away and the server confirms it (votes, marking free time, I'm in / Can't make it, leaving, asking to join, the host answering a request, suggesting or removing a place); if the server refuses, it goes back and the error shows.
- One tap, one trip to the server. After an action the server re-renders only the page being looked at, not every page the browser already has. A change that shows only inside the open plan (marking free time, suggesting or removing a place, sending a poll, inviting, the host answering a request) sends back just that plan, not the whole calendar.
- Live updates skip my own changes (they're already on screen). Someone else's change to the open plan fetches just that plan; the whole page re-renders only when the plan moved on the calendar (new date, time, place or status), or when someone else changed my own place in it (the host let me in).

## Product tour
- First-time users get a guided tour (coach marks): the screen dims in navy and one element at a time shows through a rounded cut-out, with a card next to it (title, text, progress dots, Back / Next / Skip tour). It's built into the app (no tour library), mobile-first.
- The main tour starts by itself on the calendar the first time, goes through the calendar, the plan "Friday drinks" (Find a time, Where should we go?, Invite friends, Copy link), Memories, the header menu (opened, showing the demo notification), then continues on the profile (add friends by phone, "New squad") and ends with "You're all set!".
- Demo squad: while the main tour runs, the app shows a made-up squad instead of the person's data: 4 friends (Maya, Noam, Tal, Yoni), free time with green overlap days, the squad "Close Friends", the plans "Friday drinks" (no date yet, 2 of 4 marked, 2 places suggested) and "Beach day", and a notification. A "Demo squad" badge shows at the top.
  - Display only: the demo data is built in the browser (src/lib/demo-data.ts). It's never sent to the server, never saved, and nobody else sees it. Nothing can be created, changed or deleted while it shows: taps on the page are blocked, and every action ignores the demo.
  - When the tour ends or is skipped, at any step, the real data comes back at once, without a reload.
- Someone who signed up through a plan link doesn't get the main tour. The calendar shows the plan they were invited to (their inviter's friend request comes first: accepting it opens the plan), and a short tour of that real plan runs on real data: Find a time, Where should we go?, Copy link (steps whose part isn't shown, e.g. the plan already has a date, are skipped). Then a small "Take the tour" card on the calendar offers the main tour: right after the plan tour, and if they tap "Not now" or ignore it, once more on their next visit (opening the app 30+ minutes after it last showed). After that it never comes back; Replay tour on the profile stays. Taking the tour from it, or finishing/skipping the main tour, also ends it. Saved on their row (tour_offer_count, tour_offer_seen_at), so it's the same on every device.
- Progress is saved on the person's own row (main_tour_completed_at, plan_tour_completed_at), so it doesn't come back on another device. Skip counts as completed. Only the person can set or read them.
- "Replay tour" on the profile (above Log out) runs the main tour again, on the demo squad.

## ERD page (/erd)
- An entity relationship diagram of the database, in Chen notation as taught in our database course. The conceptual model, the course rules it follows, and where each part comes from in the database are in docs/ERD.md.
- Public: /erd needs no login (it shows only the database's design, no one's data), so the link can go to the lecturer.
- Desktop only: under 1024px it shows "Open Squadle on a computer to explore the ERD". The diagram is a separate chunk that only /erd downloads, and only on a wide screen.
- At most two entities in focus: the current one on the left, one related entity on the right, their relationship's diamond between them and each (min,max) right next to its own entity. Starts on USER. ‹ › (or the arrow keys) go through the current entity's relationships. Its other related entities peek out behind the right one.
- Click the right entity to move to it (a breadcrumb at the top, Esc goes back). Click the left one to unfold its attributes around it. A mini map of all 20 entities (click a dot to jump), and the whole network faint far behind.
- On a detail entity, "▶ Play" shows the M:N it replaces, then the split into two one-to-many relationships and the combined key.
- Light and colorful in the brand palette, slightly 3D (thick shapes, the scene leans with the mouse). No WebGL.
- The page draws src/app/erd/erd-model.ts, made from docs/ERD.md. `npm run erd:check` compares it with docs/schema.json and docs/ERD.md (every table, column and foreign key mapped, nothing invented, the same (min,max)).
- The link in the app's header comes with the new header menu (a separate change).

## Later (not now)
- At the end of the project: a cool animated page that shows the full ERD/DSD of the app.
  To prepare for it, docs/DSD.md is kept up to date with every database change, and so is a machine-readable version of the schema, docs/schema.json (tables, columns, primary and foreign keys, relationships with cardinality). docs/schema.json is generated from the migrations by supabase/schema-json.sh, so the page can be generated from it.
