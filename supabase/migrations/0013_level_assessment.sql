-- SportMatch – smarter initial level (self-assessment questionnaire)
--
-- Before: every self-rating was worth exactly 3 peer ratings:  level = (3·self + Σ skill) / (3 + n)
-- Now:    the questionnaire returns a level AND a confidence (prior weight k, in peer ratings):
--           level = (k·self + Σ w·skill) / (k + Σ w)
--         k: manual pick 1.5 · questionnaire 1–4 · verified by a club/coach 8
--         w: one rater's votes on the same player count at most 3 (repeat partners can't inflate)
--
-- Anti-inflation on the server:
--   * a user can't give their own self-assessment more than weight 4, or mark it verified
--   * a manual pick (no questionnaire) is capped at weight 1.5
--   * once peers have rated you 3+ times, a new self-level can move at most ±0.5 from the current
--     estimate, and the questionnaire can be retaken once every 30 days
--   * self_gap (self − peer average) is exposed for monitoring over-raters

-- ---------------------------------------------------------------
-- user_sports: weight, questionnaire answers, verification
-- ---------------------------------------------------------------
alter table public.user_sports
  add column if not exists self_weight numeric(3, 1) not null default 3 check (self_weight between 0.5 and 10),
  add column if not exists assessment jsonb,
  add column if not exists assessed_at timestamptz,
  add column if not exists verified_by uuid references public.profiles (id) on delete set null,
  add column if not exists verified_at timestamptz;

-- existing rows keep weight 3 (= the old formula). New rows created implicitly
-- (joining / organizing an event in a sport you never rated) are weak guesses.
alter table public.user_sports alter column self_weight set default 1.5;

-- ---------------------------------------------------------------
-- Guard: users can't over-weight, self-verify, or undo their peers
-- ---------------------------------------------------------------
create or replace function public.guard_user_sports() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_est numeric;
  v_n int;
begin
  -- server-side paths (verification, implicit rows) skip the guard
  if coalesce(current_setting('app.internal', true), '') = 'on' then
    return new;
  end if;

  -- verification can only come from verify_player_level()
  if tg_op = 'INSERT' then
    new.verified_by := null;
    new.verified_at := null;
  else
    new.verified_by := old.verified_by;
    new.verified_at := old.verified_at;
  end if;

  new.self_weight := least(new.self_weight, 4);
  if new.assessment is null then
    new.self_weight := least(new.self_weight, 1.5);
    new.assessed_at := null;
  elsif new.assessed_at is null or new.assessed_at > now() + interval '5 minutes' then
    new.assessed_at := now();
  end if;

  if tg_op = 'UPDATE' then
    -- unchanged level and answers: keep everything as it was (profile saves upsert every sport)
    if new.self_level = old.self_level and new.assessment is not distinct from old.assessment then
      new.self_weight := old.self_weight;
      new.assessed_at := old.assessed_at;
      return new;
    end if;

    -- a self-change drops a club verification
    if old.verified_by is not null then
      new.verified_by := null;
      new.verified_at := null;
    end if;

    select level_est, n_ratings into v_est, v_n
    from private.user_sport_levels where user_id = old.user_id and sport_id = old.sport_id;

    if coalesce(v_n, 0) >= 3 then
      if old.assessed_at is not null and old.assessed_at > now() - interval '30 days'
         and new.assessment is distinct from old.assessment then
        raise exception 'אפשר לענות על שאלון הרמה פעם ב-30 יום'
          using errcode = 'P0001';
      end if;
      new.self_level := greatest(v_est - 0.5, least(v_est + 0.5, new.self_level));
    end if;
  end if;

  new.self_level := greatest(1.0, least(5.0, new.self_level));
  return new;
end $$;

drop trigger if exists user_sports_guard on public.user_sports;
create trigger user_sports_guard
  before insert or update on public.user_sports
  for each row execute function public.guard_user_sports();

