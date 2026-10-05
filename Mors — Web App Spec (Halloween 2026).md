# Mors — Web App Spec (Halloween 2026)

Sep 21, 2026 · @Henry

## Overview

Mors is the companion web app for NUSCAS Halloween 2026, run by Group Leader EXCO on a phone or tablet while shepherding one group through the event. Its job is to make the mechanic of the Dead legible without giving it away: quiet bookkeeping (deaths, votes, curse marks, points) that only ever surfaces to players through in-lore framing — a photo that slowly gets crossed out, a whispered vote, a passport with a tell.

Scope for this prototype: one group's journey from check-in through the 4 room-cycles to the finale handoff. Multi-group dashboards or a live event-wide leaderboard are a later phase.

## Group setup & the group photo

1. Group Leader EXCO checks the group in at the Hotel Lobby and creates a group profile in Mors (group name/number, roster of players).
2. Mors randomly assigns 1–2 players to be "the Dead" internally — never shown to any player, including the Group Leader.
3. The group takes a photo together; the Group Leader uploads it into Mors as the group's reference photo.
4. Because every photo composition differs, the Group Leader manually taps to place a marker over each player's face in the photo (a one-time calibration step right after upload). Mors stores these face-marker positions against each player.

This calibration step is what lets the app later "cross out" the correct face on the correct photo during a night phase, without needing image recognition.

## Night phase: natural deaths & the photo cross-out

After each of the 4 room activities, the group returns to the Hotel Lobby for the night reveal (staged in-lore, no physical relocation needed).

1. Group Leader opens the group's profile in Mors and taps "Resolve Night."
2. Mors computes eliminations = number of the living Dead in the group, then randomly selects that many players from the group's living, pool of guests outside the Dead (one of the Dead is never targeted by their own presence).
3. For each eliminated player, Mors overlays a cross-out graphic on their pre-marked face in the group photo and reveals it to the group (Genshin-style face crossed out).
4. Eliminated players are flagged "spirit form" in the roster from this point on.
5. Fallback: if the entire group is eliminated before Night 4, Mors flags the group as "chorus" — all remaining players become spirits who continue attending rooms as observers (can't submit answers or vote) through to the finale.

## Voting system

Right after the cross-out reveal, Mors switches to an (anonymous) vote screen, passed hand-to-hand or shown one player at a time by the Group Leader:

- Each living, non-spirit player privately taps who they suspect is one of the Dead.
- Mors tallies votes and reveals only whether the top pick was correct or not — never who else was suspected, and never a full unmasking of who is/isn't one of the Dead.
- A correct guess eliminates that player (they move to spirit form like a natural death) and removes one curse mark from the group.
- An incorrect guess has no penalty beyond the wasted vote — the group simply carries on to the next room.

## Passport / hint of the Dead

Each player gets an in-app "passport" page (framed as their Monad travel document, styled like an archive card): name, birthday, birthplace, issue date (31 Oct 2026), party number, a framed headshot with their name signed under it, and placeholder lore text. Players who have been eliminated get the same red X used on the group photo drawn over their headshot (without the black mist).

The passports of the Dead differ by three fixed tells, applied consistently across every group:

1. **Photo:** their headshot is rendered slightly desaturated. Kept mild on purpose, since it is one hint among several.
2. **Birth year:** every living player was born between 2000 and 2008 (inclusive); the Dead were born before 2000. The day and month are derived from the player and never change.
3. **Birthplace:** everyone's birthplace is UTown, but on the Dead's passports it is blurred out.

The same rules every session mean no per-group bespoke design. No single tell is conclusive at a glance; together they reward players who compare passports side by side.

## Curse marks & points

- Each natural death (not a correct vote) adds one curse mark to the group.
- A correct vote removes one curse mark.
- Curse marks scale the next room's difficulty: Mors tells the room's IC/volunteer how many marks the group carries, and the room applies its own penalty (less time, fewer starting clues) — Mors doesn't need to know each room's specific puzzle logic, just the mark count.
- Points are earned from room activities as normal; curse marks apply a group-wide point multiplier or flat deduction (exact formula TBD with the activities team).
- Mors keeps a running total per group for end-of-night prize determination and to feed into how the finale plays out.

## Admin / Group Leader EXCO controls

The Group Leader carrying each group needs a simple, low-error interface for a tense, live moment:

- Group dashboard: roster, current curse marks, points, spirit-form flags.
- "Upload group photo" + one-time face-marker calibration.
- "Resolve Night" button: triggers elimination selection, cross-out reveal, and opens the vote screen.
- Vote entry screen: one tap per player, tally shown to Group Leader only.
- Manual override: a Group Leader should be able to correct a mis-tapped face marker or fix a data-entry mistake without needing a developer.
- A separate EXCO-level view (not per-Group Leader) for the overall event: which groups are on which room, aggregate points, and a kill switch to reset or amend a group's state if something goes wrong live.

## Open questions for the team

- [ ] Exact points/curse-mark formula (flat deduction vs. multiplier) — needs input from the activities team once room scoring is finalized.
- [ ] Whether the passport's tell of the Dead is visible to the whole group at any point, or only ever compared by players who think to look.
- [ ] Whether Mors needs an offline mode in case room wifi is unreliable during live play.
- [ ] Tarot-card variant: keeping this doc scoped to the simpler Day/Night mechanic for the prototype — flag if the team wants to pursue the tarot-based version instead, as it changes the app's data model significantly.
- [ ] Device plan: one phone/tablet per Group Leader, or a shared pool checked out per room cycle?
