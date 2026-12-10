-- Clickwrap acceptance of the Terms/Privacy Policy, and AI-content labels on lessons
alter table public.profiles
  add column if not exists terms_version text,
  add column if not exists terms_accepted_at timestamptz;
alter table public.lessons
  add column if not exists ai_generated boolean not null default false;

-- self sign-up records the terms the person accepted on the registration form
create or replace function private.handle_self_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pub uuid;
begin
  if coalesce(new.raw_user_meta_data ->> 'self_signup', '') <> 'true' then return new; end if;
  select id into pub from public.tenants where slug = 'individual-learners';
  insert into public.profiles (id, email, role, first_name, last_name, status, terms_version, terms_accepted_at)
  values (new.id, new.email, 'student',
          left(new.raw_user_meta_data ->> 'first_name', 80), left(new.raw_user_meta_data ->> 'last_name', 80), 'active',
          left(new.raw_user_meta_data ->> 'terms_version', 20),
          case when new.raw_user_meta_data ->> 'terms_version' is not null then now() end)
  on conflict (id) do nothing;
  if pub is not null then
    insert into public.student_tenants (user_id, tenant_id) values (new.id, pub) on conflict do nothing;
  end if;
  return new;
end $$;
