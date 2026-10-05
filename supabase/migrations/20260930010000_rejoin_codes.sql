-- Rejoin codes, for when the app crashes or a phone is swapped.
--
--   player_tokens.rejoin_code   6 letters, shown on the player's own phone.
--   group_keys.rejoin_code      8 letters, shown on the Group Leader's device.
--
-- Entering a code on a fresh device restores that seat. A player rejoin issues
-- a new token, so the old device stops working; the code itself stays the same.
-- A Group Leader rejoin hands back the group's key (other Group Leader devices
-- keep working). Codes are never readable by clients except through the
-- functions below, which need the token or key.

alter table public.player_tokens add column rejoin_code text unique;
alter table public.group_keys    add column rejoin_code text unique;

create function public._new_rejoin_code(len int) returns text
language plpgsql security definer set search_path = public as $$
declare c text; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
    into c from generate_series(1, len);
    exit when not exists (select 1 from player_tokens where rejoin_code = c)
          and not exists (select 1 from group_keys where rejoin_code = c);
  end loop;
  return c;
end $$;

do $$
declare r record;
begin
  for r in select player_id from player_tokens loop
    update player_tokens set rejoin_code = _new_rejoin_code(6) where player_id = r.player_id;
  end loop;
  for r in select group_id from group_keys loop
    update group_keys set rejoin_code = _new_rejoin_code(8) where group_id = r.group_id;
  end loop;
end $$;

alter table public.player_tokens alter column rejoin_code set default public._new_rejoin_code(6);
alter table public.player_tokens alter column rejoin_code set not null;
alter table public.group_keys    alter column rejoin_code set default public._new_rejoin_code(8);
alter table public.group_keys    alter column rejoin_code set not null;

-- A player's own code. p_token is their phone token.
create function public.my_rejoin_code(p_group uuid, p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  select t.rejoin_code into c
  from player_tokens t join players p on p.id = t.player_id
  where p.group_id = p_group and t.token = p_token;
  if c is null then raise exception 'This phone isn''t linked to a player in this group'; end if;
  return c;
end $$;

-- The Group Leader's code. Only the group's own key reveals it, not the EXCO passcode.
create function public.ogl_rejoin_code(p_group uuid, p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  select rejoin_code into c from group_keys where group_id = p_group and ogl_key = p_key;
  if c is null then raise exception 'This device isn''t the Group Leader for this group'; end if;
  return c;
end $$;

-- Restore a seat from a code. Returns { kind: 'player' | 'ogl', ... }.
create function public.rejoin(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c text := upper(btrim(coalesce(p_code, ''))); pl players; k group_keys; tok text := gen_random_uuid()::text;
begin
  select * into k from group_keys where rejoin_code = c;
  if found then
    perform _log(k.group_id, 'Group Leader rejoined with a code');
    return jsonb_build_object('kind', 'ogl', 'group_id', k.group_id, 'key', k.ogl_key);
  end if;

  select p.* into pl from players p join player_tokens t on t.player_id = p.id where t.rejoin_code = c;
  if found then
    update player_tokens set token = tok where player_id = pl.id;
    update players set linked = true where id = pl.id;
    perform _log(pl.group_id, format('%s rejoined with a code', pl.name));
    return jsonb_build_object('kind', 'player', 'group_id', pl.group_id, 'player_id', pl.id, 'token', tok);
  end if;

  raise exception 'That rejoin code isn''t recognised';
end $$;

revoke execute on function public._new_rejoin_code(int) from public, anon, authenticated;

-- Every linked player's code, for the Group Leader to read out when a phone dies.
create function public.player_rejoin_codes(p_group uuid, p_key text)
returns table (player_id uuid, rejoin_code text)
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  return query
    select t.player_id, t.rejoin_code
    from player_tokens t join players p on p.id = t.player_id
    where p.group_id = p_group;
end $$;
