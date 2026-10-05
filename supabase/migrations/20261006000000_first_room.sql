-- Each group tours the four rooms in the same circular order
-- (Library → Casino → Masquerade → Wedding Hall → Library …) but starts at a
-- room the Group Leader picks. first_room is an index into that list (0–3);
-- room N is (first_room + N - 1) mod 4. The names live in the client.

alter table public.groups add column first_room smallint not null default 0
  check (first_room between 0 and 3);

create function public.set_first_room(p_group uuid, p_key text, p_room int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _ogl(p_group, p_key);
  if p_room is null or p_room < 0 or p_room > 3 then raise exception 'Unknown room'; end if;
  update groups set first_room = p_room where id = p_group;
  perform _log(p_group, format('First room set to #%s', p_room + 1));
end $$;
