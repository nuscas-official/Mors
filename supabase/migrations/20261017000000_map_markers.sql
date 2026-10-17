-- Markers on the public city map (/map), placed by EXCO from the admin panel.
-- Positions are pixels on the base map image (4000 × 2800), origin top-left.
--
-- A marker with a `place` stands for a location the game sends groups to; the
-- "you are here" marker follows that link, so those rows can be moved and
-- re-worded but never deleted. Rows without a `place` are extra points of
-- interest (e.g. the station) and can be added and removed freely.

create table public.map_markers (
  id uuid primary key default gen_random_uuid(),
  place text unique check (place in ('hotel', 'theatre', 'museum', 'library', 'police', 'casino', 'promenade')),
  name text not null,
  blurb text not null default '',
  image text,
  x real not null,
  y real not null,
  created_at timestamptz not null default now()
);

alter table public.map_markers enable row level security;
create policy "read" on public.map_markers for select to anon, authenticated using (true);

insert into public.map_markers (place, name, x, y) values
  ('hotel',     'Hotel Monad',    1620, 1600),
  ('theatre',   'Theatre',        530,  630),
  ('museum',    'Museum Archive', 3110, 1280),
  ('library',   'Library',        3640, 1620),
  ('police',    'Police Station', 2260, 2476),
  ('casino',    'Casino',         770,  2320),
  ('promenade', 'Promenade',      2975, 2060);

-- Creates a point of interest when p_id is null, otherwise edits that marker.
create function public.exco_save_marker(
  p_pin text, p_id uuid, p_name text, p_blurb text, p_image text, p_x real, p_y real
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform _check_pin(p_pin);
  if btrim(coalesce(p_name, '')) = '' then raise exception 'Name cannot be empty'; end if;
  if p_id is null then
    insert into map_markers (name, blurb, image, x, y)
    values (btrim(p_name), coalesce(p_blurb, ''), nullif(btrim(p_image), ''), p_x, p_y)
    returning id into v;
  else
    update map_markers
    set name = btrim(p_name), blurb = coalesce(p_blurb, ''), image = nullif(btrim(p_image), ''), x = p_x, y = p_y
    where id = p_id
    returning id into v;
    if v is null then raise exception 'Marker not found'; end if;
  end if;
  return v;
end $$;

create function public.exco_delete_marker(p_pin text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  if exists (select 1 from map_markers where id = p_id and place is not null) then
    raise exception 'Game locations can be moved but not deleted';
  end if;
  delete from map_markers where id = p_id;
end $$;
