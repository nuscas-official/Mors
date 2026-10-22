-- The event runs in three acts:
--
--   Act 1  Hotel Monad            stage 'hotel': the roster is locked in, the group
--                                 takes its photo and the Group Leader marks the faces
--   Act 2  Landmarks of Monad     stages room → night → vote → verdict, four times
--   Act 3  The Grand Finale       stage 'finale'
--
-- 'lobby' is before Act 1: players are still checking in. Starting the game now
-- lands in 'hotel' instead of room 1, and Act 2 can only start once the group
-- photo is up and every face is marked.
--
-- map_routes holds the roads drawn on the city map from the hotel to each place a
-- group travels to. Trips back to the hotel play the same road in reverse.

-- ─── Act 1 stage ───────────────────────────────────────────────────────────

alter table public.groups drop constraint groups_stage_check;
alter table public.groups add constraint groups_stage_check
  check (stage in ('lobby', 'hotel', 'room', 'night', 'vote', 'verdict', 'finale'));

-- Groups already past the lobby carry on where they are.

create or replace function public.start_game(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; n int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'lobby' then raise exception 'This group has already started'; end if;
  select count(*) into n from players where group_id = p_group;
  if n < 4 or n > 16 then raise exception 'You need 4–16 players to start (have %)', n; end if;
  perform _assign_wolves(p_group);
  update groups set stage = 'hotel', round = 1 where id = p_group;
  perform _log(p_group, format('Act 1: locked in %s players', n));
end $$;

create function public.start_act_two(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; unmarked int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'hotel' then raise exception 'Act 2 can only start from the hotel in Act 1'; end if;
  if r.photo_path is null then raise exception 'Upload the group photo before starting Act 2'; end if;
  select count(*) into unmarked from players where group_id = p_group and marker_x is null;
  if unmarked > 0 then
    raise exception 'Mark every face before starting Act 2 (% still unmarked)', unmarked;
  end if;
  update groups set stage = 'room', round = 1, updated_at = now() where id = p_group;
  perform _log(p_group, 'Act 2: entered room 1');
end $$;

-- The roster can still change during Act 1.

create or replace function public.add_player(p_group uuid, p_key text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text := btrim(coalesce(p_name, '')); pid uuid;
begin
  r := _ogl(p_group, p_key);
  if r.stage not in ('lobby', 'hotel', 'room') then
    raise exception 'Players can only be added at the start of a room, not during a night, vote or verdict';
  end if;
  if nm = '' then raise exception 'Enter a name'; end if;
  if length(nm) > 40 then raise exception 'That name is too long'; end if;
  if exists (select 1 from players where group_id = p_group and lower(name) = lower(nm)) then
    raise exception 'Someone called % is already in the group', nm;
  end if;
  if (select count(*) from players where group_id = p_group) >= 16 then
    raise exception 'This group is full (16 players)';
  end if;
  insert into players (group_id, seat, name)
  values (p_group, coalesce((select max(seat) from players where group_id = p_group), 0) + 1, nm)
  returning id into pid;
  if r.stage <> 'lobby' then
    insert into player_roles (player_id, group_id, is_werewolf) values (pid, p_group, false);
  end if;
  perform _log(p_group, format('Group Leader added %s', nm));
end $$;

create or replace function public.remove_player(p_group uuid, p_key text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text;
begin
  r := _ogl(p_group, p_key);
  if r.stage not in ('lobby', 'hotel', 'room') then
    raise exception 'Players can only be removed at the start of a room, not during a night, vote or verdict';
  end if;
  if r.stage <> 'lobby' and (select count(*) from players where group_id = p_group) <= 3 then
    raise exception 'A running group needs at least 3 players';
  end if;
  delete from players where id = p_player and group_id = p_group returning name into nm;
  if nm is null then raise exception 'No such player in this group'; end if;
  perform _log(p_group, format('Group Leader removed %s', nm));
end $$;

-- Overrides can also jump back to Act 1.

create or replace function public.set_stage(p_group uuid, p_key text, p_round int, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage = 'lobby' then raise exception 'Start the game from the lobby first'; end if;
  if p_stage not in ('hotel', 'room', 'finale') then raise exception 'Can only jump to Act 1, a room or the finale'; end if;
  if p_stage <> 'finale' or r.stage <> 'finale' then
    delete from finale_votes where group_id = p_group;
    delete from finale_results where group_id = p_group;
    update players set finale_voted = null where group_id = p_group;
    update groups set finale_phase = 'start', finale_picks = 0 where id = p_group;
  end if;
  update groups set round = case when p_stage = 'hotel' then 1 else greatest(1, least(4, p_round)) end, stage = p_stage
  where id = p_group;
  perform _log(p_group, format('Override: jumped to %s', case p_stage
    when 'hotel' then 'Act 1 (hotel)' when 'room' then 'room ' || p_round else 'finale' end));
end $$;

-- A reset goes back to the start of Act 1, keeping the photo and face markers.

create or replace function public.exco_reset(p_pin text, p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _group(p_group);
  update players set alive = true, died_round = null, died_cause = null, voted_round = null, finale_voted = null
  where group_id = p_group;
  update groups set round = 1, stage = case when stage = 'lobby' then 'lobby' else 'hotel' end,
    curse_marks = 0, chorus = false, finale_phase = 'start', finale_picks = 0 where id = p_group;
  delete from room_scores where group_id = p_group;
  delete from nights where group_id = p_group;
  delete from votes where group_id = p_group;
  delete from verdicts where group_id = p_group;
  delete from finale_votes where group_id = p_group;
  delete from finale_results where group_id = p_group;
  perform _log(p_group, 'EXCO reset group progress');
end $$;

-- ─── Travel routes ─────────────────────────────────────────────────────────

-- One road per destination, from the hotel. `points` are the dots EXCO places
-- between the two waypoints, as [[x, y], ...] in map image pixels; the trail
-- runs hotel waypoint → dots → destination waypoint.
create table public.map_routes (
  place text primary key check (place in ('museum', 'police', 'casino', 'promenade', 'theatre')),
  points jsonb not null default '[]' check (jsonb_typeof(points) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.map_routes enable row level security;
create policy "read" on public.map_routes for select to anon, authenticated using (true);

create function public.exco_save_route(p_pin text, p_place text, p_points jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  if jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) > 200 then
    raise exception 'A route is a list of at most 200 points';
  end if;
  insert into map_routes (place, points) values (p_place, p_points)
  on conflict (place) do update set points = excluded.points, updated_at = now();
end $$;
