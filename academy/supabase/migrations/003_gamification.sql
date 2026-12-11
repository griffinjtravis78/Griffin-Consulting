-- Griffin Academy: interactive lessons (knowledge checks, branching scenarios) and gamification
-- (XP, levels, badges, streaks, opt-in leaderboards). Scores are graded and points awarded on the
-- server so they can't be faked from the browser.

alter table public.lessons drop constraint if exists lessons_lesson_type_check;
alter table public.lessons add constraint lessons_lesson_type_check
  check (lesson_type in ('text','video','pdf','scorm','html','quiz','scenario'));
alter table public.lessons add column if not exists interactive jsonb;      -- what learners see
alter table public.lessons add column if not exists pass_score int not null default 80 check (pass_score between 0 and 100);
alter table public.tenants add column if not exists leaderboard_enabled boolean not null default false;

-- answer keys and authoring source: never readable by learners
create table public.lesson_answer_keys (
  lesson_id bigint primary key references public.lessons (id) on delete cascade,
  answer_key jsonb not null default '[]'::jsonb,   -- quiz: [{correct: <option index>, explain: text}]
  source text                                      -- the markup the author typed
);

create table public.quiz_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id bigint not null references public.lessons (id) on delete cascade,
  score int not null,
  passed boolean not null,
  answers jsonb not null,
  created_at timestamptz not null default now()
);
create index quiz_attempts_user_idx on public.quiz_attempts (user_id, lesson_id);
create index quiz_attempts_lesson_idx on public.quiz_attempts (lesson_id);

create table public.scenario_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id bigint not null references public.lessons (id) on delete cascade,
  path jsonb not null,
  points int not null,
  max_points int not null,
  ending text,
  created_at timestamptz not null default now()
);
create index scenario_runs_user_idx on public.scenario_runs (user_id, lesson_id);
create index scenario_runs_lesson_idx on public.scenario_runs (lesson_id);

create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null,          -- lesson | quiz | quiz_perfect | scenario | course
  ref text not null,             -- what it was for (lesson or course id)
  points int not null,
  created_at timestamptz not null default now(),
  unique (user_id, source, ref)
);
create index xp_events_user_idx on public.xp_events (user_id, created_at);

create table public.badges (
  code text primary key,
  name text not null,
  description text not null,
  sort int not null default 0
);
insert into public.badges (code, name, description, sort) values
  ('first_flight', 'First Flight', 'Completed your first lesson', 1),
  ('sharp_eyes', 'Eagle Eyes', 'Scored 100% on a knowledge check', 2),
  ('wise_choice', 'Lion Heart', 'Found the best path through a scenario', 3),
  ('course_finisher', 'Course Finisher', 'Completed a course', 4),
  ('bundle_master', 'Category Master', 'Completed every course in a category', 5),
  ('streak_3', 'On a Roll', 'Learned on 3 days in a row', 6),
  ('streak_7', 'Unstoppable', 'Learned on 7 days in a row', 7)
on conflict (code) do nothing;

create table public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge_code text not null references public.badges (code) on delete cascade,
  detail text,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_code)
);
create index user_badges_badge_idx on public.user_badges (badge_code);

alter table public.lesson_answer_keys enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.scenario_runs enable row level security;
alter table public.xp_events enable row level security;
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;

-- answer keys: only people who can edit the course
create policy keys_editors on public.lesson_answer_keys for all to authenticated
  using (exists (select 1 from public.lessons l join public.courses c on c.id = l.course_id
                 where l.id = lesson_id and ((select private.is_super_admin()) or c.tenant_id = (select private.admin_tenant_id()))))
  with check (exists (select 1 from public.lessons l join public.courses c on c.id = l.course_id
                 where l.id = lesson_id and ((select private.is_super_admin()) or c.tenant_id = (select private.admin_tenant_id()))));

-- results: your own, or people you manage. Writes only through the functions below.
create policy qa_read on public.quiz_attempts for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_manage_user(user_id)));
create policy sr_read on public.scenario_runs for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_manage_user(user_id)));
create policy xp_read on public.xp_events for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_manage_user(user_id)));
create policy ub_read on public.user_badges for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_manage_user(user_id)));
create policy badges_read on public.badges for select to authenticated using (true);

