-- Act 3 points: the finale's two votes now add to the group's total.
--
--   settings.finale_pts_one     revenant vote caught exactly 1 revenant
--   settings.finale_pts_two     revenant vote caught 2 (or more) revenants
--   settings.finale_pts_charon  location vote picked Charon's real location
--
-- Points are worked out in the client from finale_results, like room scores.

alter table public.settings
  add column finale_pts_one int not null default 0 check (finale_pts_one >= 0),
  add column finale_pts_two int not null default 0 check (finale_pts_two >= 0),
  add column finale_pts_charon int not null default 0 check (finale_pts_charon >= 0);

create function public.exco_set_finale_points(p_pin text, p_one int, p_two int, p_charon int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  update settings set finale_pts_one = p_one, finale_pts_two = p_two, finale_pts_charon = p_charon where id = 1;
end $$;
