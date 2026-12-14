-- Store-readiness scenario: reports, blocks, account deletion. Run after scenario.sql on a fresh DB.
\set QUIET on
\pset format unaligned
\pset tuples_only on
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000b1', 'b1@test', '{"full_name":"מארגן נמחק"}'),
 ('00000000-0000-0000-0000-0000000000b2', 'b2@test', '{"full_name":"שחקן א"}'),
 ('00000000-0000-0000-0000-0000000000b3', 'b3@test', '{"full_name":"שחקן ב"}');
update profiles set home_lat = 31.77, home_lng = 35.29, city = 'מעלה אדומים', onboarded = true
 where id::text like '%0000b_';

set role authenticated;
-- b1 organizes a 2-player event, b2 joins (full), b3 waits
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
insert into events (organizer_id, sport_id, title, city, lat, lng, starts_at, max_participants, level)
values ('00000000-0000-0000-0000-0000000000b1', 4, 'פאדל ערב', 'מעלה אדומים', 31.77, 35.29, now() + interval '2 days', 3, 3);
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select null from join_event((select id from events where title = 'פאדל ערב'), 'browse');

-- b3 organizes an event that b2 joins, then it fills; b1 joins b3's event too
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
insert into events (organizer_id, sport_id, title, city, lat, lng, starts_at, max_participants, level)
values ('00000000-0000-0000-0000-0000000000b3', 4, 'פאדל בוקר', 'מעלה אדומים', 31.77, 35.29, now() + interval '3 days', 2, 3);
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
select null from join_event((select id from events where title = 'פאדל בוקר'), 'browse');
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select null from join_waitlist((select id from events where title = 'פאדל בוקר'));
select 'before delete: בוקר status=' || status from events where title = 'פאדל בוקר';

-- reports
insert into user_reports (reporter_id, reported_user_id, reason, details)
values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', 'abuse', 'קילל במשחק');
do $$ begin
  insert into user_reports (reporter_id, reported_user_id, reason)
  values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b1', 'spam');
  raise exception 'FAIL: report as someone else';
exception when insufficient_privilege then raise notice 'ok: cannot report as another user';
end $$;
select 'b2 sees own reports: ' || count(*) from user_reports;

-- blocks: b3 blocks b2, then b2 cannot join a new b3 event
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
insert into user_blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b2');
insert into events (organizer_id, sport_id, title, city, lat, lng, starts_at, max_participants, level)
values ('00000000-0000-0000-0000-0000000000b3', 4, 'פאדל צהריים', 'מעלה אדומים', 31.77, 35.29, now() + interval '4 days', 4, 3);
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin
  perform join_event((select id from events where title = 'פאדל צהריים'), 'browse');
  raise exception 'FAIL: blocked user joined';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok: blocked user cannot join (%)', sqlerrm;
end $$;
select 'b2 sees blocks: ' || count(*) from user_blocks;

-- b1 deletes the account
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
select 'delete result: ' || delete_my_account()::text;
reset role;
select 'b1 profile left: ' || count(*) from profiles where id = '00000000-0000-0000-0000-0000000000b1';
select 'b1 auth left: ' || count(*) from auth.users where id = '00000000-0000-0000-0000-0000000000b1';
select 'ערב event left: ' || count(*) from events where title = 'פאדל ערב';
select 'b2 told: ' || message from notifications where user_id = '00000000-0000-0000-0000-0000000000b2' and kind = 'cancelled';
select 'בוקר after: status=' || e.status || ' b2=' || ep.status
from events e join event_participants ep on ep.event_id = e.id
where e.title = 'פאדל בוקר' and ep.user_id = '00000000-0000-0000-0000-0000000000b2';
select 'report kept, reported user now: ' || coalesce(reported_user_id::text, 'null') from user_reports;

-- content filter
set role authenticated;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', false);
do $$ begin
  insert into events (organizer_id, sport_id, title, city, lat, lng, starts_at, max_participants, level)
  values ('00000000-0000-0000-0000-0000000000b3', 4, 'משחק fuck', 'מעלה אדומים', 31.77, 35.29, now() + interval '5 days', 4, 3);
  raise exception 'FAIL: bad word allowed';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok: content filter (%)', sqlerrm;
end $$;
insert into events (organizer_id, sport_id, title, city, lat, lng, starts_at, max_participants, level)
values ('00000000-0000-0000-0000-0000000000b3', 4, 'מזינים כוח בפאדל', 'מעלה אדומים', 31.77, 35.29, now() + interval '5 days', 4, 3);
select 'clean title with substring allowed: ok';
-- admin reports
do $$ begin perform admin_reports(); raise exception 'FAIL: non-staff saw reports';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: reports staff-only'; end $$;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000aa', false);
select 'admin sees reports: ' || json_array_length(admin_reports());
-- native push token
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select null from save_native_push_token(repeat('a', 40), 'android', 'test');
select null from save_native_push_token(repeat('a', 40), 'android', 'test');
select 'native tokens for b2: ' || count(*) || ' platform=' || max(platform) from push_subscriptions where user_id = auth.uid();
