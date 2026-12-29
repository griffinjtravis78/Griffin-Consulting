-- Griffin Consulting Workspace: CRM schema
-- Lives beside Griffin Academy in the same Supabase project. Only adds objects named crm_*;
-- it changes no Academy table, policy or function.
--
-- Access: only people listed in public.crm_staff (and whose Academy profile is active) can read or
-- write anything here. Being a learner or an organization admin in the Academy gives no access.

-- ---------------------------------------------------------------- staff
create table public.crm_staff (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text not null,
  name text not null,
  active boolean not null default true,   -- access is switched off, not deleted, so history keeps its names
  created_at timestamptz not null default now()
);

create function private.is_crm_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crm_staff s join public.profiles p on p.id = s.user_id
                 where s.user_id = (select auth.uid()) and s.active and p.status = 'active')
$$;

-- ---------------------------------------------------------------- records
create domain public.crm_status as text check (value in
  ('New','Attempted','Contacted','Qualified','Proposal Sent','Negotiating','Customer','Nurture','Lost','Past Customer'));

create table public.crm_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  street text, city text, state text, zip text,
  phone text, fax text, website text, email text,
  image text check (image is null or (image ~ '^data:image/(jpeg|png|webp);base64,' and length(image) < 200000)),
  status public.crm_status not null default 'New',
  lost_reason text,
  owner uuid references public.crm_staff (user_id) on delete set null,
  source text, tags text[] not null default '{}',
  follow_up date, follow_up_note text,
  do_not_contact boolean not null default false,
  archived boolean not null default false,
  last_contact_at timestamptz, last_contact_by uuid, last_contact_type text, last_contact_dir text,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid
);

create table public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (btrim(first_name) <> ''), last_name text, position text,
  office_phone text, company_mobile text, personal_mobile text, company_fax text,
  company_email text, personal_email text,
  preferred_method text,
  text_consent boolean not null default false, text_consent_note text,
  image text check (image is null or (image ~ '^data:image/(jpeg|png|webp);base64,' and length(image) < 200000)),
  status public.crm_status not null default 'New',
  lost_reason text,
  owner uuid references public.crm_staff (user_id) on delete set null,
  source text, tags text[] not null default '{}',
  follow_up date, follow_up_note text,
  do_not_contact boolean not null default false,
  archived boolean not null default false,
  last_contact_at timestamptz, last_contact_by uuid, last_contact_type text, last_contact_dir text,
  created_at timestamptz not null default now(), created_by uuid,
  updated_at timestamptz not null default now(), updated_by uuid
);

-- a person can belong to several companies; detaching sets ended_on and keeps the history
create table public.crm_affiliations (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.crm_contacts (id) on delete cascade,
  company_id uuid not null references public.crm_companies (id) on delete cascade,
  title text,
  started_on date not null default current_date,
  ended_on date,
  created_at timestamptz not null default now(), created_by uuid
);
create unique index crm_affiliations_open on public.crm_affiliations (contact_id, company_id) where ended_on is null;
create index crm_affiliations_company on public.crm_affiliations (company_id);

-- one timeline: comments, calls, emails, texts, faxes, meetings, status and link changes
create table public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('comment','call','email','text','fax','meeting','status','link')),
  direction text check (direction in ('in','out')),
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete cascade,
  subject text, body text check (length(body) <= 60000),
  counterpart text,               -- the address or number on the other side
  file_path text, file_name text, -- in the private crm-files bucket
  message_id text unique,         -- email Message-ID, so a message seen in both mailboxes is stored once
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(), created_by uuid,
  edited_at timestamptz,
  check (contact_id is not null or company_id is not null)
);
create index crm_activities_contact on public.crm_activities (contact_id, occurred_at desc);
create index crm_activities_company on public.crm_activities (company_id, occurred_at desc);
create index crm_activities_recent on public.crm_activities (occurred_at desc);

