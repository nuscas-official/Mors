-- A player's phone shows only that player's own passport. To compare, players
-- look at each other's phones.
--
-- passport_marks still accepts the OGL key (or EXCO passcode), which gets every
-- row. A player's phone token now gets only its own row, so no phone ever
-- receives another player's tell.

create or replace function public.passport_marks(p_group uuid, p_key text) returns table (player_id uuid, faded boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  ogl boolean := _is_ogl(p_group, p_key);
begin
  if not (ogl or _is_member(p_group, p_key)) then
    raise exception 'Only this group can see its passports';
  end if;
  if (select stage from groups where id = p_group) = 'lobby' then
    raise exception 'Passports are issued when the game starts';
  end if;
  return query
    select pr.player_id, pr.is_werewolf from player_roles pr
    where pr.group_id = p_group
      and (ogl or pr.player_id in (select t.player_id from player_tokens t where t.token = p_key));
end $$;
