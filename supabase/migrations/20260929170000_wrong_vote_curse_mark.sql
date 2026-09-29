-- A wrong accusation now also adds one curse mark, just as a night death does.
-- Catching a werewolf still removes one.

create or replace function public.close_vote(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  top_count int;
  n_top int;
  accused uuid;
  result text;
  chorus_now boolean := false;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'vote' then raise exception 'Voting is not open'; end if;

  select max(c) into top_count from (
    select count(*) c from votes where group_id = p_group and round = r.round group by suspect_id
  ) t;

  if top_count is null then
    result := 'skipped';
  else
    select count(*), min(suspect_id::text)::uuid into n_top, accused from (
      select suspect_id from votes where group_id = p_group and round = r.round
      group by suspect_id having count(*) = top_count
    ) t;
    if n_top > 1 then
      result := 'tie';
      accused := null;
    else
      result := case when exists (select 1 from player_roles where player_id = accused and is_werewolf)
                     then 'correct' else 'incorrect' end;
      update players set alive = false, died_round = r.round, died_cause = 'vote' where id = accused;
      if result = 'correct' then
        update groups set curse_marks = greatest(0, curse_marks - 1) where id = p_group;
      else
        update groups set curse_marks = curse_marks + 1 where id = p_group;
      end if;
      if result = 'incorrect' and not r.chorus and not exists (
        select 1 from players p join player_roles pr on pr.player_id = p.id
        where p.group_id = p_group and p.alive and not pr.is_werewolf
      ) then
        chorus_now := true;
        update players set alive = false, died_round = r.round, died_cause = 'chorus'
        where group_id = p_group and alive;
        update groups set chorus = true where id = p_group;
      end if;
    end if;
  end if;

  insert into verdicts (group_id, round, outcome, accused_id) values (p_group, r.round, result, accused)
  on conflict (group_id, round) do update
    set outcome = excluded.outcome, accused_id = excluded.accused_id, created_at = now();
  update groups set stage = 'verdict' where id = p_group;
  perform _log(p_group, format('Vote %s closed: %s%s', r.round, result,
    case when chorus_now then '; group became the chorus' else '' end));
  return jsonb_build_object('outcome', result, 'accused', accused, 'chorus', chorus_now);
end $$;