-- emails written in the Workspace, waiting for the sender's Gmail script to send them
create table public.crm_outbox (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null default auth.uid() references public.crm_staff (user_id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete cascade,
  to_email text not null check (to_email ~ '^[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+$'),
  subject text not null, body text not null check (length(body) <= 60000),
  status text not null default 'queued' check (status in ('queued','sending','sent','error')),
  error text,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index crm_outbox_open on public.crm_outbox (sender) where status <> 'sent';

-- website contact form submissions picked up from email
create table public.crm_web_leads (
  id uuid primary key default gen_random_uuid(),
  message_id text not null unique,
  subject text, raw text, fields jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new','converted','dismissed'))
);

-- one connected Gmail per staff member; only a hash of its key is stored
create table public.crm_mailboxes (
  user_id uuid primary key references public.crm_staff (user_id) on delete cascade,
  key_hash text not null,
  created_at timestamptz not null default now(),
  last_sync timestamptz
);

-- who changed what
create table public.crm_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), by_user uuid,
  table_name text not null, record_id uuid not null,
  changes jsonb not null
);
create index crm_audit_record on public.crm_audit (record_id, at desc);

-- ---------------------------------------------------------------- triggers
create function private.crm_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb; n jsonb; d jsonb;
  quiet text[] := array['last_contact_at','last_contact_by','last_contact_type','last_contact_dir','updated_at','updated_by'];
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.created_by := auth.uid(); new.updated_at := now(); new.updated_by := auth.uid();
    new.last_contact_at := null; new.last_contact_by := null; new.last_contact_type := null; new.last_contact_dir := null;
    return new;
  end if;
  new.created_at := old.created_at; new.created_by := old.created_by;
  -- last contact is filled in from the timeline (nested trigger), never typed by hand
  if pg_trigger_depth() < 2 then
    new.last_contact_at := old.last_contact_at; new.last_contact_by := old.last_contact_by;
    new.last_contact_type := old.last_contact_type; new.last_contact_dir := old.last_contact_dir;
  end if;
  o := to_jsonb(old) - quiet; n := to_jsonb(new) - quiet;
  if o = n then new.updated_at := old.updated_at; new.updated_by := old.updated_by; return new; end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  select jsonb_object_agg(e.key, case when e.key = 'image' then '["(image)","(changed)"]'::jsonb
           else jsonb_build_array(o -> e.key, e.value) end)
    into d from jsonb_each(n) e where e.value is distinct from o -> e.key;
  insert into public.crm_audit (by_user, table_name, record_id, changes) values (auth.uid(), tg_table_name, new.id, d);
  return new;
end $$;
create trigger crm_companies_stamp before insert or update on public.crm_companies for each row execute function private.crm_stamp();
create trigger crm_contacts_stamp before insert or update on public.crm_contacts for each row execute function private.crm_stamp();

create function private.crm_status_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.crm_activities (type, subject, body, contact_id, company_id, created_by)
    values ('status', old.status || ' → ' || new.status, case when new.status = 'Lost' then new.lost_reason end,
      case when tg_table_name = 'crm_contacts' then new.id end,
      case when tg_table_name = 'crm_companies' then new.id end, auth.uid());
  end if;
  return null;
end $$;
create trigger crm_companies_status after update on public.crm_companies for each row execute function private.crm_status_change();
create trigger crm_contacts_status after update on public.crm_contacts for each row execute function private.crm_status_change();

create function private.crm_affiliation_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text; co text;
begin
  select btrim(first_name || ' ' || coalesce(last_name, '')) into who from public.crm_contacts where id = new.contact_id;
  select name into co from public.crm_companies where id = new.company_id;
  if tg_op = 'INSERT' and new.ended_on is null then
    insert into public.crm_activities (type, subject, contact_id, company_id, created_by)
    values ('link', who || ' attached to ' || co, new.contact_id, new.company_id, auth.uid());
  elsif tg_op = 'UPDATE' and old.ended_on is null and new.ended_on is not null then
    insert into public.crm_activities (type, subject, contact_id, company_id, created_by)
    values ('link', who || ' detached from ' || co, new.contact_id, new.company_id, auth.uid());
  end if;
  return null;
end $$;
create trigger crm_affiliations_log after insert or update on public.crm_affiliations for each row execute function private.crm_affiliation_log();
create function private.crm_affiliation_stamp() returns trigger
language plpgsql set search_path = '' as $$ begin new.created_by := auth.uid(); new.created_at := now(); return new; end $$;
create trigger crm_affiliations_stamp before insert on public.crm_affiliations for each row execute function private.crm_affiliation_stamp();

create function private.crm_activity_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now(); new.edited_at := null;
    -- people always write as themselves; only the email sync (no signed-in user) may name someone
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    if new.occurred_at > now() then new.occurred_at := now(); end if;
  elsif new.body is distinct from old.body or new.subject is distinct from old.subject then
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger crm_activities_stamp before insert or update on public.crm_activities for each row execute function private.crm_activity_stamp();