-- ---------------------------------------------------------------- awarding
create or replace function private.award(uid uuid, src text, refv text, pts int) returns void
language sql security definer set search_path = '' as $$
  insert into public.xp_events (user_id, source, ref, points) values (uid, src, refv, pts)
  on conflict (user_id, source, ref) do nothing;
$$;

create or replace function private.badge(uid uuid, code text, info text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.user_badges (user_id, badge_code, detail) values (uid, code, info)
  on conflict (user_id, badge_code) do nothing;
$$;

-- streak badges from distinct learning days (Central time)
create or replace function private.check_streaks(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare run int;
begin
  with days as (
    select distinct (created_at at time zone 'America/Chicago')::date d from public.xp_events where user_id = uid
  ), grp as (
    select d, d - (row_number() over (order by d))::int g from days
  )
  select max(c) into run from (select count(*) c from grp group by g) x;
  if run >= 3 then perform private.badge(uid, 'streak_3'); end if;
  if run >= 7 then perform private.badge(uid, 'streak_7'); end if;
end $$;

create or replace function private.on_lesson_progress() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.award(new.user_id, 'lesson', new.lesson_id::text, 10);
  perform private.badge(new.user_id, 'first_flight');
  perform private.check_streaks(new.user_id);
  return new;
end $$;
create trigger lesson_progress_xp after insert on public.lesson_progress
  for each row execute function private.on_lesson_progress();

create or replace function private.on_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cat text; c record;
begin
  perform private.award(new.user_id, 'course', new.course_id::text, 50);
  select title into c from public.courses where id = new.course_id;
  perform private.badge(new.user_id, 'course_finisher', c.title);
  select category into cat from public.courses where id = new.course_id and tenant_id is null;
  if cat is not null and not exists (
    select 1 from public.courses x
    where x.category = cat and not x.archived and x.tenant_id is null
      and not exists (select 1 from public.student_completions s where s.user_id = new.user_id and s.course_id = x.id)
  ) then
    perform private.badge(new.user_id, 'bundle_master', cat);
  end if;
  perform private.check_streaks(new.user_id);
  return new;
end $$;
create trigger completion_xp after insert on public.student_completions
  for each row execute function private.on_completion();

-- ---------------------------------------------------------------- grading
create or replace function public.grade_quiz(p_lesson bigint, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  l public.lessons;
  k jsonb;
  n int; right_count int := 0; i int; pct int; ok boolean;
  results jsonb := '[]'::jsonb;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.lessons where id = p_lesson and lesson_type = 'quiz';
  if not found then raise exception 'Knowledge check not found'; end if;
  if not (select private.has_course_access(l.course_id)) then raise exception 'You do not have access to this course'; end if;
  select answer_key into k from public.lesson_answer_keys where lesson_id = p_lesson;
  n := coalesce(jsonb_array_length(k), 0);
  if n = 0 then raise exception 'This knowledge check has no answer key yet'; end if;
  for i in 0 .. n - 1 loop
    ok := (p_answers ->> i) is not null and (p_answers ->> i)::int = (k -> i ->> 'correct')::int;
    if ok then right_count := right_count + 1; end if;
    results := results || jsonb_build_object('correct', ok, 'answer', (k -> i ->> 'correct')::int, 'explain', k -> i ->> 'explain');
  end loop;
  pct := round(100.0 * right_count / n);
  insert into public.quiz_attempts (user_id, lesson_id, score, passed, answers)
  values (uid, p_lesson, pct, pct >= l.pass_score, p_answers);
  if pct >= l.pass_score then
    insert into public.lesson_progress (user_id, lesson_id) values (uid, p_lesson) on conflict do nothing;
    perform private.award(uid, 'quiz', p_lesson::text, 20);
    if pct = 100 then
      perform private.award(uid, 'quiz_perfect', p_lesson::text, 10);
      perform private.badge(uid, 'sharp_eyes');
    end if;
  end if;
  return jsonb_build_object('score', pct, 'passed', pct >= l.pass_score, 'pass_score', l.pass_score, 'results', results);
end $$;

-- walks the learner's choices through the scenario graph and scores them
create or replace function public.complete_scenario(p_lesson bigint, p_path jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  l public.lessons;
  g jsonb; node jsonb; choice jsonb;
  cur text; idx int; i int; pts int := 0; maxp int;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.lessons where id = p_lesson and lesson_type = 'scenario';
  if not found then raise exception 'Scenario not found'; end if;
  if not (select private.has_course_access(l.course_id)) then raise exception 'You do not have access to this course'; end if;
  g := l.interactive;
  cur := g ->> 'start';
  maxp := coalesce((g ->> 'max_points')::int, 0);
  for i in 0 .. coalesce(jsonb_array_length(p_path), 0) - 1 loop
    node := g -> 'nodes' -> cur;
    idx := (p_path ->> i)::int;
    choice := node -> 'choices' -> idx;
    if choice is null then raise exception 'That path does not exist'; end if;
    pts := pts + coalesce((choice ->> 'points')::int, 0);
    cur := choice ->> 'next';
  end loop;
  node := g -> 'nodes' -> cur;
  if node is null or coalesce(jsonb_array_length(node -> 'choices'), 0) > 0 then
    raise exception 'The scenario is not finished';
  end if;
  insert into public.scenario_runs (user_id, lesson_id, path, points, max_points, ending)
  values (uid, p_lesson, p_path, pts, maxp, cur);
  insert into public.lesson_progress (user_id, lesson_id) values (uid, p_lesson) on conflict do nothing;
  -- XP for the best run only: replace a lower earlier award
  delete from public.xp_events where user_id = uid and source = 'scenario' and ref = p_lesson::text and points < pts;
  perform private.award(uid, 'scenario', p_lesson::text, greatest(pts, 0));
  if maxp > 0 and pts >= maxp then perform private.badge(uid, 'wise_choice'); end if;
  return jsonb_build_object('points', pts, 'max_points', maxp, 'ending', cur);
end $$;

-- leaderboard for one organization: opt-in, first name + last initial only
create or replace function public.leaderboard(p_tenant uuid) returns table (rank int, name text, xp int, is_me boolean)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select 1 from public.tenants t
    where t.id = p_tenant and t.leaderboard_enabled
      and ((select private.is_super_admin()) or p_tenant = (select private.admin_tenant_id())
           or p_tenant in (select private.student_tenant_ids()))
  ), totals as (
    select p.id, coalesce(p.first_name, 'Learner') || ' ' || coalesce(left(p.last_name, 1) || '.', '') as name,
           coalesce(sum(x.points), 0)::int as xp
    from public.student_tenants st
    join public.profiles p on p.id = st.user_id and p.status = 'active'
    left join public.xp_events x on x.user_id = p.id
    where st.tenant_id = p_tenant and exists (select 1 from allowed)
    group by p.id, p.first_name, p.last_name
  )
  select (rank() over (order by xp desc))::int, name, xp, id = (select auth.uid()) from totals
  order by xp desc limit 10;
$$;

revoke execute on function public.grade_quiz(bigint, jsonb) from public, anon;
revoke execute on function public.complete_scenario(bigint, jsonb) from public, anon;
revoke execute on function public.leaderboard(uuid) from public, anon;
grant execute on function public.grade_quiz(bigint, jsonb) to authenticated;
grant execute on function public.complete_scenario(bigint, jsonb) to authenticated;
grant execute on function public.leaderboard(uuid) to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

grant select, insert, update, delete on public.lesson_answer_keys to authenticated;
grant select on public.quiz_attempts, public.scenario_runs, public.xp_events, public.badges, public.user_badges to authenticated;

-- knowledge checks and scenarios can only be completed through grading, not by marking them done
drop policy if exists lp_insert on public.lesson_progress;
create policy lp_insert on public.lesson_progress for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.lessons l where l.id = lesson_id and l.lesson_type not in ('quiz','scenario'))
);
