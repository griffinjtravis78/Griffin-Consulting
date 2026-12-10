-- Griffin Academy by Griffin Consulting: multi-tenant LMS schema
-- Every table has row-level security. Tenant isolation rules:
--   super_admin  : sees and manages everything
--   admin        : sees and manages only their own tenant (profiles.tenant_id)
--   student      : sees only tenants they are enrolled in (student_tenants), and only while
--                  that tenant's service_status is 'active'
-- Users are created only by the provision-user Edge Function (service role); there is no
-- client-side insert into profiles.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------- tables
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  street_address text, street_address_2 text, city text, state text, zip text,
  phone text, website text,
  training_contact_first_name text, training_contact_last_name text,
  training_contact_email text, training_contact_phone text,
  technical_contact_first_name text, technical_contact_last_name text,
  technical_contact_email text, technical_contact_phone text,
  issue_link text,
  logo_url text,
  service_status text not null default 'active' check (service_status in ('active','paused','terminated')),
  billing_method text not null default 'invoice'
    check (billing_method in ('invoice','prepaid','complimentary','stripe')),
  billing_notes text,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'student' check (role in ('student','admin','super_admin')),
  tenant_id uuid references public.tenants (id) on delete set null,  -- admins only
  unique_identifier text,
  first_name text, last_name text,
  department text, division text, phone text,
  status text not null default 'active' check (status in ('active','suspended','deactivated')),
  created_at timestamptz not null default now()
);
create index profiles_tenant_id_idx on public.profiles (tenant_id);
create index profiles_role_idx on public.profiles (role);

create table public.student_tenants (
  user_id uuid not null references public.profiles (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, tenant_id)
);
create index student_tenants_tenant_id_idx on public.student_tenants (tenant_id);

create table public.courses (
  id bigint generated always as identity primary key,
  tenant_id uuid references public.tenants (id) on delete cascade,  -- null = global catalog
  course_number text,
  title text not null,
  description text,
  category text,
  ceu_credits numeric(5,2) not null default 0 check (ceu_credits >= 0),
  thumbnail_url text,
  price_cents integer not null default 0 check (price_cents >= 0),   -- 0 = free
  catalog_visible boolean not null default false,                    -- listed in the public catalog
  stripe_price_id text,                                              -- set when Stripe is connected
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create index courses_tenant_id_idx on public.courses (tenant_id);

create table public.lessons (
  id bigint generated always as identity primary key,
  course_id bigint not null references public.courses (id) on delete cascade,
  lesson_number int not null default 1,
  title text not null,
  lesson_type text not null default 'text' check (lesson_type in ('text','video','pdf','scorm','html')),
  content_url text,
  captions_url text,        -- WebVTT captions for video lessons (Section 508)
  body text,                -- reading text, or the transcript shown under a video
  created_at timestamptz not null default now()
);
create index lessons_course_id_idx on public.lessons (course_id, lesson_number);

create table public.lesson_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id bigint not null references public.lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index lesson_progress_lesson_id_idx on public.lesson_progress (lesson_id);

create table public.student_completions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id bigint not null references public.courses (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  status text not null default 'Completed / Verified',
  completed_at timestamptz not null default now(),
  unique (user_id, course_id, tenant_id)
);
create index student_completions_tenant_id_idx on public.student_completions (tenant_id);
create index student_completions_course_id_idx on public.student_completions (course_id);

-- personal access to a paid course: from a purchase, an override code, or an admin grant
create table public.course_enrollments (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  course_id bigint not null references public.courses (id) on delete cascade,
  source text not null check (source in ('purchase','code','grant')),
  access_code_id bigint,
  stripe_checkout_session_id text unique,
  amount_paid_cents integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, course_id)
);
create index course_enrollments_course_id_idx on public.course_enrollments (course_id);

-- invoices Griffin Consulting issues to organizations (managed outside Stripe)
create table public.invoices (
  id bigint generated always as identity primary key,
  invoice_number text not null unique,
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  description text,
  line_items jsonb not null default '[]'::jsonb,   -- [{description, quantity, unit_cents}]
  amount_cents integer not null default 0 check (amount_cents >= 0),
  status text not null default 'draft' check (status in ('draft','sent','paid','void')),
  issued_on date,
  due_on date,
  paid_on date,
  payment_method text,
  notes text,
  created_at timestamptz not null default now()
);
create index invoices_tenant_id_idx on public.invoices (tenant_id);

-- an organization bought a course for all of its people
create table public.tenant_course_access (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  course_id bigint not null references public.courses (id) on delete cascade,
  note text,
  invoice_id bigint references public.invoices (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, course_id)
);
create index tenant_course_access_course_id_idx on public.tenant_course_access (course_id);
create index tenant_course_access_invoice_idx on public.tenant_course_access (invoice_id);

