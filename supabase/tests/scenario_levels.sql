-- Level self-assessment scenario (migration 0013). Run after the other scenarios on a fresh DB.
\set QUIET on
\pset format unaligned
\pset tuples_only on
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000c1', 'c1@test', '{"full_name":"שחקן נבדק"}'),
 ('00000000-0000-0000-0000-0000000000c2', 'c2@test', '{"full_name":"שותף קבוע"}'),
 ('00000000-0000-0000-0000-0000000000c3', 'c3@test', '{"full_name":"מדרג ב"}'),
 ('00000000-0000-0000-0000-0000000000c4', 'c4@test', '{"full_name":"מדרג ג"}'),
 ('00000000-0000-0000-0000-0000000000c9', 'c9@test', '{"full_name":"בעל מתחם"}');

set role authenticated;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);

-- 1. questionnaire result: weight is capped at 4, can't self-verify
insert into user_sports (user_id, sport_id, self_level, self_weight, assessment, verified_by)
values ('00000000-0000-0000-0000-0000000000c1', 4, 4.4, 9, '{"result":{"level":4.4}}',
        '00000000-0000-0000-0000-0000000000c1');
select 'padel weight=' || self_weight || ' verified=' || (verified_by is not null) || ' assessed=' || (assessed_at is not null)
from user_sports where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;

-- 2. manual pick (no questionnaire) is worth 1.5
insert into user_sports (user_id, sport_id, self_level, self_weight)
values ('00000000-0000-0000-0000-0000000000c1', 3, 3.5, 3);
select 'tennis manual weight=' || self_weight from user_sports
where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 3;

-- 3. peers rate c1 at 3 stars; c2 (a regular partner) rates 5 times but counts at most 3
reset role;
set session_replication_role = replica; -- past events for the test: skip the "must start in the future" trigger
insert into events (id, organizer_id, sport_id, title, city, lat, lng, starts_at, max_participants, level)
select ('00000000-0000-0000-0000-00000000e00' || g)::uuid, '00000000-0000-0000-0000-0000000000c2', 4,
       'פאדל עבר ' || g, 'מעלה אדומים', 31.77, 35.29, now() - (g || ' days')::interval, 4, 3.5
from generate_series(1, 5) g;
set session_replication_role = origin;
insert into ratings (event_id, rater_id, ratee_id, skill, sportsmanship)
select ('00000000-0000-0000-0000-00000000e00' || g)::uuid, '00000000-0000-0000-0000-0000000000c2',
       '00000000-0000-0000-0000-0000000000c1', 3, 5 from generate_series(1, 5) g;
insert into ratings (event_id, rater_id, ratee_id, skill, sportsmanship) values
 ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c1', 3, 5),
 ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000c1', 3, 5);
-- expected: (4.4·4 + 3·3 + 3 + 3) / (4 + 3 + 1 + 1) = 32.6 / 9 = 3.62
select 'padel est=' || round(level_est, 2) || ' raters=' || n_ratings || ' self_gap=' || round(self_gap, 2)
from private.user_sport_levels where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;

-- 4. retake within 30 days after 3+ raters is refused
set role authenticated;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ begin
  update user_sports set self_level = 5, assessment = '{"result":{"level":5}}'
  where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;
  raise exception 'FAIL: retake allowed';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok: retake cooldown (%)', sqlerrm;
end $$;

-- 5. a self-change can't move more than ±0.5 from the peer-adjusted estimate
reset role;
set session_replication_role = replica; -- pretend the last questionnaire was 40 days ago
update user_sports set assessed_at = now() - interval '40 days'
where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;
set session_replication_role = origin;
set role authenticated;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
update user_sports set self_level = 5, assessment = '{"result":{"level":5}}'
where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;
select 'clamped self_level=' || self_level from user_sports
where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;

-- 6. saving the profile again without changes keeps weight and date
update user_sports set self_weight = 4 where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 3;
select 'tennis unchanged weight=' || self_weight from user_sports
where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 3;

-- 7. verification: only a verified facility in that sport, never yourself
do $$ begin
  perform verify_player_level('00000000-0000-0000-0000-0000000000c2', 4::smallint, 3.5);
  raise exception 'FAIL: unverified user verified a level';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'ok: only verified facilities (%)', sqlerrm;
end $$;
reset role;
insert into facilities (owner_id, name, city, lat, lng, sport_ids, verified)
values ('00000000-0000-0000-0000-0000000000c9', 'פאדל מעלה אדומים', 'מעלה אדומים', 31.77, 35.29, '{4}', true);
set role authenticated;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c9', false);
select null from verify_player_level('00000000-0000-0000-0000-0000000000c1', 4::smallint, 3.8);
reset role;
select 'verified: level=' || self_level || ' weight=' || self_weight || ' verified=' || (verified_by is not null)
from user_sports where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;
set role authenticated;
select 'public card: ' || (get_public_profile('00000000-0000-0000-0000-0000000000c1') -> 'sports')::text;
select null from set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select 'c1 told: ' || message from notifications where kind = 'level_verified';

-- 8. a self-change drops the verification
update user_sports set self_level = 3.6 where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;
select 'after self-change verified=' || (verified_by is not null) || ' weight=' || self_weight
from user_sports where user_id = '00000000-0000-0000-0000-0000000000c1' and sport_id = 4;
reset role;
