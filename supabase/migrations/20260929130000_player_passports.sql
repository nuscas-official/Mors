-- Passports are the players' main clue, so every player in a group can see all
-- of that group's passports on their own phone, not just the OGL.
--
-- passport_marks now accepts the OGL key (or EXCO passcode) or any player's
-- phone token from the same group. It returns only the tell, never a role.

-- A phone that joined this group as one of its players.
create function public._is_member(g uuid, tok text) returns boolean
language sql security definer set search_path = public as $$
  select exists (
    select 1 from player_tokens t join players p on p.id = t.player_id
    where p.group_id = g and t.token = tok
  );
$$;

create or replace function public.passport_marks(p_group uuid, p_key text) returns table (player_id uuid, faded boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not (_is_ogl(p_group, p_key) or _is_member(p_group, p_key)) then
    raise exception 'Only this group can see its passports';
  end if;
  if (select stage from groups where id = p_group) = 'lobby' then
    raise exception 'Passports are issued when the game starts';
  end if;
  return query select pr.player_id, pr.is_werewolf from player_roles pr where pr.group_id = p_group;
end $$;

revoke execute on function public._is_member(uuid, text) from public, anon, authenticated;