-- SCORM runtime state per learner and lesson (resume data, score, status)
create table public.scorm_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id bigint not null references public.lessons (id) on delete cascade,
  cmi jsonb not null default '{}'::jsonb,
  lesson_status text,
  score numeric,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index scorm_attempts_lesson_idx on public.scorm_attempts (lesson_id);

-- override codes: unlock a course, a category (bundle) or every paid course, free of charge
create table public.access_codes (
  id bigint generated always as identity primary key,
  code text not null unique check (code ~ '^[A-Z0-9-]{4,40}$'),
  description text,
  course_id bigint references public.courses (id) on delete cascade,  -- one course, or
  category text,                                                     -- a whole bundle, or both null = all paid courses
  max_uses integer check (max_uses is null or max_uses > 0),
  uses integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.course_enrollments
  add constraint course_enrollments_code_fk foreign key (access_code_id) references public.access_codes (id) on delete set null;
create index course_enrollments_code_idx on public.course_enrollments (access_code_id);

create table public.code_redemptions (
  access_code_id bigint not null references public.access_codes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (access_code_id, user_id)
);
create index code_redemptions_user_idx on public.code_redemptions (user_id);

-- ---------------------------------------------------------------- helpers (private, security definer)
create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.status = 'active';
$$;

create or replace function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.my_role()) = 'super_admin', false);
$$;

-- tenant the caller administers (null unless an active admin)
create or replace function private.admin_tenant_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.tenant_id from public.profiles p
  where p.id = (select auth.uid()) and p.role = 'admin' and p.status = 'active';
$$;

-- active tenants the caller is enrolled in as a student
create or replace function private.student_tenant_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select st.tenant_id from public.student_tenants st
  join public.tenants t on t.id = st.tenant_id and t.service_status = 'active'
  join public.profiles p on p.id = st.user_id and p.status = 'active'
  where st.user_id = (select auth.uid());
$$;

-- can the caller manage this user (super, or admin of a tenant the user belongs to)
create or replace function private.can_manage_user(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select private.is_super_admin())
    or exists (
      select 1 from public.profiles p
      where p.id = target and p.role = 'student'
        and exists (select 1 from public.student_tenants st
                    where st.user_id = p.id and st.tenant_id = (select private.admin_tenant_id()))
    );
$$;

-- is this user a student enrolled in the caller's admin tenant
create or replace function private.in_my_admin_tenant(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.student_tenants st
                 where st.user_id = target and st.tenant_id = (select private.admin_tenant_id()));
$$;

create or replace function private.is_student(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = target and p.role = 'student');
$$;

-- has the caller finished every lesson in the course
create or replace function private.all_lessons_done(cid bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.lessons l
    where l.course_id = cid
      and not exists (select 1 from public.lesson_progress lp
                      where lp.lesson_id = l.id and lp.user_id = (select auth.uid()))
  );
$$;

-- may the caller open this course's lessons
create or replace function private.has_course_access(cid bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.courses c
    where c.id = cid and (
      c.price_cents = 0
      or (select private.is_super_admin())
      or (select private.admin_tenant_id()) is not null
      or c.tenant_id in (select private.student_tenant_ids())
      or exists (select 1 from public.course_enrollments e where e.course_id = c.id and e.user_id = (select auth.uid()))
      or exists (select 1 from public.tenant_course_access a
                 where a.course_id = c.id and a.tenant_id in (select private.student_tenant_ids()))
    )
  );
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.tenants enable row level security;
alter table public.profiles enable row level security;
alter table public.student_tenants enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.student_completions enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.tenant_course_access enable row level security;
alter table public.access_codes enable row level security;
alter table public.code_redemptions enable row level security;
alter table public.invoices enable row level security;
alter table public.scorm_attempts enable row level security;

revoke all on all tables in schema public from anon;

-- tenants
create policy tenants_select on public.tenants for select to authenticated using (
  (select private.is_super_admin())
  or id = (select private.admin_tenant_id())
  or id in (select private.student_tenant_ids())
);
create policy tenants_write on public.tenants for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));
-- tenant admins may edit their own organization profile, but not its service status
create policy tenants_admin_update on public.tenants for update to authenticated
  using (id = (select private.admin_tenant_id())) with check (id = (select private.admin_tenant_id()));

-- profiles
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (select private.is_super_admin())
  or (tenant_id is not null and tenant_id = (select private.admin_tenant_id()))
  or (select private.in_my_admin_tenant(id))
);
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select private.can_manage_user(id)))
  with check (id = (select auth.uid()) or (select private.can_manage_user(id)));

