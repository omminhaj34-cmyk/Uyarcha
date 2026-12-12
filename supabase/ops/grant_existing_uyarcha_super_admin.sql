-- Run against the verified Uyarcha production project after approval.
-- This targets the existing confirmed legacy administrator only.
do $$
declare
  account_id uuid;
  confirmed_at timestamptz;
begin
  select u.id, u.email_confirmed_at
    into strict account_id, confirmed_at
    from auth.users u
    where lower(u.email) = 'uyarchatech@gmail.com'
    for key share;

  if confirmed_at is null then
    raise exception 'The existing administrator email must be confirmed';
  end if;

  perform 1 from public.profiles as p where p.id = account_id and p.role = 'admin' for update;
  if not found then
    raise exception 'The confirmed account must already have the legacy admin role';
  end if;

  update public.profiles
    set cms_role = 'super_admin'
    where id = account_id and cms_role is distinct from 'super_admin';
exception
  when no_data_found or too_many_rows then
    raise exception 'Expected exactly one existing Auth account for the Uyarcha administrator';
end;
$$;
