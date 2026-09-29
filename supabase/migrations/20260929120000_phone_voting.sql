-- Mors — every player votes on their own phone.
--
-- An OGL creates a group and gets a join code. Players open Mors, enter the
-- code and their name, and land in the group's lobby. The OGL starts the game
-- once everyone is in, and werewolves are assigned then.
--
-- Two kinds of device secret, neither readable by clients:
--   group_keys.ogl_key    held by the OGL's device. Every OGL action needs it.
--                         The EXCO passcode is accepted in its place, so the
--                         admin dashboard can open any group.
--   player_tokens.token   held by a player's phone. Casting a vote needs it
--                         (or the OGL key, for a player without a phone).

-- ─── Schema ────────────────────────────────────────────────────────────────

alter table public.groups drop constraint groups_stage_check;
alter table public.groups add constraint groups_stage_check
  check (stage in ('lobby', 'room', 'night', 'vote', 'verdict', 'finale'));
alter table public.groups alter column stage set default 'lobby';
alter table public.groups add column code text unique;

alter table public.players
  add column linked boolean not null default false,  -- a phone has joined as this player
  add column voted_round int;                        -- last round this player sealed a vote in

create table public.group_keys (
  group_id uuid primary key references public.groups (id) on delete cascade,
  ogl_key text not null
);

create table public.player_tokens (
  player_id uuid primary key references public.players (id) on delete cascade,
  token text not null
);

alter table public.group_keys    enable row level security;
alter table public.player_tokens enable row level security;
-- No policies: invisible to clients.

-- ─── Internal helpers ──────────────────────────────────────────────────────

-- 5 letters, no I or O, so codes are easy to read aloud and type.
create function public._new_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
    into c from generate_series(1, 5);
    exit when not exists (select 1 from groups where code = c);
  end loop;
  return c;
end $$;

create function public._is_ogl(g uuid, k text) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from group_keys where group_id = g and ogl_key = k)
      or exists (select 1 from secrets where exco_pin = k);
$$;

-- Like _group, but only for the group's OGL (or EXCO).
create function public._ogl(g uuid, k text) returns groups
language plpgsql security definer set search_path = public as $$
begin
  if not _is_ogl(g, k) then
    raise exception 'This device isn''t the OGL for this group';
  end if;
  return _group(g);
end $$;

-- Backfill groups created before this migration. Their OGLs reopen them
-- from the admin dashboard.
do $$
declare g uuid;
begin
  for g in select id from groups loop
    update groups set code = _new_code() where id = g;
    insert into group_keys (group_id, ogl_key) values (g, gen_random_uuid()::text);
  end loop;
end $$;
alter table public.groups alter column code set not null;

-- ─── Replace OGL functions with key-checked versions ───────────────────────

drop function public.create_group(int, text, text[]);
drop function public.set_photo(uuid, text, real);
drop function public.set_markers(uuid, jsonb, real);
drop function public.log_room_points(uuid, int, int, int);
drop function public.resolve_night(uuid);
drop function public.begin_vote(uuid);
drop function public.cast_vote(uuid, uuid, uuid);
drop function public.vote_progress(uuid);
drop function public.close_vote(uuid);
drop function public.skip_vote(uuid);
drop function public.vote_tally(uuid, int);
drop function public.advance_round(uuid);
drop function public.passport_marks(uuid);
drop function public.finale_summary(uuid);
drop function public.rename_group(uuid, int, text);
drop function public.rename_player(uuid, uuid, text);
drop function public.set_player_alive(uuid, uuid, boolean);
drop function public.adjust_curse(uuid, int);
drop function public.set_stage(uuid, int, text);

-- ─── Lobby ─────────────────────────────────────────────────────────────────

