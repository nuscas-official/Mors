-- Drop the chorus fallback. Nights only ever take guests outside the Dead, so
-- once no such guest is left the Dead simply stay alive and later nights take
-- nobody. Wrong accusations no longer wipe the group either.
-- groups.chorus, nights.chorus_triggered and the 'chorus' died_cause stay in
-- the schema for old rows but are never set again.

create or replace function public.resolve_night(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  wolves int;
  victims uuid[];
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'room' then
    raise exception 'Night % has already been resolved', r.round;
  end if;
  if r.photo_path is null or exists (select 1 from players where group_id = p_group and marker_x is null) then
    raise exception 'Finish the group photo and face markers first';
  end if;

  select count(*) into wolves
  from players p join player_roles pr on pr.player_id = p.id
  where p.group_id = p_group and p.alive and pr.is_werewolf;

  select coalesce(array_agg(id), '{}') into victims from (
    select p.id
    from players p join player_roles pr on pr.player_id = p.id
    where p.group_id = p_group and p.alive and not pr.is_werewolf
    order by random()
    limit wolves
  ) s;

  update players set alive = false, died_round = r.round, died_cause = 'night'
  where id = any (victims);

  update groups set stage = 'night', curse_marks = curse_marks + cardinality(victims)
  where id = p_group;

  insert into nights (group_id, round, victim_ids, chorus_triggered)
  values (p_group, r.round, victims, false)
  on conflict (group_id, round) do update
    set victim_ids = excluded.victim_ids, chorus_triggered = false, created_at = now();

  perform _log(p_group, format('Night %s resolved: %s taken', r.round, cardinality(victims)));
  return jsonb_build_object('victims', to_jsonb(victims));
end $$;

create or replace function public.begin_vote(p_group uuid, p_key text) returns text
language plpgsql security definer set search_path = public as $$
declare r groups; living int;
begin
  r := _ogl(p_group, p_key);
  if r.stage <> 'night' then raise exception 'No night reveal is pending'; end if;
  select count(*) into living from players where group_id = p_group and alive;
  if living < 2 then
    insert into verdicts (group_id, round, outcome) values (p_group, r.round, 'skipped')
    on conflict (group_id, round) do update set outcome = 'skipped', accused_id = null, created_at = now();
    return _advance(p_group);
  end if;
  delete from votes where group_id = p_group and round = r.round;
  update players set voted_round = null where group_id = p_group;
  update groups set stage = 'vote' where id = p_group;
  perform _log(p_group, format('Vote %s opened', r.round));
  return 'vote';
end $$;

create or replace function public.close_vote(p_group uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r groups;
  top_count int;
  n_top int;
  accused uuid;
  result text;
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
    end if;
  end if;

  insert into verdicts (group_id, round, outcome, accused_id) values (p_group, r.round, result, accused)
  on conflict (group_id, round) do update
    set outcome = excluded.outcome, accused_id = excluded.accused_id, created_at = now();
  update groups set stage = 'verdict' where id = p_group;
  perform _log(p_group, format('Vote %s closed: %s', r.round, result));
  return jsonb_build_object('outcome', result, 'accused', accused);
end $$;
