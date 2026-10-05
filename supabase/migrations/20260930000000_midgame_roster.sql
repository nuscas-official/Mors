-- Add or remove players after a group has started, between rooms.
-- Only allowed in the 'lobby' and 'room' stages, so no night or vote is in flight.
-- New players mid-game are always villagers (the Dead are not re-rolled), and a
-- removal never reveals the removed player's role.

create or replace function public.add_player(p_group uuid, p_key text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups; nm text := btrim(coalesce(p_name, '')); pid uuid;
begin
  r := _ogl(p_group, p_key);
  if r.stage not in ('lobby', 'room') then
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
  if r.stage not in ('lobby', 'room') then
    raise exception 'Players can only be removed at the start of a room, not during a night, vote or verdict';
  end if;
  if r.stage <> 'lobby' and (select count(*) from players where group_id = p_group) <= 3 then
    raise exception 'A running group needs at least 3 players';
  end if;
  delete from players where id = p_player and group_id = p_group returning name into nm;
  if nm is null then raise exception 'No such player in this group'; end if;
  perform _log(p_group, format('Group Leader removed %s', nm));
end $$;
