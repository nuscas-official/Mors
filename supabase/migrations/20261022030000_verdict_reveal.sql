-- Records when the Group Leader taps "Reveal the verdict", so players' phones
-- show the verdict at the same moment, as they already do for the night.
--
-- close_vote resets created_at when a vote is re-closed, so a verdict counts as
-- revealed only while revealed_at >= created_at.

alter table public.verdicts add column revealed_at timestamptz;

create function public.reveal_verdict(p_group uuid, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare r groups;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'verdict' then raise exception 'No verdict is waiting to be revealed'; end if;
  update verdicts set revealed_at = now()
  where group_id = p_group and round = r.round and (revealed_at is null or revealed_at < created_at);
  perform _log(p_group, format('Verdict %s revealed', r.round));
end $$;
