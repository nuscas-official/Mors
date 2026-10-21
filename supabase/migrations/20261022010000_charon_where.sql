-- Supabase rejects an UPDATE without a WHERE clause; secrets has a single row (id = 1).
create or replace function public.exco_set_charon(p_pin text, p_marker uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  if p_marker is not null and not exists (select 1 from map_markers where id = p_marker and place is not null) then
    raise exception 'Charon can only be at a game location';
  end if;
  update secrets set charon_marker = p_marker where id = 1;
end $$;