create function public.create_group(p_number int, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g uuid; c text := _new_code(); k text := gen_random_uuid()::text;
begin
  insert into groups (number, name, code) values (p_number, coalesce(btrim(p_name), ''), c) returning id into g;
  insert into group_keys (group_id, ogl_key) values (g, k);
  perform _log(g, format('Created with code %s', c));
  return jsonb_build_object('id', g, 'code', c, 'key', k);
end $$;

-- A phone joins by code and name. A name already on the roster with no phone
-- linked (added by the OGL, or unlinked after a lost phone) is claimed rather
-- than duplicated; new names are only accepted in the lobby.
create function public.join_group(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  pl players;
  nm text := btrim(coalesce(p_name, ''));
  tok text := gen_random_uuid()::text;
begin
  select * into r from groups where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'No group has that code'; end if;
  if nm = '' then raise exception 'Enter your name'; end if;
  if length(nm) > 40 then raise exception 'That name is too long'; end if;

  select * into pl from players where group_id = r.id and lower(name) = lower(nm);
  if found then
    if pl.linked then
      raise exception '% has already joined on another phone. If that was you, ask your OGL to unlink it.', pl.name;
    end if;
    perform _log(r.id, format('%s linked a phone', pl.name));
  else
    if r.stage <> 'lobby' then
      raise exception 'This group has already started, and nobody called % is on its roster.', nm;
    end if;
    if (select count(*) from players where group_id = r.id) >= 16 then
      raise exception 'This group is full (16 players)';
    end if;
    insert into players (group_id, seat, name)
    values (r.id, coalesce((select max(seat) from players where group_id = r.id), 0) + 1, nm)
    returning * into pl;
    perform _log(r.id, format('%s joined', nm));
  end if;

  insert into player_tokens (player_id, token) values (pl.id, tok)
  on conflict (player_id) do update set token = excluded.token;
  update players set linked = true where id = pl.id;
  return jsonb_build_object('group_id', r.id, 'player_id', pl.id, 'token', tok);
end $$;

-- For players without a phone. They vote on the OGL's device.
create function public.add_player(p_group uuid, p_key text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text := btrim(coalesce(p_name, ''));
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'lobby' then raise exception 'Players can only be added before the game starts'; end if;
  if nm = '' then raise exception 'Enter a name'; end if;
  if exists (select 1 from players where group_id = p_group and lower(name) = lower(nm)) then
    raise exception 'Someone called % is already in the group', nm;
  end if;
  if (select count(*) from players where group_id = p_group) >= 16 then
    raise exception 'This group is full (16 players)';
  end if;
  insert into players (group_id, seat, name)
  values (p_group, coalesce((select max(seat) from players where group_id = p_group), 0) + 1, nm);
  perform _log(p_group, format('OGL added %s', nm));
end $$;

create function public.remove_player(p_group uuid, p_key text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'lobby' then raise exception 'Players can only be removed before the game starts'; end if;
  delete from players where id = p_player and group_id = p_group returning name into nm;
  perform _log(p_group, format('OGL removed %s', nm));
end $$;

-- Frees a player's slot so they can rejoin from another phone.
create function public.unlink_player(p_group uuid, p_key text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  perform _ogl(p_group, p_key);
  delete from player_tokens where player_id = p_player;
  update players set linked = false where id = p_player and group_id = p_group returning name into nm;
  perform _log(p_group, format('Unlinked %s''s phone', nm));
end $$;

create function public.start_game(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; n int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'lobby' then raise exception 'This group has already started'; end if;
  select count(*) into n from players where group_id = p_group;
  if n < 4 or n > 16 then raise exception 'You need 4–16 players to start (have %)', n; end if;
  perform _assign_wolves(p_group);
  update groups set stage = 'room', round = 1 where id = p_group;
  perform _log(p_group, format('Started with %s players', n));
end $$;

-- ─── Setup ─────────────────────────────────────────────────────────────────

create function public.set_photo(p_group uuid, p_key text, p_path text, p_aspect real) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  update groups set photo_path = p_path, photo_aspect = p_aspect where id = p_group;
  update players set marker_x = null, marker_y = null where group_id = p_group;
  perform _log(p_group, 'Group photo uploaded; face markers cleared');
end $$;

-- p_markers: [{ "id": uuid, "x": 0..1, "y": 0..1 }, ...]
create function public.set_markers(p_group uuid, p_key text, p_markers jsonb, p_size real) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  update players p
  set marker_x = (m ->> 'x')::real, marker_y = (m ->> 'y')::real
  from jsonb_array_elements(p_markers) m
  where p.id = (m ->> 'id')::uuid and p.group_id = p_group;
  update groups set marker_size = greatest(0.02, least(0.4, p_size)) where id = p_group;
  perform _log(p_group, 'Face markers saved');
end $$;

-- ─── Room points ───────────────────────────────────────────────────────────

create function public.log_room_points(p_group uuid, p_key text, p_round int, p_raw int, p_marks int default null) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  insert into room_scores (group_id, round, raw_points, marks_at_entry)
  values (p_group, p_round, p_raw, coalesce(p_marks, r.curse_marks))
  on conflict (group_id, round) do update
    set raw_points = excluded.raw_points,
        marks_at_entry = coalesce(p_marks, room_scores.marks_at_entry);
  perform _log(p_group, format('Room %s points set to %s', p_round, p_raw));
end $$;

-- ─── Night ─────────────────────────────────────────────────────────────────

create function public.resolve_night(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  wolves int;
  victims uuid[];
  chorus_now boolean := false;
begin
  r := _ogl(p_group, p_key);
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

create function public.begin_vote(p_group uuid, p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare r groups; living int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'night' then raise exception 'No night reveal is pending'; end if;
  select count(*) into living from players where group_id = p_group and alive;
  if r.chorus or living < 2 then
    insert into verdicts (group_id, round, outcome) values (p_group, r.round, 'skipped')
    on conflict (group_id, round) do update set outcome = 'skipped', accused_id = null, created_at = now();
    return _advance(p_group);
  end if;
  delete from votes where group_id = p_group and round = r.round;
  update players set voted_round = null where group_id = p_group;
  update groups set stage = 'vote' where id = p_group;
  perform _log(p_group, format('Vote %s opened', r.round));
  return 'vote';
end $$;

-- p_token is the voter's phone token, or the OGL key when the OGL's device
-- casts the ballot for a player without a phone.
create function public.cast_vote(p_group uuid, p_voter uuid, p_suspect uuid, p_token text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _group(p_group);
  if not exists (select 1 from player_tokens where player_id = p_voter and token = p_token)
     and not _is_ogl(p_group, p_token) then
    raise exception 'This phone is no longer linked to that player. Rejoin with your group code.';
  end if;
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
  update players set voted_round = r.round where id = p_voter;
end $$;

create function public.close_vote(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  top_count int;
  n_top int;
  accused uuid;
  result text;
begin
  r := _ogl(p_group, p_key);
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

create function public.skip_vote(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage not in ('night', 'vote') then raise exception 'There is no vote to skip'; end if;
  insert into verdicts (group_id, round, outcome) values (p_group, r.round, 'skipped')
  on conflict (group_id, round) do update set outcome = 'skipped', accused_id = null, created_at = now();
  update groups set stage = 'verdict' where id = p_group;
  perform _log(p_group, format('Vote %s skipped by OGL', r.round));
end $$;

-- OGL-only tally: suspect → vote count. Voter identities are never returned.
create function public.vote_tally(p_group uuid, p_key text, p_round int) returns table (suspect_id uuid, votes int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not _is_ogl(p_group, p_key) then raise exception 'This device isn''t the OGL for this group'; end if;
  return query
    select v.suspect_id, count(*)::int from votes v
    where v.group_id = p_group and v.round = p_round
    group by v.suspect_id order by 2 desc;
end $$;

create function public.advance_round(p_group uuid, p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'verdict' then raise exception 'Finish the vote first'; end if;
  return _advance(p_group);
end $$;

-- ─── Passports & finale ────────────────────────────────────────────────────

create function public.passport_marks(p_group uuid, p_key text) returns table (player_id uuid, faded boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not _is_ogl(p_group, p_key) then raise exception 'This device isn''t the OGL for this group'; end if;
  return query select pr.player_id, pr.is_werewolf from player_roles pr where pr.group_id = p_group;
end $$;

create function public.finale_summary(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r groups; at_large int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'finale' then raise exception 'The group has not reached the finale'; end if;
  select count(*) into at_large from players p join player_roles pr on pr.player_id = p.id
  where p.group_id = p_group and pr.is_werewolf and p.died_cause is distinct from 'vote';
  return jsonb_build_object('werewolves_at_large', at_large);
end $$;

-- ─── OGL manual overrides ──────────────────────────────────────────────────

create function public.rename_group(p_group uuid, p_key text, p_number int, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  update groups set number = p_number, name = coalesce(btrim(p_name), '') where id = p_group;
  perform _log(p_group, format('Renamed to group %s %s', p_number, coalesce(p_name, '')));
end $$;

create function public.rename_player(p_group uuid, p_key text, p_player uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Name cannot be empty'; end if;
  update players set name = btrim(p_name) where id = p_player and group_id = p_group;
  perform _log(p_group, format('Player renamed to %s', btrim(p_name)));
end $$;

create function public.set_player_alive(p_group uuid, p_key text, p_player uuid, p_alive boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text;
begin
  r := _ogl(p_group, p_key);
  update players
  set alive = p_alive,
      died_round = case when p_alive then null else r.round end,
      died_cause = case when p_alive then null else 'override' end
  where id = p_player and group_id = p_group
  returning name into nm;
  perform _log(p_group, format('Override: %s set to %s', nm, case when p_alive then 'living' else 'spirit' end));
end $$;

create function public.adjust_curse(p_group uuid, p_key text, p_delta int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  update groups set curse_marks = greatest(0, curse_marks + p_delta) where id = p_group;
  perform _log(p_group, format('Override: curse marks %s%s', case when p_delta > 0 then '+' else '' end, p_delta));
end $$;

create function public.set_stage(p_group uuid, p_key text, p_round int, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage = 'lobby' then raise exception 'Start the game from the lobby first'; end if;
  if p_stage not in ('room', 'finale') then raise exception 'Can only jump to a room or the finale'; end if;
  update groups set round = greatest(1, least(4, p_round)), stage = p_stage where id = p_group;
  perform _log(p_group, format('Override: jumped to %s', case when p_stage = 'room' then 'room ' || p_round else 'finale' end));
end $$;

-- ─── EXCO ──────────────────────────────────────────────────────────────────

-- Groups still in the lobby stay there: they have no roles to play with yet.
create or replace function public.exco_reset(p_pin text, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _group(p_group);
  update players set alive = true, died_round = null, died_cause = null, voted_round = null where group_id = p_group;
  update groups set round = 1, stage = case when stage = 'lobby' then 'lobby' else 'room' end,
    curse_marks = 0, chorus = false where id = p_group;
  delete from room_scores where group_id = p_group;
  delete from nights where group_id = p_group;
  delete from votes where group_id = p_group;
  delete from verdicts where group_id = p_group;
  perform _log(p_group, 'EXCO reset group progress');
end $$;

-- ─── Grants ────────────────────────────────────────────────────────────────

revoke execute on function
  public._new_code(),
  public._is_ogl(uuid, text),
  public._ogl(uuid, text)
from public, anon, authenticated;