create function private.crm_touch_contacted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.type in ('call','email','text','fax','meeting') then
    update public.crm_contacts set last_contact_at = new.occurred_at, last_contact_by = new.created_by,
      last_contact_type = new.type, last_contact_dir = new.direction
      where id = new.contact_id and (last_contact_at is null or last_contact_at <= new.occurred_at);
    update public.crm_companies set last_contact_at = new.occurred_at, last_contact_by = new.created_by,
      last_contact_type = new.type, last_contact_dir = new.direction
      where id = new.company_id and (last_contact_at is null or last_contact_at <= new.occurred_at);
  end if;
  return null;
end $$;
create trigger crm_activities_touch after insert on public.crm_activities for each row execute function private.crm_touch_contacted();

create function private.crm_outbox_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.sender := auth.uid(); new.status := 'queued'; new.error := null; new.sent_at := null; new.created_at := now();
  if exists (select 1 from public.crm_contacts where id = new.contact_id and do_not_contact)
     or exists (select 1 from public.crm_companies where id = new.company_id and do_not_contact) then
    raise exception 'This record is marked Do not contact.';
  end if;
  if not exists (select 1 from public.crm_mailboxes where user_id = auth.uid()) then
    raise exception 'Connect your Gmail in Settings before sending from the Workspace.';
  end if;
  return new;
end $$;
create trigger crm_outbox_check before insert on public.crm_outbox for each row execute function private.crm_outbox_check();

-- ---------------------------------------------------------------- functions the Workspace calls
create function public.crm_add_staff(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.profiles;
begin
  if not private.is_super_admin() then raise exception 'Only a super admin can add staff.'; end if;
  select * into p from public.profiles where lower(email) = lower(btrim(p_email)) and status = 'active';
  if p.id is null then raise exception 'No active Griffin Academy account uses that email. Create one in the Console first.'; end if;
  insert into public.crm_staff (user_id, email, name)
  values (p.id, lower(p.email), coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email))
  on conflict (user_id) do update set active = true;
end $$;

