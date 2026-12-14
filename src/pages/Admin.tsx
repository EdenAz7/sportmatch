import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { errorText, supabase } from '../lib/supabase'
import { formatShortDate } from '../lib/format'
import { FEATURE_LABELS } from '../engine/explain'
import { Button, Card, ErrorBox, PageLoader } from '../components/ui'
import { Link } from 'react-router-dom'

interface Stats {
  users_total: number
  users_onboarded: number
  active_7d: number
  active_30d: number
  events_total: number
  events_upcoming: number
  events_cancelled: number
  past_events: number
  fill_rate: number | null
  avg_occupancy: number | null
  avg_hours_to_fill: number | null
  joins_total: number
  joins_from_recommendation: number
  impressions: number
  impressions_joined: number
  ratings_total: number
  teams_balanced: number
  avg_team_imbalance: number | null
  avg_team_imbalance_random: number | null
  retention_30d: number | null
  page_views_7d: number
  weekly: { week: string; signups: number; events: number; joins: number }[]
  by_sport: { name_he: string; emoji: string; events: number }[]
}

interface WeightsRow {
  id: number
  bias: number
  w_sport: number
  w_level: number
  w_distance: number
  w_time: number
  w_rating: number
  w_history: number
  method: string
  training_size: number | null
  positives: number | null
  log_loss: number | null
  baseline_log_loss: number | null
  auc: number | null
  baseline_auc: number | null
  accuracy: number | null
  note: string | null
  created_at: string
  active: boolean
}

