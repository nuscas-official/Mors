-- The finale's two group votes, both by majority:
--
--   1. Revenants   every player (alive or spirit) names as many suspects as the
--                  group has revenants (2 or 1). The most-named become the
--                  group's final submission, and the result is then revealed.
--   2. Charon      every player picks one game location on the city map. The
--                  most-picked is the group's answer, checked against the
--                  location EXCO has set.
--
-- Ties are broken at random. Ballots stay secret; only the outcome is readable.
-- The Group Leader opens and closes each vote. Closing is also the reveal.
--
--   groups.finale_phase   start → revenants → revenants_done → charon → charon_done
--   groups.finale_picks   suspects each player names in the revenant vote
--   players.finale_voted  the phase this player last sealed a ballot in
--   secrets.charon_marker Charon's real location (a game-location map marker)

-- ─── Schema ────────────────────────────────────────────────────────────────

alter table public.groups
  add column finale_phase text not null default 'start'
    check (finale_phase in ('start', 'revenants', 'revenants_done', 'charon', 'charon_done')),
  add column finale_picks int not null default 0;

alter table public.players add column finale_voted text;

alter table public.secrets
  add column charon_marker uuid references public.map_markers (id) on delete set null;

-- target is a player id (revenants) or a map marker id (charon).
create table public.finale_votes (
  group_id uuid not null references public.groups (id) on delete cascade,
  phase text not null check (phase in ('revenants', 'charon')),
  voter_id uuid not null references public.players (id) on delete cascade,
  target uuid not null,
  primary key (group_id, phase, voter_id, target)
);
alter table public.finale_votes enable row level security;
-- No policies: invisible to clients.

-- Written when each vote closes, so nothing is readable before its reveal.
create table public.finale_results (
  group_id uuid primary key references public.groups (id) on delete cascade,
  revenant_picks uuid[],   -- the group's submission
  revenants uuid[],        -- the real ones
  charon_pick uuid,        -- map marker the group chose (null if nobody voted)
  charon_answer uuid       -- map marker Charon was at
);
alter table public.finale_results enable row level security;
create policy "read" on public.finale_results for select to anon, authenticated using (true);
alter publication supabase_realtime add table public.finale_results;

-- ─── Group Leader: run the votes ───────────────────────────────────────────

