-- The guard's safe in the Museum / Library room: six two-digit boxes. The code
-- lives in secrets, so phones only ever learn whether a guess opened it.

alter table public.secrets
  add column guard_safe_code text check (guard_safe_code ~ '^[0-9]{12}$');

-- p_key is a player's phone token or the Group Leader key. p_code is the six boxes run together.
create function public.open_guard_safe(p_group uuid, p_key text, p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  answer text := (select guard_safe_code from secrets);
  who text;
begin
  if not (_is_ogl(p_group, p_key) or _is_member(p_group, p_key)) then
    raise exception 'Only this group can try the safe';
  end if;
  if (select stage from groups where id = p_group) <> 'room' then
    raise exception 'The safe can only be tried during a room';
  end if;
  if answer is null then raise exception 'The safe has no code yet. Ask the room IC.'; end if;
  if p_code is distinct from answer then return false; end if;

  select p.name into who from player_tokens t join players p on p.id = t.player_id
  where p.group_id = p_group and t.token = p_key;
  perform _log(p_group, format('Guard''s safe opened by %s', coalesce(who, 'the Group Leader')));
  return true;
end $$;

create function public.exco_guard_safe(p_pin text) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  return (select guard_safe_code from secrets);
end $$;

create function public.exco_set_guard_safe(p_pin text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  if p_code is not null and p_code !~ '^[0-9]{12}$' then
    raise exception 'The code is six two-digit numbers';
  end if;
  update secrets set guard_safe_code = p_code where id = 1;
end $$;