-- column guard: students edit only contact fields; only super admins change role/tenant
create or replace function private.guard_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return new; end if;  -- service role / SQL editor
  if not (select private.is_super_admin()) then
    if new.role is distinct from old.role or new.tenant_id is distinct from old.tenant_id then
      raise exception 'Only a super admin can change role or tenant';
    end if;
    if not (select private.can_manage_user(old.id)) then
      if new.email is distinct from old.email or new.first_name is distinct from old.first_name
         or new.last_name is distinct from old.last_name
         or new.unique_identifier is distinct from old.unique_identifier
         or new.status is distinct from old.status then
        raise exception 'These profile fields are managed by your administrator';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile_update();

-- tenant admins cannot pause/terminate their own tenant
create or replace function private.guard_tenant_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not (select private.is_super_admin())
     and (new.service_status is distinct from old.service_status or new.slug is distinct from old.slug) then
    raise exception 'Only a super admin can change service status or slug';
  end if;
  return new;
end $$;
create trigger tenants_guard before update on public.tenants
  for each row execute function private.guard_tenant_update();

-- student_tenants
create policy st_select on public.student_tenants for select to authenticated using (
  user_id = (select auth.uid())
  or (select private.is_super_admin())
  or tenant_id = (select private.admin_tenant_id())
);
-- enrollment changes go through the provision-user Edge Function (or a super admin)
create policy st_insert on public.student_tenants for insert to authenticated with check (
  (select private.is_super_admin())
);
create policy st_delete on public.student_tenants for delete to authenticated using (
  (select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id())
);

-- courses
create policy courses_select on public.courses for select to authenticated using (
  (select private.is_super_admin())
  or tenant_id is null and ((select private.admin_tenant_id()) is not null)
  or tenant_id = (select private.admin_tenant_id())
  or (archived = false and (tenant_id is null or tenant_id in (select private.student_tenant_ids()))
      and exists (select 1 from private.student_tenant_ids()))
);
create policy courses_insert on public.courses for insert to authenticated with check (
  (select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id())
);
create policy courses_update on public.courses for update to authenticated
  using ((select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id()))
  with check ((select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id()));
create policy courses_delete on public.courses for delete to authenticated
  using ((select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id()));

-- lessons follow their course
create policy lessons_select on public.lessons for select to authenticated using (
  exists (select 1 from public.courses c where c.id = course_id)
  and (select private.has_course_access(course_id))
);
create policy lessons_write on public.lessons for all to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
                 and ((select private.is_super_admin()) or c.tenant_id = (select private.admin_tenant_id()))))
  with check (exists (select 1 from public.courses c where c.id = course_id
                 and ((select private.is_super_admin()) or c.tenant_id = (select private.admin_tenant_id()))));

-- lesson progress: own rows only
create policy lp_select on public.lesson_progress for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));
create policy lp_insert on public.lesson_progress for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.lessons l where l.id = lesson_id)
);
create policy lp_delete on public.lesson_progress for delete to authenticated
  using (user_id = (select auth.uid()));

-- completions: students record their own, only after every lesson is done
create policy sc_select on public.student_completions for select to authenticated using (
  user_id = (select auth.uid())
  or (select private.is_super_admin())
  or tenant_id = (select private.admin_tenant_id())
);
create policy sc_insert on public.student_completions for insert to authenticated with check (
  user_id = (select auth.uid())
  and tenant_id in (select private.student_tenant_ids())
  and exists (select 1 from public.courses c where c.id = course_id
              and c.archived = false and (c.tenant_id is null or c.tenant_id = student_completions.tenant_id))
  and (select private.has_course_access(course_id))
  and (select private.all_lessons_done(course_id))
);
create policy sc_delete on public.student_completions for delete to authenticated using (
  (select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id())
);

-- public catalog (signed out visitors and every signed-in user)
create policy courses_catalog on public.courses for select to anon, authenticated using (
  catalog_visible and not archived and tenant_id is null
);

-- enrollments: learners see their own; admins see their tenant's people; only super admins
-- grant by hand. Purchases are written by the Stripe webhook (service role), codes by redeem_access_code().
create policy ce_select on public.course_enrollments for select to authenticated using (
  user_id = (select auth.uid()) or (select private.is_super_admin())
  or (select private.can_manage_user(user_id))
);
create policy ce_super on public.course_enrollments for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

create policy tca_select on public.tenant_course_access for select to authenticated using (
  (select private.is_super_admin()) or tenant_id = (select private.admin_tenant_id())
  or tenant_id in (select private.student_tenant_ids())
);
create policy tca_super on public.tenant_course_access for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

create policy codes_super on public.access_codes for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));
create policy redemptions_select on public.code_redemptions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));

create policy invoices_select on public.invoices for select to authenticated using (
  (select private.is_super_admin()) or (tenant_id = (select private.admin_tenant_id()) and status <> 'draft')
);
create policy invoices_super on public.invoices for all to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