create function public.crm_remove_staff(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_super_admin() then raise exception 'Only a super admin can remove staff.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot remove your own access.'; end if;
  update public.crm_staff set active = false where user_id = p_user;
  delete from public.crm_mailboxes where user_id = p_user;
end $$;

-- makes (or replaces) the signed-in person's mailbox key; the key itself is shown once and never stored
create function public.crm_new_mailbox_key() returns text
language plpgsql security definer set search_path = '' as $$
declare k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_crm_staff() then raise exception 'Staff only.'; end if;
  insert into public.crm_mailboxes (user_id, key_hash) values (auth.uid(), encode(sha256(convert_to(k, 'UTF8')), 'hex'))
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_sync = null;
  return k;
end $$;

-- ---------------------------------------------------------------- functions the Gmail script calls
-- Called with the public API key plus a mailbox key. Without a valid mailbox key they do nothing.
create function private.crm_mailbox(p_key text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid;
begin
  select m.user_id into u from public.crm_mailboxes m join public.profiles p on p.id = m.user_id and p.status = 'active'
   join public.crm_staff s on s.user_id = m.user_id and s.active
   where m.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if u is null then raise exception 'Invalid mailbox key.'; end if;
  return u;
end $$;

create function public.crm_sync_pull(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.crm_mailbox(p_key); last timestamptz; mail jsonb; addr jsonb; fresh jsonb;
begin
  select last_sync into last from public.crm_mailboxes where user_id = u;
  with a as (
    select lower(btrim(e)) as e, max(c.updated_at) as at from public.crm_contacts c, unnest(array[c.company_email, c.personal_email]) e
      where not c.archived group by 1
    union all select lower(btrim(email)), updated_at from public.crm_companies where not archived
  ), b as (select e, max(at) as at from a where e ~ '^[^@\s"(){}]+@[^@\s"(){}]+$'
      and e not in (select lower(email) from public.crm_staff) group by e)
  select coalesce(jsonb_agg(e), '[]'), coalesce(jsonb_agg(e) filter (where last is null or at > last), '[]') into addr, fresh from b;
  -- claimed before sending, so a crash can never send the same email twice
  with q as (update public.crm_outbox set status = 'sending' where sender = u and status = 'queued'
             returning id, to_email, subject, body)
  select coalesce(jsonb_agg(to_jsonb(q)), '[]') into mail from q;
  return jsonb_build_object('addresses', addr, 'new_addresses', fresh, 'outbox', mail,
    'staff', (select jsonb_agg(lower(email)) from public.crm_staff), 'last_sync', last);
end $$;

create function public.crm_sync_push(p_key text, p_messages jsonb default '[]', p_sent jsonb default '[]',
  p_leads jsonb default '[]', p_done timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.crm_mailbox(p_key); m jsonb; c uuid; co uuid; hit text; who uuid; n int := 0; added int := 0; ox public.crm_outbox;
begin
  if jsonb_array_length(p_messages) > 200 then raise exception 'Too many messages in one call.'; end if;
  for m in select * from jsonb_array_elements(p_sent) loop
    update public.crm_outbox set status = case when m ->> 'error' is null then 'sent' else 'error' end,
      error = left(m ->> 'error', 500), sent_at = case when m ->> 'error' is null then now() end
      where id = (m ->> 'id')::uuid and sender = u and status = 'sending' returning * into ox;
    if found and ox.status = 'sent' then
      insert into public.crm_activities (type, direction, contact_id, company_id, subject, body, counterpart, message_id, occurred_at, created_by)
      values ('email', 'out', ox.contact_id, ox.company_id, ox.subject, ox.body, ox.to_email,
              coalesce(m ->> 'message_id', 'outbox-' || ox.id), now(), u) on conflict (message_id) do nothing;
    end if;
  end loop;
  for m in select * from jsonb_array_elements(p_messages) loop
    c := null; co := null; hit := null;
    if m ->> 'type' = 'text' then
      hit := right(regexp_replace(m ->> 'phone', '\D', '', 'g'), 10);
      continue when length(hit) < 10;
      select k.id into c from public.crm_contacts k where not k.archived and hit in (
        right(regexp_replace(k.company_mobile, '\D', '', 'g'), 10), right(regexp_replace(k.personal_mobile, '\D', '', 'g'), 10),
        right(regexp_replace(k.office_phone, '\D', '', 'g'), 10)) order by k.updated_at desc limit 1;
      if c is null then select k.id into co from public.crm_companies k where not k.archived
        and right(regexp_replace(k.phone, '\D', '', 'g'), 10) = hit limit 1; end if;
    else
      select k.id, a.e into c, hit from jsonb_array_elements_text(m -> 'addresses') with ordinality a(e, i)
        join public.crm_contacts k on lower(a.e) in (lower(btrim(k.company_email)), lower(btrim(k.personal_email)))
        where not k.archived order by a.i limit 1;
      if c is null then select k.id, a.e into co, hit from jsonb_array_elements_text(m -> 'addresses') with ordinality a(e, i)
        join public.crm_companies k on lower(a.e) = lower(btrim(k.email)) where not k.archived order by a.i limit 1; end if;
    end if;
    continue when c is null and co is null;
    if c is not null then
      select f.company_id into co from public.crm_affiliations f where f.contact_id = c and f.ended_on is null
        order by f.created_at desc limit 1;
    end if;
    -- an email imported by hand carries its Gmail id until the script supplies the real Message-ID
    update public.crm_activities set message_id = m ->> 'message_id' where message_id = 'gmail-' || (m ->> 'gmail_id')
      and not exists (select 1 from public.crm_activities x where x.message_id = m ->> 'message_id');
    who := null;
    if m ->> 'direction' = 'out' then select user_id into who from public.crm_staff where lower(email) = lower(m ->> 'from'); end if;
    insert into public.crm_activities (type, direction, contact_id, company_id, subject, body, counterpart, message_id, occurred_at, created_by)
    values (case when m ->> 'type' = 'text' then 'text' else 'email' end, case when m ->> 'direction' = 'out' then 'out' else 'in' end,
      c, co, left(m ->> 'subject', 500), left(m ->> 'body', 20000), hit, m ->> 'message_id', (m ->> 'at')::timestamptz, coalesce(who, u))
    on conflict (message_id) do nothing;
    get diagnostics n = row_count; added := added + n;
  end loop;
  for m in select * from jsonb_array_elements(p_leads) loop
    insert into public.crm_web_leads (message_id, subject, raw, fields, received_at)
    values (m ->> 'message_id', left(m ->> 'subject', 500), left(m ->> 'raw', 20000), coalesce(m -> 'fields', '{}'), (m ->> 'at')::timestamptz)
    on conflict (message_id) do nothing;
  end loop;
  if p_done is not null then update public.crm_mailboxes set last_sync = least(p_done, now()) where user_id = u; end if;
  return jsonb_build_object('added', added);
end $$;

-- ---------------------------------------------------------------- permissions
do $$ declare t text; begin
  foreach t in array array['crm_staff','crm_companies','crm_contacts','crm_affiliations','crm_activities','crm_outbox','crm_web_leads','crm_mailboxes','crm_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_crm_staff()))', t || '_read', t);
  end loop;
end $$;
grant select on public.crm_staff, public.crm_companies, public.crm_contacts, public.crm_affiliations, public.crm_activities,
  public.crm_outbox, public.crm_web_leads, public.crm_audit to authenticated;
grant select (user_id, created_at, last_sync) on public.crm_mailboxes to authenticated;  -- never the key hash

grant insert, update on public.crm_companies, public.crm_contacts to authenticated;       -- archive, never delete
create policy crm_companies_add on public.crm_companies for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_companies_edit on public.crm_companies for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));
create policy crm_contacts_add on public.crm_contacts for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_contacts_edit on public.crm_contacts for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

grant insert, update (title, started_on, ended_on) on public.crm_affiliations to authenticated;
create policy crm_affiliations_add on public.crm_affiliations for insert to authenticated with check ((select private.is_crm_staff()));
create policy crm_affiliations_edit on public.crm_affiliations for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

-- history is append-only; you can correct the wording of your own hand-written entries (marked "edited")
grant insert, update (subject, body) on public.crm_activities to authenticated;
create policy crm_activities_add on public.crm_activities for insert to authenticated
  with check ((select private.is_crm_staff()) and type not in ('status','link') and message_id is null);
create policy crm_activities_edit on public.crm_activities for update to authenticated
  using ((select private.is_crm_staff()) and created_by = (select auth.uid()) and type not in ('status','link') and message_id is null);

grant insert, delete on public.crm_outbox to authenticated;
create policy crm_outbox_add on public.crm_outbox for insert to authenticated with check ((select private.is_crm_staff()) and sender = (select auth.uid()));
create policy crm_outbox_cancel on public.crm_outbox for delete to authenticated
  using ((select private.is_crm_staff()) and sender = (select auth.uid()) 
    and (status in ('queued','error') or (status = 'sending' and created_at < now() - interval '1 hour')));

grant update (status) on public.crm_web_leads to authenticated;
create policy crm_web_leads_edit on public.crm_web_leads for update to authenticated using ((select private.is_crm_staff())) with check ((select private.is_crm_staff()));

-- the Academy Console lists staff, so a super admin can always see that one table
create policy crm_staff_console on public.crm_staff for select to authenticated using ((select private.is_super_admin()));
grant delete on public.crm_mailboxes to authenticated;
create policy crm_mailboxes_remove on public.crm_mailboxes for delete to authenticated using ((select private.is_crm_staff()) and user_id = (select auth.uid()));

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
revoke execute on function private.crm_mailbox(text) from authenticated;
revoke execute on function public.crm_add_staff(text), public.crm_remove_staff(uuid), public.crm_new_mailbox_key(), public.crm_sync_pull(text),
  public.crm_sync_push(text, jsonb, jsonb, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.crm_add_staff(text), public.crm_remove_staff(uuid), public.crm_new_mailbox_key() to authenticated;
grant execute on function public.crm_sync_pull(text), public.crm_sync_push(text, jsonb, jsonb, jsonb, timestamptz) to anon;

-- ---------------------------------------------------------------- private files (faxes, attachments)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crm-files', 'crm-files', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp','image/tiff'])
on conflict (id) do nothing;
create policy crm_files_read on storage.objects for select to authenticated using (bucket_id = 'crm-files' and (select private.is_crm_staff()));
create policy crm_files_add on storage.objects for insert to authenticated with check (bucket_id = 'crm-files' and (select private.is_crm_staff()));

-- ---------------------------------------------------------------- first staff members
insert into public.crm_staff (user_id, email, name)
select id, lower(email), btrim(concat_ws(' ', first_name, last_name)) from public.profiles
where lower(email) in (select v from (values ('__STAFF_1__'), ('__STAFF_2__')) s(v));
