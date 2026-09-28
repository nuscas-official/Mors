-- Mors — initial schema.
--
-- Security model (prototype): the browser only ever holds the anon key. Every
-- table is read-only to clients via RLS, and every write goes through a
-- SECURITY DEFINER function below. Werewolf roles, individual ballots and the
-- EXCO passcode live in tables with no read policy, so they never leave the DB.

-- ─── Tables ────────────────────────────────────────────────────────────────

create table public.settings (
  id int primary key default 1 check (id = 1),
  score_mode text not null default 'flat' check (score_mode in ('flat', 'multiplier')),
  flat_per_mark int not null default 5 check (flat_per_mark >= 0),
  mult_per_mark real not null default 0.1 check (mult_per_mark between 0 and 1)
);
insert into public.settings default values;

create table public.secrets (
  id int primary key default 1 check (id = 1),
  exco_pin text not null
);
-- Change this before the event:  update public.secrets set exco_pin = '...';
insert into public.secrets (exco_pin) values ('1031');

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  number int not null,
  name text not null default '',
  photo_path text,
  photo_aspect real,                       -- height / width of the uploaded photo
  marker_size real not null default 0.08,  -- face marker diameter, as a fraction of photo width
  round int not null default 1 check (round between 1 and 4),
  stage text not null default 'room' check (stage in ('room', 'night', 'vote', 'verdict', 'finale')),
  curse_marks int not null default 0 check (curse_marks >= 0),
  chorus boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  seat int not null,
  name text not null,
  alive boolean not null default true,
  died_round int,
  died_cause text check (died_cause in ('night', 'vote', 'chorus', 'override')),
  marker_x real,
  marker_y real
);
create index players_group_idx on public.players (group_id);

create table public.player_roles (
  player_id uuid primary key references public.players (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  is_werewolf boolean not null default false
);

create table public.room_scores (
  group_id uuid not null references public.groups (id) on delete cascade,
  round int not null check (round between 1 and 4),
  raw_points int not null,
  marks_at_entry int not null,
  primary key (group_id, round)
);

create table public.nights (
  group_id uuid not null references public.groups (id) on delete cascade,
  round int not null,
  victim_ids uuid[] not null default '{}',
  chorus_triggered boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (group_id, round)
);

create table public.votes (
  group_id uuid not null references public.groups (id) on delete cascade,
  round int not null,
  voter_id uuid not null references public.players (id) on delete cascade,
  suspect_id uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, round, voter_id)
);

create table public.verdicts (
  group_id uuid not null references public.groups (id) on delete cascade,
  round int not null,
  outcome text not null check (outcome in ('correct', 'incorrect', 'tie', 'skipped')),
  accused_id uuid references public.players (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, round)
);

create table public.event_log (
  id bigint generated always as identity primary key,
  group_id uuid references public.groups (id) on delete cascade,
  at timestamptz not null default now(),
  message text not null
);
create index event_log_group_idx on public.event_log (group_id, at desc);

-- ─── RLS: public tables readable, nothing writable ─────────────────────────

alter table public.settings     enable row level security;
alter table public.secrets      enable row level security;
alter table public.groups       enable row level security;
alter table public.players      enable row level security;
alter table public.player_roles enable row level security;
alter table public.room_scores  enable row level security;
alter table public.nights       enable row level security;
alter table public.votes        enable row level security;
alter table public.verdicts     enable row level security;
alter table public.event_log    enable row level security;

create policy "read" on public.settings    for select to anon, authenticated using (true);
create policy "read" on public.groups      for select to anon, authenticated using (true);
create policy "read" on public.players     for select to anon, authenticated using (true);
create policy "read" on public.room_scores for select to anon, authenticated using (true);
create policy "read" on public.nights      for select to anon, authenticated using (true);
create policy "read" on public.verdicts    for select to anon, authenticated using (true);
create policy "read" on public.event_log   for select to anon, authenticated using (true);
-- secrets, player_roles, votes: no policies → invisible to clients.

-- ─── Internal helpers (not callable by clients) ────────────────────────────

create function public._log(g uuid, msg text) returns void
language sql security definer set search_path = public as $$
  insert into event_log (group_id, message) values (g, msg);
  update groups set updated_at = now() where id = g;
$$;

create function public._check_pin(p text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from secrets where exco_pin = p) then
    raise exception 'Invalid EXCO passcode';
  end if;
end $$;

create function public._group(g uuid) returns groups
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  select * into r from groups where id = g for update;
  if not found then raise exception 'Group not found'; end if;
  return r;
end $$;