-- ---------------------------------------------------------------
-- Level estimate with variable prior weight and capped repeat votes
-- (columns kept in the same order so dependants keep working)
-- ---------------------------------------------------------------
create or replace view private.user_sport_levels as
select us.user_id,
       us.sport_id,
       us.self_level,
       coalesce(r.n, 0)::int as n_ratings,
       (us.self_level * us.self_weight + coalesce(r.sum_skill, 0)) / (us.self_weight + coalesce(r.w, 0)) as level_est,
       us.self_weight,
       (us.verified_by is not null) as verified,
       (r.avg_skill - us.self_level) as self_gap
from public.user_sports us
left join (
  -- per rater: average of their votes, weight = number of votes capped at 3
  select ratee_id, sport_id,
         count(*) as n,
         sum(w) as w,
         sum(skill_avg * w) as sum_skill,
         sum(skill_avg * w) / sum(w) as avg_skill
  from (
    select ra.ratee_id, e.sport_id, ra.rater_id,
           avg(ra.skill)::numeric as skill_avg,
           least(count(*), 3)::numeric as w
    from public.ratings ra
    join public.events e on e.id = ra.event_id
    group by ra.ratee_id, e.sport_id, ra.rater_id
  ) per_rater
  group by ratee_id, sport_id
) r on r.ratee_id = us.user_id and r.sport_id = us.sport_id;

-- ---------------------------------------------------------------
-- Public profile: add provisional / verified per sport
-- ---------------------------------------------------------------
create or replace function public.get_public_profile(p_user uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', p.id, 'full_name', p.full_name, 'city', p.city, 'created_at', p.created_at,
    'reputation', round(user_reputation(p.id)::numeric, 2),
    'games', (select count(*) from event_participants ep join events e on e.id = ep.event_id
              where ep.user_id = p.id and ep.status in ('joined', 'attended') and e.starts_at < now()),
    'sports', coalesce((select json_agg(json_build_object('sport_id', l.sport_id,
                         'level', round(l.level_est::numeric, 2), 'n_ratings', l.n_ratings,
                         'verified', l.verified,
                         'provisional', (not l.verified and l.n_ratings < 5)))
                        from private.user_sport_levels l where l.user_id = p.id), '[]'::json))
  from profiles p where p.id = p_user and auth.uid() is not null
$$;

-- ---------------------------------------------------------------
-- Club / coach verification: an owner of a verified facility (or an admin)
-- confirms a player's level after a session. Worth 8 peer ratings.
-- ---------------------------------------------------------------
create or replace function public.verify_player_level(p_user uuid, p_sport smallint, p_level numeric)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if not (public.is_admin() or exists (
      select 1 from facilities f where f.owner_id = auth.uid() and f.verified and p_sport = any (f.sport_ids))) then
    raise exception 'רק מתקן מאומת בענף הזה יכול לאשר רמה';
  end if;
  if p_user = auth.uid() then
    raise exception 'אי אפשר לאמת את הרמה של עצמך';
  end if;
  if p_level < 1 or p_level > 5 then
    raise exception 'רמה חייבת להיות בין 1 ל-5';
  end if;

  perform set_config('app.internal', 'on', true);
  insert into user_sports (user_id, sport_id, self_level, self_weight, verified_by, verified_at)
  values (p_user, p_sport, round(p_level, 1), 8, auth.uid(), now())
  on conflict (user_id, sport_id) do update
    set self_level = excluded.self_level, self_weight = 8,
        verified_by = excluded.verified_by, verified_at = excluded.verified_at;
  perform set_config('app.internal', 'off', true);

  select name_he into v_name from sports where id = p_sport;
  perform private.notify(p_user, null, 'level_verified',
    format('הרמה שלך ב%s אומתה: %s', v_name, round(p_level, 1)));
end $$;

revoke all on function public.verify_player_level(uuid, smallint, numeric) from public, anon;
grant execute on function public.verify_player_level(uuid, smallint, numeric) to authenticated;
revoke all on function public.guard_user_sports() from public, anon, authenticated;
