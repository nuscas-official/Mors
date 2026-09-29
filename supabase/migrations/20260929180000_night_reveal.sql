-- Records when the Group Leader taps Reveal on the night screen, so players'
-- phones can play the same death animation at the same moment.
--
-- resolve_night resets created_at when a night is re-resolved, so a night
-- counts as revealed only while revealed_at >= created_at.

alter table public.nights add column revealed_at timestamptz;

create function public.reveal_night(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'night' then raise exception 'No night reveal is pending'; end if;
  update nights set revealed_at = now()
  where group_id = p_group and round = r.round and (revealed_at is null or revealed_at < created_at);
  perform _log(p_group, format('Night %s revealed', r.round));
end $$;
