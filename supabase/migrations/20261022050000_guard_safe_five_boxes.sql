-- The guard's safe now has five two-digit boxes. A six-box code set earlier no longer fits, so it is cleared.

alter table public.secrets drop constraint secrets_guard_safe_code_check;
update public.secrets set guard_safe_code = null where id = 1 and guard_safe_code !~ '^[0-9]{10}$';
alter table public.secrets add constraint secrets_guard_safe_code_check check (guard_safe_code ~ '^[0-9]{10}$');

create or replace function public.exco_set_guard_safe(p_pin text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _check_pin(p_pin);
  if p_code is not null and p_code !~ '^[0-9]{10}$' then
    raise exception 'The code is five two-digit numbers';
  end if;
  update secrets set guard_safe_code = p_code where id = 1;
end $$;