create policy scorm_own on public.scorm_attempts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select private.has_course_access((select l.course_id from public.lessons l where l.id = lesson_id))));
create policy scorm_admin_read on public.scorm_attempts for select to authenticated
  using ((select private.is_super_admin()) or (select private.can_manage_user(user_id)));

-- next invoice number, e.g. GA-2027-0004
create or replace function public.next_invoice_number() returns text
language sql security definer set search_path = '' as $$
  select 'GA-' || to_char(now(), 'YYYY') || '-' || lpad((count(*) + 1)::text, 4, '0')
  from public.invoices where invoice_number like 'GA-' || to_char(now(), 'YYYY') || '-%';
$$;
revoke execute on function public.next_invoice_number() from public, anon;
grant execute on function public.next_invoice_number() to authenticated;

-- redeem an override code: grants free access to the courses it covers
create or replace function public.redeem_access_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  ac public.access_codes;
  granted int := 0;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from public.profiles where id = uid and status = 'active') then
    raise exception 'Account is not active';
  end if;
  select * into ac from public.access_codes
   where code = upper(trim(p_code)) and active for update;
  if not found then raise exception 'That code is not valid'; end if;
  if ac.expires_at is not null and ac.expires_at < now() then raise exception 'That code has expired'; end if;
  if exists (select 1 from public.code_redemptions where access_code_id = ac.id and user_id = uid) then
    raise exception 'You have already used this code';
  end if;
  if ac.max_uses is not null and ac.uses >= ac.max_uses then raise exception 'That code has been fully used'; end if;

  with targets as (
    select c.id from public.courses c
    where not c.archived and c.price_cents > 0
      and (ac.course_id is null or c.id = ac.course_id)
      and (ac.category is null or c.category = ac.category)
      and (ac.course_id is not null or c.tenant_id is null)
  ), ins as (
    insert into public.course_enrollments (user_id, course_id, source, access_code_id)
    select uid, t.id, 'code', ac.id from targets t
    on conflict (user_id, course_id) do nothing
    returning 1
  ) select count(*) into granted from ins;

  insert into public.code_redemptions (access_code_id, user_id) values (ac.id, uid);
  update public.access_codes set uses = uses + 1 where id = ac.id;
  return jsonb_build_object('granted', granted, 'description', ac.description);
end $$;
revoke execute on function public.redeem_access_code(text) from public, anon;
grant execute on function public.redeem_access_code(text) to authenticated;

-- self sign-up from the public catalog: becomes a student of the Individual Learners tenant
create or replace function private.handle_self_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pub uuid;
begin
  if coalesce(new.raw_user_meta_data ->> 'self_signup', '') <> 'true' then return new; end if;
  select id into pub from public.tenants where slug = 'individual-learners';
  insert into public.profiles (id, email, role, first_name, last_name, status)
  values (new.id, new.email, 'student',
          left(new.raw_user_meta_data ->> 'first_name', 80), left(new.raw_user_meta_data ->> 'last_name', 80), 'active')
  on conflict (id) do nothing;
  if pub is not null then
    insert into public.student_tenants (user_id, tenant_id) values (new.id, pub) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger on_auth_user_self_signup after insert on auth.users
  for each row execute function private.handle_self_signup();

insert into public.tenants (name, slug, city, state, website)
values ('Individual Learners', 'individual-learners', 'Jefferson City', 'MO', 'https://griffinconsult.solutions')
on conflict (slug) do nothing;

-- ---------------------------------------------------------------- privileges
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select (id, tenant_id, course_number, title, description, category, ceu_credits, thumbnail_url,
              price_cents, catalog_visible, archived, created_at) on public.courses to anon;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public) values ('lms-content', 'lms-content', true)
on conflict (id) do nothing;

-- public read is served by the public bucket URL; writes are admins only, inside their tenant folder
create policy lms_content_write on storage.objects for insert to authenticated with check (
  bucket_id = 'lms-content' and (
    (select private.is_super_admin())
    or (storage.foldername(name))[1] = (select private.admin_tenant_id())::text
  )
);
create policy lms_content_modify on storage.objects for update to authenticated using (
  bucket_id = 'lms-content' and (
    (select private.is_super_admin())
    or (storage.foldername(name))[1] = (select private.admin_tenant_id())::text
  )
);
create policy lms_content_delete on storage.objects for delete to authenticated using (
  bucket_id = 'lms-content' and (
    (select private.is_super_admin())
    or (storage.foldername(name))[1] = (select private.admin_tenant_id())::text
  )
);
-- uploads with upsert need to read existing objects
create policy lms_content_read_admin on storage.objects for select to authenticated using (
  bucket_id = 'lms-content' and (
    (select private.is_super_admin())
    or (storage.foldername(name))[1] = (select private.admin_tenant_id())::text
  )
);

-- runs with the caller's rights: only super admins can read invoices, so only they get a real count
alter function public.next_invoice_number() security invoker;
