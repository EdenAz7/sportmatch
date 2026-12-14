-- SportMatch – store readiness (App Store 1.2 + 5.1.1(v), Google Play account deletion)
--   * users can report other users / events
--   * users can block other users
--   * users can delete their own account from inside the app

-- ---------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------
create table public.user_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete set null,
  event_id uuid references public.events (id) on delete set null,
  reason text not null check (reason in ('abuse', 'spam', 'fake', 'no_show', 'inappropriate', 'other')),
  details text check (details is null or length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
  -- reported_user_id / event_id may both become null after a deletion; the report itself is kept for staff
);
create index user_reports_open_idx on public.user_reports (created_at desc) where status = 'open';
alter table public.user_reports enable row level security;

-- a user files reports as themselves and can see their own; staff see and handle all
create policy user_reports_insert on public.user_reports
  for insert to authenticated with check (reporter_id = auth.uid() and reported_user_id is distinct from auth.uid());
create policy user_reports_select on public.user_reports
  for select to authenticated using (reporter_id = auth.uid() or public.is_staff());
create policy user_reports_update on public.user_reports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------
create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;

create policy user_blocks_select on public.user_blocks
  for select to authenticated using (blocker_id = auth.uid());
create policy user_blocks_insert on public.user_blocks
  for insert to authenticated with check (blocker_id = auth.uid());
create policy user_blocks_delete on public.user_blocks
  for delete to authenticated using (blocker_id = auth.uid());

-- A blocked user cannot join events organized by the person who blocked them
create or replace function private.check_block_on_join() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from events e
    join user_blocks b on b.blocker_id = e.organizer_id and b.blocked_id = new.user_id
    where e.id = new.event_id
  ) then
    raise exception 'לא ניתן להצטרף לאירוע הזה';
  end if;
  return new;
end $$;

create trigger event_participants_block_check
  before insert on public.event_participants
  for each row execute function private.check_block_on_join();

-- ---------------------------------------------------------------
-- Account deletion
-- ---------------------------------------------------------------
-- Upcoming events the user organizes are cancelled and their players are told.
-- Upcoming events the user joined are left, and the waitlist moves up.
-- Then the auth user is deleted; everything else cascades from profiles.
create or replace function public.delete_my_account()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
  r record;
  v_cancelled int := 0;
  v_left int := 0;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select full_name into v_name from profiles where id = v_uid;

  -- events I organize that have not started: tell everyone (notification without event link,
  -- because the event row is removed together with the account)
  for r in
    select e.id, e.title, e.price_ils from events e
    where e.organizer_id = v_uid and e.starts_at > now() and e.status in ('open', 'full')
  loop
    insert into notifications (user_id, event_id, kind, message)
    select ep.user_id, null, 'cancelled',
           format('האירוע "%s" בוטל כי המארגן סגר את החשבון%s', r.title,
                  case when ep.paid and r.price_ils > 0
                       then format(' – אם שילמת, פנה/י למארגן להחזר של ₪%s', private.money(r.price_ils)) else '' end)
    from event_participants ep
    where ep.event_id = r.id and ep.status in ('joined', 'waitlist') and ep.user_id <> v_uid;
    v_cancelled := v_cancelled + 1;
  end loop;

  -- events I joined that have not started: free my spot and promote the waitlist
  for r in
    select e.id, e.organizer_id, e.title, e.status from events e
    join event_participants ep on ep.event_id = e.id
    where ep.user_id = v_uid and e.organizer_id <> v_uid and e.starts_at > now()
      and ep.status in ('joined', 'waitlist')
  loop
    delete from event_participants where event_id = r.id and user_id = v_uid;
    if r.status = 'full' then
      perform set_config('app.internal', 'on', true);
      update events set status = 'open', filled_at = null where id = r.id;
      perform set_config('app.internal', 'off', true);
    end if;
    perform private.notify(r.organizer_id, r.id, 'left',
      format('%s סגר/ה את החשבון ולכן לא ישתתף/תשתתף ב"%s"', coalesce(nullif(v_name, ''), 'משתתף'), r.title));
    perform private.promote_waitlist(r.id);
    v_left := v_left + 1;
  end loop;

  -- push subscriptions and analytics rows that are not covered by cascades
  delete from push_subscriptions where user_id = v_uid;
  update app_events set user_id = null where user_id = v_uid;

  delete from auth.users where id = v_uid;
  return json_build_object('ok', true, 'cancelled_events', v_cancelled, 'left_events', v_left);
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke execute on function private.check_block_on_join() from public, anon, authenticated;