-- 1 werewolf for groups under 6, otherwise 1 or 2 at random.
create function public._assign_wolves(g uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int; k int;
begin
  delete from player_roles where group_id = g;
  select count(*) into n from players where group_id = g;
  k := case when n >= 6 then 1 + floor(random() * 2)::int else 1 end;
  insert into player_roles (player_id, group_id, is_werewolf)
  select id, g, rn <= k
  from (select id, row_number() over (order by random()) as rn from players where group_id = g) s;
end $$;

create function public._advance(g uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  select * into r from groups where id = g;
  if r.round >= 4 then
    update groups set stage = 'finale', updated_at = now() where id = g;
    perform _log(g, 'Reached the finale');
    return 'finale';
  end if;
  update groups set round = r.round + 1, stage = 'room', updated_at = now() where id = g;
  perform _log(g, format('Entered room %s', r.round + 1));
  return 'room';
end $$;

-- ─── Setup ─────────────────────────────────────────────────────────────────

create function public.create_group(p_number int, p_name text, p_roster text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid; n int;
begin
  select count(*) into n from unnest(p_roster) r where btrim(r) <> '';
  if n < 4 or n > 16 then
    raise exception 'Roster needs 4–16 players (got %)', n;
  end if;
  insert into groups (number, name) values (p_number, coalesce(btrim(p_name), '')) returning id into g;
  insert into players (group_id, seat, name)
  select g, row_number() over (order by ord), btrim(r)
  from unnest(p_roster) with ordinality as t (r, ord)
  where btrim(r) <> '';
  perform _assign_wolves(g);
  perform _log(g, format('Checked in with %s players', n));
  return g;
end $$;

create function public.set_photo(p_group uuid, p_path text, p_aspect real) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _group(p_group);
  update groups set photo_path = p_path, photo_aspect = p_aspect where id = p_group;
  update players set marker_x = null, marker_y = null where group_id = p_group;
  perform _log(p_group, 'Group photo uploaded; face markers cleared');
end $$;

-- p_markers: [{ "id": uuid, "x": 0..1, "y": 0..1 }, ...]
create function public.set_markers(p_group uuid, p_markers jsonb, p_size real) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _group(p_group);
  update players p
  set marker_x = (m ->> 'x')::real, marker_y = (m ->> 'y')::real
  from jsonb_array_elements(p_markers) m
  where p.id = (m ->> 'id')::uuid and p.group_id = p_group;
  update groups set marker_size = greatest(0.02, least(0.4, p_size)) where id = p_group;
  perform _log(p_group, 'Face markers saved');
end $$;

-- ─── Room points ───────────────────────────────────────────────────────────

-- Marks-at-entry is captured the first time a room's points are logged,
-- unless an override passes it explicitly.
create function public.log_room_points(p_group uuid, p_round int, p_raw int, p_marks int default null) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _group(p_group);
  insert into room_scores (group_id, round, raw_points, marks_at_entry)
  values (p_group, p_round, p_raw, coalesce(p_marks, r.curse_marks))
  on conflict (group_id, round) do update
    set raw_points = excluded.raw_points,
        marks_at_entry = coalesce(p_marks, room_scores.marks_at_entry);
  perform _log(p_group, format('Room %s points set to %s', p_round, p_raw));
end $$;

-- ─── Night ─────────────────────────────────────────────────────────────────

create function public.resolve_night(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  wolves int;
  victims uuid[];
  chorus_now boolean := false;
begin
  r := _group(p_group);
  if r.stage <> 'room' then
    raise exception 'Night % has already been resolved', r.round;
  end if;
  if r.photo_path is null or exists (select 1 from players where group_id = p_group and marker_x is null) then
    raise exception 'Finish the group photo and face markers first';
  end if;

  select count(*) into wolves
  from players p join player_roles pr on pr.player_id = p.id
  where p.group_id = p_group and p.alive and pr.is_werewolf;

  select coalesce(array_agg(id), '{}') into victims from (
    select p.id
    from players p join player_roles pr on pr.player_id = p.id
    where p.group_id = p_group and p.alive and not pr.is_werewolf
    order by random()
    limit wolves
  ) s;

  update players set alive = false, died_round = r.round, died_cause = 'night'
  where id = any (victims);

  -- Everyone who isn't a werewolf is gone: the whole group becomes the chorus.
  if not r.chorus and not exists (
    select 1 from players p join player_roles pr on pr.player_id = p.id
    where p.group_id = p_group and p.alive and not pr.is_werewolf
  ) then
    chorus_now := true;
    update players set alive = false, died_round = r.round, died_cause = 'chorus'
    where group_id = p_group and alive;
    update groups set chorus = true where id = p_group;
  end if;

  update groups set stage = 'night', curse_marks = curse_marks + cardinality(victims)
  where id = p_group;

  insert into nights (group_id, round, victim_ids, chorus_triggered)
  values (p_group, r.round, victims, chorus_now)
  on conflict (group_id, round) do update
    set victim_ids = excluded.victim_ids, chorus_triggered = excluded.chorus_triggered, created_at = now();

  perform _log(p_group, format('Night %s resolved: %s taken%s', r.round, cardinality(victims),
    case when chorus_now then '; group became the chorus' else '' end));
  return jsonb_build_object('victims', to_jsonb(victims), 'chorus', chorus_now);
end $$;

-- ─── Vote ──────────────────────────────────────────────────────────────────

-- Moves from the night reveal to the vote, or skips the vote when fewer than
-- two players are alive. Returns the new stage.
create function public.begin_vote(p_group uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r groups; living int;
begin
  r := _group(p_group);
  if r.stage <> 'night' then raise exception 'No night reveal is pending'; end if;
  select count(*) into living from players where group_id = p_group and alive;
  if r.chorus or living < 2 then
    insert into verdicts (group_id, round, outcome) values (p_group, r.round, 'skipped')
    on conflict (group_id, round) do update set outcome = 'skipped', accused_id = null, created_at = now();
    return _advance(p_group);
  end if;
  delete from votes where group_id = p_group and round = r.round;
  update groups set stage = 'vote' where id = p_group;
  perform _log(p_group, format('Vote %s opened', r.round));
  return 'vote';
end $$;

create function public.cast_vote(p_group uuid, p_voter uuid, p_suspect uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _group(p_group);
  if r.stage <> 'vote' then raise exception 'Voting is not open'; end if;
  if p_voter = p_suspect then raise exception 'You cannot vote for yourself'; end if;
  if not exists (select 1 from players where id = p_voter and group_id = p_group and alive) then
    raise exception 'Only living players can vote';
  end if;
  if not exists (select 1 from players where id = p_suspect and group_id = p_group and alive) then
    raise exception 'That player cannot be accused';
  end if;
  if exists (select 1 from votes where group_id = p_group and round = r.round and voter_id = p_voter) then
    raise exception 'This player has already voted';
  end if;
  insert into votes (group_id, round, voter_id, suspect_id) values (p_group, r.round, p_voter, p_suspect);
end $$;

-- Who has voted in the current round (never who they voted for).
create function public.vote_progress(p_group uuid) returns setof uuid
language sql security definer set search_path = public as $$
  select v.voter_id from votes v join groups g on g.id = v.group_id
  where v.group_id = p_group and v.round = g.round;
$$;

create function public.close_vote(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  top_count int;
  n_top int;
  accused uuid;
  result text;
begin
  r := _group(p_group);
  if r.stage <> 'vote' then raise exception 'Voting is not open'; end if;

  select max(c) into top_count from (
    select count(*) c from votes where group_id = p_group and round = r.round group by suspect_id
  ) t;

  if top_count is null then
    result := 'skipped';
  else
    select count(*), min(suspect_id::text)::uuid into n_top, accused from (
      select suspect_id from votes where group_id = p_group and round = r.round
      group by suspect_id having count(*) = top_count
    ) t;
    if n_top > 1 then
      result := 'tie';
      accused := null;
    elsif exists (select 1 from player_roles where player_id = accused and is_werewolf) then
      result := 'correct';
      update players set alive = false, died_round = r.round, died_cause = 'vote' where id = accused;
      update groups set curse_marks = greatest(0, curse_marks - 1) where id = p_group;
    else
      result := 'incorrect';
    end if;
  end if;

  insert into verdicts (group_id, round, outcome, accused_id) values (p_group, r.round, result, accused)
  on conflict (group_id, round) do update
    set outcome = excluded.outcome, accused_id = excluded.accused_id, created_at = now();
  update groups set stage = 'verdict' where id = p_group;
  perform _log(p_group, format('Vote %s closed: %s', r.round, result));
  return jsonb_build_object('outcome', result, 'accused', accused);
end $$;

create function public.skip_vote(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _group(p_group);
  if r.stage not in ('night', 'vote') then raise exception 'There is no vote to skip'; end if;
  insert into verdicts (group_id, round, outcome) values (p_group, r.round, 'skipped')
  on conflict (group_id, round) do update set outcome = 'skipped', accused_id = null, created_at = now();
  update groups set stage = 'verdict' where id = p_group;
  perform _log(p_group, format('Vote %s skipped by OGL', r.round));
end $$;

-- OGL-only tally: suspect → vote count. Voter identities are never returned.
create function public.vote_tally(p_group uuid, p_round int) returns table (suspect_id uuid, votes int)
language sql security definer set search_path = public as $$
  select suspect_id, count(*)::int from votes
  where group_id = p_group and round = p_round
  group by suspect_id order by 2 desc;
$$;

create function public.advance_round(p_group uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _group(p_group);
  if r.stage <> 'verdict' then raise exception 'Finish the vote first'; end if;
  return _advance(p_group);
end $$;

-- ─── Passports & finale ────────────────────────────────────────────────────

-- Which passports carry the fixed visual tell. Deliberately neutral naming.
create function public.passport_marks(p_group uuid) returns table (player_id uuid, faded boolean)
language sql security definer set search_path = public as $$
  select player_id, is_werewolf from player_roles where group_id = p_group;
$$;

create function public.finale_summary(p_group uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r groups; at_large int;
begin
  r := _group(p_group);
  if r.stage <> 'finale' then raise exception 'The group has not reached the finale'; end if;
  select count(*) into at_large from players p join player_roles pr on pr.player_id = p.id
  where p.group_id = p_group and pr.is_werewolf and p.died_cause is distinct from 'vote';
  return jsonb_build_object('werewolves_at_large', at_large);
end $$;

-- ─── OGL manual overrides ──────────────────────────────────────────────────

create function public.rename_group(p_group uuid, p_number int, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _group(p_group);
  update groups set number = p_number, name = coalesce(btrim(p_name), '') where id = p_group;
  perform _log(p_group, format('Renamed to group %s %s', p_number, coalesce(p_name, '')));
end $$;

create function public.rename_player(p_group uuid, p_player uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Name cannot be empty'; end if;
  update players set name = btrim(p_name) where id = p_player and group_id = p_group;
  perform _log(p_group, format('Player renamed to %s', btrim(p_name)));
end $$;

create function public.set_player_alive(p_group uuid, p_player uuid, p_alive boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text;
begin
  r := _group(p_group);
  update players
  set alive = p_alive,
      died_round = case when p_alive then null else r.round end,
      died_cause = case when p_alive then null else 'override' end
  where id = p_player and group_id = p_group
  returning name into nm;
  perform _log(p_group, format('Override: %s set to %s', nm, case when p_alive then 'living' else 'spirit' end));
end $$;

create function public.adjust_curse(p_group uuid, p_delta int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _group(p_group);
  update groups set curse_marks = greatest(0, curse_marks + p_delta) where id = p_group;
  perform _log(p_group, format('Override: curse marks %s%s', case when p_delta > 0 then '+' else '' end, p_delta));
end $$;

create function public.set_stage(p_group uuid, p_round int, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _group(p_group);
  if p_stage not in ('room', 'finale') then raise exception 'Can only jump to a room or the finale'; end if;
  update groups set round = greatest(1, least(4, p_round)), stage = p_stage where id = p_group;
  perform _log(p_group, format('Override: jumped to %s', case when p_stage = 'room' then 'room ' || p_round else 'finale' end));
end $$;

-- ─── EXCO (passcode-gated) ─────────────────────────────────────────────────

create function public.exco_verify(p_pin text) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from secrets where exco_pin = p_pin);
$$;

create function public.exco_werewolves(p_pin text, p_group uuid) returns setof text
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _log(p_group, 'EXCO viewed werewolf roles');
  return query
    select p.name from players p join player_roles pr on pr.player_id = p.id
    where p.group_id = p_group and pr.is_werewolf order by p.seat;
end $$;

create function public.exco_reset(p_pin text, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _group(p_group);
  update players set alive = true, died_round = null, died_cause = null where group_id = p_group;
  update groups set round = 1, stage = 'room', curse_marks = 0, chorus = false where id = p_group;
  delete from room_scores where group_id = p_group;
  delete from nights where group_id = p_group;
  delete from votes where group_id = p_group;
  delete from verdicts where group_id = p_group;
  perform _log(p_group, 'EXCO reset group progress');
end $$;

create function public.exco_reroll(p_pin text, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _group(p_group);
  perform _assign_wolves(p_group);
  perform _log(p_group, 'EXCO reassigned werewolves');
end $$;

create function public.exco_delete(p_pin text, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  delete from groups where id = p_group;
end $$;

create function public.exco_set_settings(p_pin text, p_mode text, p_flat int, p_mult real) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  update settings set score_mode = p_mode, flat_per_mark = p_flat, mult_per_mark = p_mult where id = 1;
end $$;

-- ─── Grants ────────────────────────────────────────────────────────────────

revoke execute on function
  public._log(uuid, text),
  public._check_pin(text),
  public._group(uuid),
  public._assign_wolves(uuid),
  public._advance(uuid)
from public, anon, authenticated;

-- ─── Storage: group photos ─────────────────────────────────────────────────
-- Public bucket (served by unguessable path) with upload-only access; there is
-- no select policy, so clients cannot list the bucket.

insert into storage.buckets (id, name, public) values ('group-photos', 'group-photos', true)
on conflict (id) do nothing;

create policy "upload group photos" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'group-photos');

-- ─── Realtime ──────────────────────────────────────────────────────────────

alter publication supabase_realtime add table
  public.groups, public.players, public.room_scores, public.nights, public.verdicts;
