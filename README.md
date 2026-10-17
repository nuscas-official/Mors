# Mors

Companion web app for NUSCAS Halloween 2026. Group Leader EXCO runs it on a phone while shepherding a group through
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

1. **The Group Leader creates the group** on the phone they'll carry. That phone becomes the group's Group Leader console, and the
   group gets a 5-letter join code.
2. **Players join on their own phones**: *Join a group*, then the code and their name (or the `#/join/CODE` link).
   The Group Leader watches the roster fill in live. They can add anyone without a phone and remove mistakes, then start
   the game. The Dead are assigned at that point, and nobody new can join after it.
3. **Votes happen on each player's phone.** The Group Leader screen shows who has sealed a ballot. A player without a phone,
   or with a dead one, votes on the Group Leader's phone with *Vote here*. A player who switches phones gets
   *Unlink phone* in Overrides and then rejoins with the same code and name.
4. **Each phone shows only its own player's passport**, always on screen once the game starts. Passports are the
   main clue, so to compare them players have to look at each other's phones. The database returns the tell
   (whether a photo is faded) for every player only to the Group Leader. A player's phone gets only its own row,
   so no phone can read anyone else's tell from the network. This needs the
   `20260929150000_own_passport_only.sql` migration.
5. **Phones never jump ahead of the Group Leader.** A player's own screen follows the stage, but deaths from the night or
   the verdict stay hidden until the Group Leader has moved past the reveal. The same rule decides which faces are
   crossed out on the group photo, which stays on screen on every player's phone and on the Group Leader's
   dashboard, vote, verdict and finale screens.

The **admin dashboard** (`#/admin`, EXCO passcode, default `1031`) lists every group with its code, stage and
points. While unlocked it can open any group's Group Leader screens, which is also how a Group Leader recovers after switching
phones. The home page no longer lists groups. It shows only the groups this device created.

## How it fits together

- **All game logic runs in Postgres functions** (`resolve_night`, `cast_vote`, `close_vote`, …). The browser holds
  only the anon key. Every table is read-only to it, and every write goes through those functions, which enforce
  the stage order: room → night → vote → verdict → next room, and finale after round 4.
- **Device secrets.** Creating a group returns a Group Leader key, which that phone keeps in `localStorage`. Every Group Leader
  function checks it, and the EXCO passcode is accepted in its place. Joining returns a player token that
  `cast_vote` checks. Neither kind of secret is readable by clients (`group_keys`, `player_tokens`).
- **Roles (who is one of the Dead), ballots, and the EXCO passcode sit in tables clients can't read.** No device ever receives
  the list of the Dead. The one exception is `passport_marks`, which has to say whose passport shows the tell
  (see below).
- **Headshots are cropped from the group photo** in CSS around each face marker. There are no extra uploads, and
  fixing a marker updates every passport at once.
- **Realtime:** dashboards refresh when group data changes, so the EXCO view tracks every group live.

## Decisions made for the prototype (revisit with the team)

| Topic | Current behaviour |
|---|---|
| Count of the Dead | 1 for groups under 6 players, otherwise 1 or 2 at random. |
| Passport tell | The passport photo of each of the Dead is desaturated (`.face--faded`). Every group uses the same rule. |
| Vote ties | No one is accused or eliminated, and curse marks are unchanged. The group moves on. |
| Self-votes | Allowed. |
| Curse-mark scoring | Default is −5 points per mark on each room's raw score, using the marks carried *into* that room. EXCO can switch to a percentage. |
| Wrong accusations | An accused player who is not one of the Dead is still eliminated, becomes a spirit, and adds one curse mark. |
| No guests left | Nights only take guests outside the Dead. Once none remain, the surviving Dead stay alive, later nights take nobody, and votes carry on while at least 2 players live. |
| Access control | Group Leader screens need the group's Group Leader key (the creating phone) or the EXCO passcode. Votes need the player's phone token or the Group Leader key. Group and roster tables are still readable with the anon key, so anyone with devtools could list join codes. Fine for a closed event; add Supabase Auth before a wider rollout. |
| Joining | New names only join in the lobby. After start, a phone can only claim a roster name that has no phone linked. Names match case-insensitively. |
| Lost Group Leader phone | Open the group from the admin dashboard. There's no way to move the Group Leader key to a new phone yet. |
| Realtime load | Every player's phone holds a realtime connection. Supabase's free tier allows 200 concurrent connections and Pro allows 500, so check the headcount before the event. |
| Photos | Stored in a public bucket under unguessable paths that can't be listed. Deleting a group doesn't delete its photo yet. |
| Offline | Not supported yet. Every action needs a connection. |

## Scripts

- `npm run dev`: dev server, reachable over the LAN
- `npm run build`: typecheck and production build (deploy `dist/` to Vercel/Netlify/Cloudflare Pages; it's a
  static SPA using hash routing, so no rewrite rules are needed)
