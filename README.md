# Mors

Companion web app for NUSCAS Halloween 2026. OGL EXCO runs it on a phone or tablet while shepherding a group
through check-in, four room/night cycles, and the finale handoff. See the spec:
[Mors — Web App Spec (Halloween 2026).md](<Mors — Web App Spec (Halloween 2026).md>).

**Stack:** Vite + React + TypeScript, backed by Supabase (Postgres, Storage, Realtime).

## Setup

1. **Create a Supabase project** (free tier is fine) at supabase.com.
2. **Apply the database migration**. Either:
   - paste [`supabase/migrations/20260929000000_init.sql`](supabase/migrations/20260929000000_init.sql) into the
     Supabase dashboard's SQL editor and run it, or
   - with the CLI: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
3. **Set the EXCO passcode** (default is `1031`) in the SQL editor:
   `update public.secrets set exco_pin = 'your-passcode';`
4. **Point the app at the project:** copy `.env.example` to `.env.local` and fill in the Project URL and the
   anon/publishable key from *Project Settings → API*.
5. `npm install`, then `npm run dev`. Vite prints a *Network* URL: open that on a phone on the same wifi.

## How it fits together

- **All game logic runs in Postgres functions** (`resolve_night`, `cast_vote`, `close_vote`, …). The browser holds
  only the anon key. Every table is read-only to it, and every write goes through those functions, which enforce
  the stage order: room → night → vote → verdict → next room, and finale after round 4.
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
| Access control | OGL screens are open to anyone with the URL. EXCO actions need the passcode. Fine for a closed event; add Supabase Auth before a wider rollout. |
| Photos | Stored in a public bucket under unguessable paths that can't be listed. Deleting a group doesn't delete its photo yet. |
| Offline | Not supported yet. Every action needs a connection. |

## Scripts

- `npm run dev`: dev server, reachable over the LAN
- `npm run build`: typecheck and production build (deploy `dist/` to Vercel/Netlify/Cloudflare Pages; it's a
  static SPA using hash routing, so no rewrite rules are needed)
