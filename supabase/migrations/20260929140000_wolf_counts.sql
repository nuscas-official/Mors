-- Werewolf counts.
--
--   settings.wolf_tiers   event-wide thresholds: [{"min_players": 6, "wolves": 2}, ...].
--                         The tier with the highest min_players <= roster size wins.
--   groups.wolf_count     optional per-group override (null = follow the tiers).
--
-- Roles are only (re)drawn when a group starts or EXCO reassigns, so changing
-- a count mid-game takes effect on the next reassign.

alter table public.settings
  add column wolf_tiers jsonb not null
  default '[{"min_players": 1, "wolves": 1}, {"min_players": 6, "wolves": 2}]';

alter table public.groups
  add column wolf_count int check (wolf_count is null or wolf_count between 1 and 8);

-- Werewolves a group of n players gets, before the per-group override.
create function public._tier_wolves(n int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select (t->>'wolves')::int
       from settings s, jsonb_array_elements(s.wolf_tiers) t
      where (t->>'min_players')::int <= n
      order by (t->>'min_players')::int desc
      limit 1),
    1);
$$;

create or replace function public._assign_wolves(g uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int; k int; o int;
begin
  delete from player_roles where group_id = g;
  select count(*) into n from players where group_id = g;
  select wolf_count into o from groups where id = g;
  k := coalesce(o, _tier_wolves(n));
  -- Always at least one wolf, and never everyone.
  k := greatest(1, least(k, n - 1));
  insert into player_roles (player_id, group_id, is_werewolf)
  select id, g, rn <= k
  from (select id, row_number() over (order by random()) as rn from players where group_id = g) s;
end $$;

create function public.exco_set_wolf_tiers(p_pin text, p_tiers jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare t jsonb;
begin
  perform _check_pin(p_pin);
  if jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) = 0 then
    raise exception 'Add at least one werewolf tier';
  end if;
  for t in select * from jsonb_array_elements(p_tiers) loop
    if (t->>'min_players')::int < 1 or (t->>'wolves')::int not between 1 and 8 then
      raise exception 'Each tier needs 1+ players and 1–8 werewolves';
    end if;
  end loop;
  update settings set wolf_tiers = p_tiers where id = 1;
end $$;

-- p_count null = follow the event-wide tiers.
create function public.exco_set_wolf_count(p_pin text, p_group uuid, p_count int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  perform _group(p_group);
  if p_count is not null and p_count not between 1 and 8 then
    raise exception 'Werewolf count must be 1–8';
  end if;
  update groups set wolf_count = p_count where id = p_group;
  perform _log(p_group, format('EXCO set werewolves to %s', coalesce(p_count::text, 'auto')));
end $$;

revoke execute on function public._tier_wolves(int) from public, anon, authenticated;