create function public.begin_revenant_vote(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; n int; total int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'finale' then raise exception 'The group has not reached the finale'; end if;
  if r.finale_phase <> 'start' then raise exception 'The revenant vote has already begun'; end if;
  select count(*) into n from player_roles where group_id = p_group and is_werewolf;
  select count(*) into total from players where group_id = p_group;
  delete from finale_votes where group_id = p_group;
  delete from finale_results where group_id = p_group;
  update players set finale_voted = null where group_id = p_group;
  update groups set finale_phase = 'revenants', finale_picks = greatest(1, least(n, total)) where id = p_group;
  perform _log(p_group, 'Final revenant vote opened');
end $$;

create function public.close_revenant_vote(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r groups; picks uuid[]; revs uuid[];
begin
  r := _ogl(p_group, p_key);
  if r.finale_phase <> 'revenants' then raise exception 'The revenant vote is not open'; end if;
  select coalesce(array_agg(target), '{}') into picks from (
    select target from finale_votes where group_id = p_group and phase = 'revenants'
    group by target order by count(*) desc, random() limit r.finale_picks
  ) s;
  select coalesce(array_agg(player_id), '{}') into revs from player_roles
  where group_id = p_group and is_werewolf;
  insert into finale_results (group_id, revenant_picks, revenants) values (p_group, picks, revs)
  on conflict (group_id) do update set revenant_picks = excluded.revenant_picks, revenants = excluded.revenants;
  update groups set finale_phase = 'revenants_done' where id = p_group;
  perform _log(p_group, format('Final revenant vote closed: %s of %s caught',
    (select count(*) from unnest(picks) t where t = any (revs)), cardinality(revs)));
  return jsonb_build_object('picks', to_jsonb(picks), 'revenants', to_jsonb(revs));
end $$;

create function public.begin_charon_vote(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.finale_phase <> 'revenants_done' then raise exception 'Finish the revenant vote first'; end if;
  if (select charon_marker from secrets) is null then
    raise exception 'EXCO has not set Charon''s location yet';
  end if;
  delete from finale_votes where group_id = p_group and phase = 'charon';
  update players set finale_voted = null where group_id = p_group;
  update groups set finale_phase = 'charon', finale_picks = 1 where id = p_group;
  perform _log(p_group, 'Charon location vote opened');
end $$;

create function public.close_charon_vote(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r groups; pick uuid; answer uuid;
begin
  r := _ogl(p_group, p_key);
  if r.finale_phase <> 'charon' then raise exception 'The location vote is not open'; end if;
  select target into pick from finale_votes where group_id = p_group and phase = 'charon'
  group by target order by count(*) desc, random() limit 1;
  select charon_marker into answer from secrets;
  update finale_results set charon_pick = pick, charon_answer = answer where group_id = p_group;
  update groups set finale_phase = 'charon_done' where id = p_group;
  perform _log(p_group, format('Charon location vote closed: %s',
    case when pick is not distinct from answer then 'correct' else 'wrong' end));
  return jsonb_build_object('pick', pick, 'answer', answer);
end $$;

-- ─── Players: cast a ballot ────────────────────────────────────────────────

-- p_token is the voter's phone token, or the OGL key when the OGL's device
-- casts the ballot for a player without a phone. p_targets are player ids in
-- the revenant vote and a single map marker id in the location vote.
create function public.cast_finale_vote(p_group uuid, p_voter uuid, p_targets uuid[], p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; n int;
begin
  r := _group(p_group);
  if not exists (select 1 from player_tokens where player_id = p_voter and token = p_token)
     and not _is_ogl(p_group, p_token) then
    raise exception 'This phone is no longer linked to that player. Rejoin with your group code.';
  end if;
  if r.stage <> 'finale' or r.finale_phase not in ('revenants', 'charon') then
    raise exception 'Voting is not open';
  end if;
  if not exists (select 1 from players where id = p_voter and group_id = p_group) then
    raise exception 'That player is not in this group';
  end if;
  if exists (select 1 from players where id = p_voter and finale_voted = r.finale_phase) then
    raise exception 'This player has already voted';
  end if;
  select count(distinct t) into n from unnest(p_targets) t;
  if n <> r.finale_picks or cardinality(p_targets) <> n then
    raise exception 'Pick exactly % %', r.finale_picks, case when r.finale_picks = 1 then 'choice' else 'different choices' end;
  end if;
  if r.finale_phase = 'revenants' then
    if exists (select 1 from unnest(p_targets) t where not exists (
      select 1 from players where id = t and group_id = p_group)) then
      raise exception 'That player is not in this group';
    end if;
  elsif exists (select 1 from unnest(p_targets) t where not exists (
    select 1 from map_markers where id = t and place is not null)) then
    raise exception 'That is not a place Charon could be';
  end if;
  insert into finale_votes (group_id, phase, voter_id, target)
  select p_group, r.finale_phase, p_voter, t from unnest(p_targets) t;
  update players set finale_voted = r.finale_phase where id = p_voter;
end $$;

-- ─── EXCO: Charon's real location ──────────────────────────────────────────

create function public.exco_charon(p_pin text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  return (select charon_marker from secrets);
end $$;

create function public.exco_set_charon(p_pin text, p_marker uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  if p_marker is not null and not exists (select 1 from map_markers where id = p_marker and place is not null) then
    raise exception 'Charon can only be at a game location';
  end if;
  update secrets set charon_marker = p_marker where id = 1;
end $$;

-- ─── Resets: leaving or restarting the finale clears its votes ─────────────

create or replace function public.set_stage(p_group uuid, p_key text, p_round int, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage = 'lobby' then raise exception 'Start the game from the lobby first'; end if;
  if p_stage not in ('room', 'finale') then raise exception 'Can only jump to a room or the finale'; end if;
  if p_stage = 'room' or r.stage <> 'finale' then
    delete from finale_votes where group_id = p_group;
    delete from finale_results where group_id = p_group;
    update players set finale_voted = null where group_id = p_group;
    update groups set finale_phase = 'start', finale_picks = 0 where id = p_group;
  end if;
  update groups set round = greatest(1, least(4, p_round)), stage = p_stage where id = p_group;
  perform _log(p_group, format('Override: jumped to %s', case when p_stage = 'room' then 'room ' || p_round else 'finale' end));
end $$;

create or replace function public.exco_reset(p_pin text, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _group(p_group);
  update players set alive = true, died_round = null, died_cause = null, voted_round = null, finale_voted = null
  where group_id = p_group;
  update groups set round = 1, stage = case when stage = 'lobby' then 'lobby' else 'room' end,
    curse_marks = 0, chorus = false, finale_phase = 'start', finale_picks = 0 where id = p_group;
  delete from room_scores where group_id = p_group;
  delete from nights where group_id = p_group;
  delete from votes where group_id = p_group;
  delete from verdicts where group_id = p_group;
  delete from finale_votes where group_id = p_group;
  delete from finale_results where group_id = p_group;
  perform _log(p_group, 'EXCO reset group progress');
end $$;