-- ---------------------------------------------------------------
-- Google / Apple sign-in: take the name from whichever field the provider sends
-- ---------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 80));
  return new;
end $$;

-- ---------------------------------------------------------------
-- Objectionable-content filter (App Store 1.2): event titles/descriptions and display names
-- Staff can add words: insert into private.blocked_words(word) values ('...');
-- ---------------------------------------------------------------
create table private.blocked_words (word text primary key);
insert into private.blocked_words (word) values
  ('זונה'), ('שרמוטה'), ('בן זונה'), ('כוס אמק'), ('כוס אמא'), ('כוסית'), ('זין'), ('מזדיין'), ('לך תזדיין'),
  ('fuck'), ('shit'), ('bitch'), ('cunt'), ('whore'), ('nigger'), ('faggot');

create or replace function private.has_blocked_word(p text) returns boolean
language sql stable security definer set search_path = private as $$
  select p is not null and exists (
    select 1 from private.blocked_words w
    where lower(p) ~ ('(^|[^[:alnum:]])' || lower(w.word) || '($|[^[:alnum:]])')
  )
$$;

create or replace function private.check_event_text() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if private.has_blocked_word(new.title) or private.has_blocked_word(new.description) then
    raise exception 'הטקסט מכיל מילים לא הולמות. נא לנסח מחדש';
  end if;
  return new;
end $$;

create trigger events_content_filter
  before insert or update of title, description on public.events
  for each row execute function private.check_event_text();

create or replace function private.check_profile_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if private.has_blocked_word(new.full_name) then
    raise exception 'השם מכיל מילים לא הולמות';
  end if;
  return new;
end $$;

create trigger profiles_content_filter
  before update of full_name on public.profiles
  for each row execute function private.check_profile_name();

revoke execute on function private.has_blocked_word(text), private.check_event_text(), private.check_profile_name()
  from public, anon, authenticated;

-- ---------------------------------------------------------------
-- Reports queue for the admin dashboard
-- ---------------------------------------------------------------
create or replace function public.admin_reports(p_status text default 'open')
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'staff only'; end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
      'reporter', rp.full_name,
      'reported_user_id', r.reported_user_id, 'reported_name', ru.full_name,
      'reported_reports', (select count(*) from user_reports x where x.reported_user_id = r.reported_user_id),
      'event_id', r.event_id, 'event_title', e.title
    ) order by r.created_at desc)
    from user_reports r
    left join profiles rp on rp.id = r.reporter_id
    left join profiles ru on ru.id = r.reported_user_id
    left join events e on e.id = r.event_id
    where r.status = p_status
  ), '[]'::json);
end $$;

revoke execute on function public.admin_reports(text) from public, anon;
grant execute on function public.admin_reports(text) to authenticated;

-- ---------------------------------------------------------------
-- Native push for the store apps (Firebase Cloud Messaging, Android + iOS)
-- Web Push rows keep working as before; FCM rows store the token as endpoint 'fcm:<token>'.
-- ---------------------------------------------------------------
alter table public.push_subscriptions
  add column platform text not null default 'web' check (platform in ('web', 'android', 'ios')),
  alter column p256dh drop not null,
  alter column auth drop not null;

create or replace function public.save_native_push_token(p_token text, p_platform text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'צריך להתחבר'; end if;
  if p_platform not in ('android', 'ios') then raise exception 'פלטפורמה לא מוכרת'; end if;
  if p_token is null or length(p_token) < 20 or length(p_token) > 4096 then raise exception 'טוקן לא תקין'; end if;
  insert into push_subscriptions (user_id, endpoint, platform, user_agent)
  values (auth.uid(), 'fcm:' || p_token, p_platform, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, platform = excluded.platform, user_agent = excluded.user_agent, created_at = now();
end $$;

revoke execute on function public.save_native_push_token(text, text, text) from public, anon;
grant execute on function public.save_native_push_token(text, text, text) to authenticated;