const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`)

function Kpi({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-3">
      <div className="text-xs text-ink-soft">{label}</div>
      <div className="font-display text-2xl text-brand">{value}</div>
      {sub && <div className="text-[11px] text-ink-soft">{sub}</div>}
    </div>
  )
}

export default function Admin() {
  const { profile } = useAuth()
  const [stats, setStats] = useState<Stats | null>(null)
  const [weights, setWeights] = useState<WeightsRow[]>([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const isAdmin = profile?.role === 'admin'

  const load = useCallback(async () => {
    const [{ data, error }, { data: w }] = await Promise.all([
      supabase.rpc('admin_stats'),
      supabase.from('match_weights').select('*').order('id', { ascending: false }),
    ])
    if (error) setErr(errorText(error))
    setStats(data as Stats)
    setWeights((w as WeightsRow[]) ?? [])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function calibrate() {
    setBusy(true)
    setErr('')
    const { error } = await supabase.rpc('calibrate_weights', {})
    setBusy(false)
    if (error) return setErr(errorText(error))
    await load()
  }

  async function rollback(w: WeightsRow) {
    setBusy(true)
    const { error } = await supabase.rpc('set_manual_weights', {
      p_bias: w.bias, p_sport: w.w_sport, p_level: w.w_level, p_distance: w.w_distance,
      p_time: w.w_time, p_rating: w.w_rating, p_history: w.w_history, p_note: `שחזור לגרסה #${w.id}`,
    })
    setBusy(false)
    if (error) return setErr(errorText(error))
    await load()
  }

  if (!stats && !err) return <PageLoader />
  const maxWeekly = Math.max(1, ...(stats?.weekly ?? []).map((w) => Math.max(w.signups, w.events, w.joins)))
  const active = weights.find((w) => w.active)
  const recConversion = stats && stats.impressions > 0 ? stats.impressions_joined / stats.impressions : null

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1 className="page-title">לוח ניהול</h1>
        <p className="text-sm text-ink-soft">{isAdmin ? 'מנהל מערכת' : 'מבקר מערכת – צפייה בלבד'}</p>
      </div>
      <ErrorBox>{err}</ErrorBox>

      <ReportsAdmin isAdmin={isAdmin} />

      {stats && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-5 lg:gap-3">
            <Kpi label="משתמשים רשומים" value={stats.users_total} sub={`${stats.users_onboarded} השלימו פרופיל`} />
            <Kpi label="פעילים ב-7 ימים" value={stats.active_7d} sub={`${stats.active_30d} ב-30 ימים`} />
            <Kpi label="אירועים שנוצרו" value={stats.events_total} sub={`${stats.events_upcoming} קרובים · ${stats.events_cancelled} בוטלו`} />
            <Kpi label="אחוז אירועים שהתמלאו" value={pct(stats.fill_rate)} sub={`תפוסה ממוצעת ${pct(stats.avg_occupancy)}`} />
            <Kpi label="הצטרפויות" value={stats.joins_total} sub={`${stats.joins_from_recommendation} דרך המלצה`} />
            <Kpi label="המרת המלצות" value={pct(recConversion)} sub={`${stats.impressions_joined} מתוך ${stats.impressions} שהוצגו`} />
            <Kpi label="זמן ממוצע עד מילוי" value={stats.avg_hours_to_fill != null ? `${stats.avg_hours_to_fill} ש'` : '—'} />
            <Kpi label="חזרו להשתתף תוך 30 יום" value={pct(stats.retention_30d)} />
            <Kpi
              label="פער בין קבוצות"
              value={stats.avg_team_imbalance ?? '—'}
              sub={stats.avg_team_imbalance_random != null ? `אקראי: ${stats.avg_team_imbalance_random} · ${stats.teams_balanced} חלוקות` : undefined}
            />
            <Kpi label="צפיות בדפים (7 ימים)" value={stats.page_views_7d} sub={`${stats.ratings_total} דירוגים`} />
          </div>

          <Card>
            <div className="mb-2 font-semibold">פעילות שבועית</div>
            <div className="flex h-32 items-end gap-1.5" dir="ltr">
              {stats.weekly.map((w) => (
                <div key={w.week} className="flex flex-1 flex-col items-center gap-0.5">
                  <div className="flex h-24 w-full items-end gap-px">
                    <div className="flex-1 rounded-t bg-ink" style={{ height: `${(w.signups / maxWeekly) * 100}%` }} title={`הרשמות ${w.signups}`} />
                    <div className="flex-1 rounded-t bg-brand" style={{ height: `${(w.events / maxWeekly) * 100}%` }} title={`אירועים ${w.events}`} />
                    <div className="flex-1 rounded-t bg-accent" style={{ height: `${(w.joins / maxWeekly) * 100}%` }} title={`הצטרפויות ${w.joins}`} />
                  </div>
                  <span className="text-[9px] text-ink-soft">{w.week}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-center gap-3 text-[11px] text-ink-soft">
              <span>⬛ הרשמות</span>
              <span className="text-brand">■ אירועים</span>
              <span className="text-accent">■ הצטרפויות</span>
            </div>
          </Card>

          <Card>
            <div className="mb-2 font-semibold">אירועים לפי ענף</div>
            {stats.by_sport.map((s) => (
              <div key={s.name_he} className="flex items-center gap-2 py-0.5 text-sm">
                <span className="w-28 truncate">
                  {s.emoji} {s.name_he}
                </span>
                <div className="h-2 flex-1 rounded-full bg-mint">
                  <div
                    className="h-2 rounded-full bg-brand"
                    style={{ width: `${(s.events / Math.max(1, stats.events_total)) * 100}%` }}
                  />
                </div>
                <span className="w-6 text-left text-xs">{s.events}</span>
              </div>
            ))}
          </Card>
        </>
      )}

      <Card className="space-y-3">
        <div>
          <div className="font-semibold">מנוע ההתאמה – משקלים</div>
          <div className="text-xs text-ink-soft">
            כיול = רגרסיה לוגיסטית על כל ההמלצות שהוצגו: מי הצטרף ומי לא. המשקלים החדשים נכנסים לתוקף מיד.
          </div>
        </div>
        {active && (
          <div className="grid grid-cols-3 gap-2 text-center">
            {(['w_sport', 'w_level', 'w_distance', 'w_time', 'w_rating', 'w_history'] as const).map((k) => (
              <div key={k} className="rounded-xl bg-mint p-2">
                <div className="text-[11px] text-ink-soft">{FEATURE_LABELS[('f_' + k.slice(2)) as keyof typeof FEATURE_LABELS]}</div>
                <div className="font-bold">{active[k].toFixed(2)}</div>
              </div>
            ))}
          </div>
        )}
        {isAdmin && (
          <Button className="w-full" onClick={calibrate} loading={busy}>
            🧠 כיול משקלים מהנתונים
          </Button>
        )}
        <div className="space-y-2">
          {weights.map((w) => (
            <div key={w.id} className={`rounded-xl border p-2 text-xs ${w.active ? 'border-brand bg-brand-light/40' : 'border-line'}`}>
              <div className="flex justify-between">
                <span className="font-semibold">
                  #{w.id} · {w.method === 'calibrated' ? 'מכויל' : 'ידני'} {w.active && '· פעיל'}
                </span>
                <span className="text-ink-soft">{formatShortDate(w.created_at)}</span>
              </div>
              <div className="text-ink-soft" dir="ltr">
                b={w.bias.toFixed(2)} · S={w.w_sport.toFixed(2)} L={w.w_level.toFixed(2)} D={w.w_distance.toFixed(2)} T=
                {w.w_time.toFixed(2)} R={w.w_rating.toFixed(2)} H={w.w_history.toFixed(2)}
              </div>
              {w.method === 'calibrated' && (
                <div>
                  {w.note} · Log-loss {w.baseline_log_loss?.toFixed(3)} → <b>{w.log_loss?.toFixed(3)}</b> · AUC{' '}
                  {w.baseline_auc?.toFixed(3)} → <b>{w.auc?.toFixed(3)}</b> · דיוק {pct(w.accuracy)}
                </div>
              )}
              {isAdmin && !w.active && (
                <button className="mt-1 text-brand-dark underline" onClick={() => rollback(w)} disabled={busy}>
                  החזרה לגרסה זו
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <FacilitiesAdmin isAdmin={isAdmin} />
    </div>
  )
}

interface FacilityStats {
  facilities: number
  verified: number
  owners: number
  slots_upcoming: number
  slots_booked: number
  slots_total: number
  games_at_facilities: number
  games_total: number
  push_users: number
  list: { id: string; name: string; city: string; verified: boolean; owner_name: string; games: number }[]
}

/** Businesses: facilities, free times, bookings, and verification (admin only) */
function FacilitiesAdmin({ isAdmin }: { isAdmin: boolean }) {
  const [fs, setFs] = useState<FacilityStats | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_facility_stats')
    if (error) return setErr(errorText(error))
    setFs(data as FacilityStats)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function verify(id: string, v: boolean) {
    const { error } = await supabase.rpc('set_facility_verified', { p_facility: id, p_verified: v })
    if (error) return setErr(errorText(error))
    await load()
  }

  if (!fs) return <ErrorBox>{err}</ErrorBox>
  const share = fs.games_total > 0 ? fs.games_at_facilities / fs.games_total : null
  const booked = fs.slots_total > 0 ? fs.slots_booked / fs.slots_total : null
  return (
    <Card className="space-y-3">
      <div className="font-semibold">🏟️ מתקנים ועסקים</div>
      <ErrorBox>{err}</ErrorBox>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Kpi label="מתקנים רשומים" value={fs.facilities} sub={`${fs.verified} מאומתים · ${fs.owners} בעלי מתקנים`} />
        <Kpi label="שעות פנויות קרובות" value={fs.slots_upcoming} />
        <Kpi label="שעות שהוזמנו" value={fs.slots_booked} sub={`${pct(booked)} מכל השעות שפורסמו`} />
        <Kpi label="משחקים במתקנים רשומים" value={fs.games_at_facilities} sub={`${pct(share)} מכל המשחקים`} />
        <Kpi label="משתמשים עם התראות לטלפון" value={fs.push_users} />
      </div>
      {fs.list.length > 0 && (
        <div className="divide-y divide-line rounded-xl border border-line">
          {fs.list.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div>
                <div className="font-medium">
                  {f.name} {f.verified && <span className="text-ok">✓</span>}
                </div>
                <div className="text-xs text-ink-soft">
                  {f.city} · {f.owner_name} · {f.games} משחקים
                </div>
              </div>
              {isAdmin && (
                <Button variant={f.verified ? 'ghost' : 'secondary'} onClick={() => verify(f.id, !f.verified)}>
                  {f.verified ? 'ביטול אימות' : 'אימות'}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

interface ReportRow {
  id: number
  reason: string
  details: string | null
  status: string
  created_at: string
  reporter: string | null
  reported_user_id: string | null
  reported_name: string | null
  reported_reports: number
  event_id: string | null
  event_title: string | null
}

const REASON_HE: Record<string, string> = {
  abuse: 'התנהגות פוגענית',
  inappropriate: 'תוכן לא הולם',
  spam: 'ספאם',
  fake: 'מזויף',
  no_show: 'לא מגיע',
  other: 'אחר',
}

/** Reports from users (App Store 1.2: act on reports within 24 hours) */
function ReportsAdmin({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<ReportRow[] | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_reports', { p_status: 'open' })
    if (error) return setErr(errorText(error))
    setRows((data as ReportRow[]) ?? [])
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  async function close(id: number, status: 'reviewed' | 'dismissed') {
    const { error } = await supabase.from('user_reports').update({ status }).eq('id', id)
    if (error) return setErr(errorText(error))
    await load()
  }

  async function cancelEvent(id: string) {
    if (!window.confirm('לבטל את האירוע? המשתתפים יקבלו הודעה.')) return
    const { error } = await supabase.rpc('cancel_event', { p_event: id })
    if (error) return setErr(errorText(error))
    await load()
  }

  return (
    <Card className="space-y-3">
      <div className="font-semibold">🚩 דיווחים פתוחים {rows && rows.length > 0 && <span className="text-brand">({rows.length})</span>}</div>
      <ErrorBox>{err}</ErrorBox>
      {rows && rows.length === 0 && <div className="text-sm text-ink-soft">אין דיווחים פתוחים</div>}
      {rows && rows.length > 0 && (
        <div className="divide-y divide-line rounded-xl border border-line">
          {rows.map((r) => (
            <div key={r.id} className="space-y-1 px-3 py-2 text-sm">
              <div>
                <b>{REASON_HE[r.reason] ?? r.reason}</b> · {formatShortDate(r.created_at)} · דיווח של {r.reporter ?? 'משתמש שנמחק'}
              </div>
              <div className="text-ink-soft">
                {r.reported_user_id && (
                  <>
                    על {r.reported_name || 'משתמש'} ({r.reported_reports} דיווחים סה"כ)
                  </>
                )}
                {r.event_id && (
                  <>
                    {' '}באירוע{' '}
                    <Link className="text-brand underline" to={`/events/${r.event_id}`}>
                      {r.event_title}
                    </Link>
                  </>
                )}
              </div>
              {r.details && <div className="rounded-lg bg-mint p-2">{r.details}</div>}
              {isAdmin && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="secondary" onClick={() => close(r.id, 'reviewed')}>טופל</Button>
                  <Button variant="ghost" onClick={() => close(r.id, 'dismissed')}>לא רלוונטי</Button>
                  {r.event_id && (
                    <Button variant="danger" onClick={() => cancelEvent(r.event_id!)}>ביטול האירוע</Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
