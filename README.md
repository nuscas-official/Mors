# Mors

Companion web app for NUSCAS Halloween 2026. OGL EXCO runs it on a phone while shepherding a group through
check-in, four room/night cycles, and the finale handoff. Every player votes on their own phone. See the spec:
[Mors — Web App Spec (Halloween 2026).md](<Mors — Web App Spec (Halloween 2026).md>).

**Stack:** Vite + React + TypeScript, backed by Supabase (Postgres, Storage, Realtime).

## Setup

1. **Create a Supabase project** (free tier is fine) at supabase.com.
2. **Apply the database migrations** in order. Either:
   - paste each file in [`supabase/migrations/`](supabase/migrations/) into the Supabase dashboard's SQL editor
     and run it, oldest first, or
   - with the CLI: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
3. **Set the EXCO passcode** (default is `1031`) in the SQL editor:
   `update public.secrets set exco_pin = 'your-passcode';`
4. **Point the app at the project:** copy `.env.example` to `.env.local` and fill in the Project URL and the
   anon/publishable key from *Project Settings → API*.
5. `npm install`, then `npm run dev`. Vite prints a *Network* URL: open that on a phone on the same wifi.

## How a group plays

1. **The OGL creates the group** on the phone they'll carry. That phone becomes the group's OGL console, and the
   group gets a 5-letter join code.
2. **Players join on their own phones**: *Join a group*, then the code and their name (or the `#/join/CODE` link).
   The OGL watches the roster fill in live. They can add anyone without a phone and remove mistakes, then start
   the game. Werewolves are assigned at that point, and nobody new can join after it.
3. **Votes happen on each player's phone.** The OGL screen shows who has sealed a ballot. A player without a phone,
   or with a dead one, votes on the OGL's phone with *Vote here*. A player who switches phones gets
   *Unlink phone* in Overrides and then rejoins with the same code and name.
4. **Every player can view all the passports** from a *Passports* button on their phone once the game starts. They
   are the main clue, so players compare them side by side, including their own. The database only returns
   the tell (which photos are faded) to the OGL or to a phone that joined that group, never to outsiders.
   This needs the `20260929130000_player_passports.sql` migration.
5. **Phones never jump ahead of the OGL.** A player's own screen follows the stage, but deaths from the night or
   the verdict stay hidden until the OGL has moved past the reveal.

The **admin dashboard** (`#/admin`, EXCO passcode, default `1031`) lists every group with its code, stage and
points. While unlocked it can open any group's OGL screens, which is also how an OGL recovers after switching
phones. The home page no longer lists groups. It shows only the groups this device created.

## How it fits together

- **All game logic runs in Postgres functions** (`resolve_night`, `cast_vote`, `close_vote`, …). The browser holds
  only the anon key. Every table is read-only to it, and every write goes through those functions, which enforce
  the stage order: room → night → vote → verdict → next room, and finale after round 4.
- **Device secrets.** Creating a group returns an OGL key, which that phone keeps in `localStorage`. Every OGL
  function checks it, and the EXCO passcode is accepted in its place. Joining returns a player token that
  `cast_vote` checks. Neither kind of secret is readable by clients (`group_keys`, `player_tokens`).
- **Werewolf roles, ballots, and the EXCO passcode sit in tables clients can't read.** No device ever receives
  the list of werewolves. The one exception is `passport_marks`, which has to say whose passport shows the tell
  (see below).
- **Headshots are cropped from the group photo** in CSS around each face marker. There are no extra uploads, and
  fixing a marker updates every passport at once.
- **Realtime:** dashboards refresh when group data changes, so the EXCO view tracks every group live.

## Decisions made for the prototype (revisit with the team)

| Topic | Current behaviour |
|---|---|
| Werewolf count | 1 for groups under 6 players, otherwise 1 or 2 at random. |
| Passport tell | The werewolf's passport photo is desaturated (`.face--faded`). Every group uses the same rule. |
| Vote ties | No one is accused. The group carries on as if the guess were wrong. |
| Self-votes | Not allowed. |
| Curse-mark scoring | Default is −5 points per mark on each room's raw score, using the marks carried *into* that room. EXCO can switch to a percentage. |
| Chorus | When no living non-werewolf remains after a night, everyone becomes a spirit and later votes are skipped. |
| Access control | OGL screens need the group's OGL key (the creating phone) or the EXCO passcode. Votes need the player's phone token or the OGL key. Group and roster tables are still readable with the anon key, so anyone with devtools could list join codes. Fine for a closed event; add Supabase Auth before a wider rollout. |
| Joining | New names only join in the lobby. After start, a phone can only claim a roster name that has no phone linked. Names match case-insensitively. |
| Lost OGL phone | Open the group from the admin dashboard. There's no way to move the OGL key to a new phone yet. |
| Realtime load | Every player's phone holds a realtime connection. Supabase's free tier allows 200 concurrent connections and Pro allows 500, so check the headcount before the event. |
| Photos | Stored in a public bucket under unguessable paths that can't be listed. Deleting a group doesn't delete its photo yet. |
| Offline | Not supported yet. Every action needs a connection. |

## Scripts

- `npm run dev`: dev server, reachable over the LAN
- `npm run build`: typecheck and production build (deploy `dist/` to Vercel/Netlify/Cloudflare Pages; it's a
  static SPA using hash routing, so no rewrite rules are needed)
