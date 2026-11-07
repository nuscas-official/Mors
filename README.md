# Mors

<p align="center">
   <img width="931" height="540" alt="image" src="https://github.com/user-attachments/assets/5eafa227-0147-48da-ab90-e1e423c242c7" />
</p>

Companion web app for NUSCAS Halloween 2026 Event. Each Group Leader runs their group's console on a phone, and every
player votes on their own phone. Full spec: [Mors — Web App Spec (Halloween 2026).md](<Mors — Web App Spec (Halloween 2026).md>).

**Stack:** Vite + React + TypeScript on Supabase (Postgres, Storage, Realtime).

## Setup

1. Create a Supabase project and run every file in [`supabase/migrations/`](supabase/migrations/) in the SQL
   editor, oldest first (or `npx supabase db push` once linked).
2. Set the EXCO passcode (default `1031`): `update public.secrets set exco_pin = 'your-passcode';`
3. Copy `.env.example` to `.env.local` and fill in the Project URL and anon key.
4. `npm install`, then `npm run dev` and open the *Network* URL on a phone on the same wifi.

## How it plays

**Lobby.** The Group Leader creates a group and gets a 5-letter join code. Players join with the code and their
name (up to 20 per group). Locking in assigns the Revenants (1 under 6 players, otherwise 2, overridable by EXCO)
and closes the roster to new names.

**Act I: Hotel Monad.** The Group Leader uploads a group photo and places a **face marker** on each player.
Act II can't start until every player has one.

**Act II: the Landmarks.** Four rounds, each a room, a night, a vote and a verdict. The rooms are Museum / Library,
Police Station, Casino and Promenade, in an order set per group. Each night a Revenant takes a guest. Each vote
accuses one player: a wrong accusation adds a curse mark, which costs room points. Ties accuse nobody.

**Act III: the Grand Finale** at the Theatre. Two secret ballots: name the Revenants, then guess Charon's location
on the map. Both earn points.

Each act opens with a full-screen title card.

## Key pieces

- **Face markers.** Every headshot (passports, ballots, the crossed-out faces of the eliminated) is cropped from
  the group photo around its marker, so there are no extra uploads and fixing a marker fixes everything.
- **Passports.** Each phone shows only its own player's passport, so players compare by looking at each other's
  phones. Passport details hint at the Revenants but are red herrings, none conclusive.
- **The map** (`#/map`, editor at `#/admin/map`). A zoomable map of Monad with a "you are here" pin from live game
  state. When the stage moves, phones play a travel trail along the road between the hotel and the next location.
  Markers and route dots are stored in Supabase and placed by EXCO.
- **Admin** (`#/admin`, EXCO passcode). Lists every group with its stage and points, opens any group's console
  (how a Group Leader recovers on a new phone), and sets scoring, Revenant counts and the finale answers.

## How it fits together

- **Game logic lives in Postgres functions** (`resolve_night`, `cast_vote`, `close_vote`, …). Clients hold only
  the anon key, all tables are read-only to them, and the functions enforce stage order.
- **Device secrets.** The creating phone keeps a Group Leader key, and each player phone keeps a vote token. The
  EXCO passcode stands in for either.
- **Hidden state.** Roles, ballots and secrets sit in tables clients can't read. Phones never run ahead of the
  Group Leader: deaths stay hidden until the Leader moves past the reveal.
- **Realtime** keeps every screen in sync. Each phone holds a connection, so check Supabase's limit (200 free,
  500 Pro) against the headcount.

## Scripts

- `npm run dev`: dev server, reachable over the LAN
- `npm run build`: typecheck and build `dist/`, a static SPA with hash routing (no rewrite rules needed)
