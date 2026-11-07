-- Groups can now hold up to 20 players (was 16). Same functions as before with
-- only the cap changed.

-- A phone joins by code and name. A name already on the roster with no phone
-- linked (added by the OGL, or unlinked after a lost phone) is claimed rather
-- than duplicated; new names are only accepted in the lobby.
create or replace function public.join_group(p_code text, p_name text) returns jsonb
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
    if (select count(*) from players where group_id = r.id) >= 20 then
      raise exception 'This group is full (20 players)';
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

create or replace function public.start_game(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; n int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'lobby' then raise exception 'This group has already started'; end if;
  select count(*) into n from players where group_id = p_group;
  if n < 4 or n > 20 then raise exception 'You need 4–20 players to start (have %)', n; end if;
  perform _assign_wolves(p_group);
  update groups set stage = 'hotel', round = 1 where id = p_group;
  perform _log(p_group, format('Act 1: locked in %s players', n));
end $$;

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
  if (select count(*) from players where group_id = p_group) >= 20 then
    raise exception 'This group is full (20 players)';
  end if;
  insert into players (group_id, seat, name)
  values (p_group, coalesce((select max(seat) from players where group_id = p_group), 0) + 1, nm)
  returning id into pid;
  if r.stage <> 'lobby' then
    insert into player_roles (player_id, group_id, is_werewolf) values (pid, p_group, false);
  end if;
  perform _log(p_group, format('Group Leader added %s', nm));
end $$;
