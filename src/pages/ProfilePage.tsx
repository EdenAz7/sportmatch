import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { errorText, supabase } from '../lib/supabase'
import { LEVELS, SLOTS, isValidIsraeliPhone, levelHint, levelLabel } from '../lib/format'
import type { Place } from '../lib/geo'
import { track } from '../lib/analytics'
import { MapPicker } from '../components/Maps'
import { Button, Card, Chip, ErrorBox, Field, inputClass } from '../components/ui'
import PushCard from '../components/PushCard'
import LevelWizard, { type WizardOutcome } from '../components/LevelWizard'
import { CONFIDENCE_HE, MANUAL_WEIGHT, PROVISIONAL_UNTIL, RETAKE_DAYS, levelName } from '../engine/levelAssessment'
import type { Sport, UserSport } from '../lib/types'

/** What we keep per sport besides the level itself */
interface LevelMeta {
  weight: number
  assessment: UserSport['assessment']
  assessed_at: string | null
  verified: boolean
}

/** Peer-adjusted level and number of ratings, from get_public_profile */
interface PeerLevel {
  level: number
  n_ratings: number
}

export default function ProfilePage({ onboarding = false }: { onboarding?: boolean }) {
  const { profile, mySports, sports, refresh, signOut, session } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  const [levels, setLevels] = useState<Record<number, number>>({})
  const [meta, setMeta] = useState<Record<number, LevelMeta>>({})
  const [peer, setPeer] = useState<Record<number, PeerLevel>>({})
  const [wizard, setWizard] = useState<Sport | null>(null)
  const [slots, setSlots] = useState<number[]>([])
  const [maxKm, setMaxKm] = useState(20)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteText, setDeleteText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteErr, setDeleteErr] = useState('')

  useEffect(() => {
    if (!profile) return
    setName(profile.full_name)
    setPhone(profile.phone ?? '')
    if (profile.home_lat != null && profile.home_lng != null) {
      setPlace({ lat: profile.home_lat, lng: profile.home_lng, city: profile.city ?? '', label: '' })
    }
    setSlots(profile.pref_slots ?? [])
    setMaxKm(profile.max_distance_km)
  }, [profile])

  useEffect(() => {
    setLevels(Object.fromEntries(mySports.map((s) => [s.sport_id, Number(s.self_level)])))
    setMeta(
      Object.fromEntries(
        mySports.map((s) => [
          s.sport_id,
          {
            weight: Number(s.self_weight ?? 3),
            assessment: s.assessment ?? null,
            assessed_at: s.assessed_at ?? null,
            verified: !!s.verified_by,
          },
        ]),
      ),
    )
  }, [mySports])

  // current (peer-adjusted) levels, to show progress from "provisional" to settled
  useEffect(() => {
    if (!profile) return
    void supabase.rpc('get_public_profile', { p_user: profile.id }).then(({ data }) => {
      const list = ((data as { sports?: { sport_id: number; level: number; n_ratings: number }[] } | null)?.sports) ?? []
      setPeer(Object.fromEntries(list.map((x) => [x.sport_id, { level: Number(x.level), n_ratings: x.n_ratings }])))
    })
  }, [profile])

  function toggleSport(s: Sport) {
    if (levels[s.id]) {
      setLevels((prev) => {
        const next = { ...prev }
        delete next[s.id]
        return next
      })
    } else {
      // a new sport starts with the questionnaire
      setWizard(s)
    }
  }

  function onWizardDone(s: Sport, o: WizardOutcome) {
    setLevels((p) => ({ ...p, [s.id]: o.level }))
    setMeta((p) => ({
      ...p,
      [s.id]: {
        weight: o.weight,
        assessment: { answers: o.answers, result: o.result },
        assessed_at: new Date().toISOString(),
        verified: false,
      },
    }))
    track('level_assessed', { sport: s.id, level: o.level, weight: o.weight, confidence: o.result.confidence })
    setWizard(null)
  }

  /** Skipped the questionnaire: manual band, worth only MANUAL_WEIGHT peer ratings */
  function onWizardSkip(s: Sport) {
    setLevels((p) => ({ ...p, [s.id]: p[s.id] ?? 2.5 }))
    setMeta((p) => ({ ...p, [s.id]: { weight: MANUAL_WEIGHT, assessment: null, assessed_at: null, verified: false } }))
    setWizard(null)
  }

  /** Retakes are limited once peers have rated you, so the self-assessment can't be used to undo their verdict */
  function retakeBlockedUntil(sportId: number): Date | null {
    const m = meta[sportId]
    if (!m?.assessed_at || (peer[sportId]?.n_ratings ?? 0) < 3) return null
    const until = new Date(new Date(m.assessed_at).getTime() + RETAKE_DAYS * 864e5)
    return until > new Date() ? until : null
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!profile) return
    setErr('')
    setSaved(false)
    if (name.trim().length < 2) return setErr('נא להזין שם מלא')
    if (!isValidIsraeliPhone(phone)) return setErr('נא להזין מספר נייד תקין (למשל 0501234567)')
    if (!place) return setErr('נא לבחור אזור מגורים – כך נמליץ על אירועים קרובים')
    if (Object.keys(levels).length === 0) return setErr('נא לבחור לפחות ענף אחד')
    setBusy(true)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: name.trim(),
          phone: phone.replace(/[\s-]/g, ''),
          city: place.city || null,
          home_lat: place.lat,
          home_lng: place.lng,
          pref_slots: slots,
          max_distance_km: maxKm,
          onboarded: true,
        })
        .eq('id', profile.id)
      if (error) throw error

      const chosen = Object.entries(levels).map(([sport_id, self_level]) => ({
        user_id: profile.id,
        sport_id: Number(sport_id),
        self_level,
      }))
      const withMeta = chosen.map((c) => {
        const m = meta[c.sport_id]
        return { ...c, self_weight: m?.weight ?? 3, assessment: m?.assessment ?? null, assessed_at: m?.assessed_at ?? null }
      })
      let { error: e2 } = await supabase.from('user_sports').upsert(withMeta)
      // database without migration 0013 yet: save the level only
      if (e2 && /self_weight|assessment|assessed_at|schema cache/i.test(e2.message)) {
        ;({ error: e2 } = await supabase.from('user_sports').upsert(chosen))
      }
      if (e2) throw e2
      const removed = mySports.filter((s) => !levels[s.sport_id]).map((s) => s.sport_id)
      if (removed.length) {
        const { error: e3 } = await supabase.from('user_sports').delete().eq('user_id', profile.id).in('sport_id', removed)
        if (e3) throw e3
      }
      await refresh()
      if (onboarding) {
        track('onboarding_complete', { sports: chosen.length })
        navigate('/', { replace: true })
      } else {
        setSaved(true)
      }
    } catch (e3) {
      setErr(errorText(e3))
    } finally {
      setBusy(false)
    }
  }

  async function deleteAccount() {
    setDeleteErr('')
    setDeleting(true)
    try {
      const { error } = await supabase.rpc('delete_my_account')
      if (error) throw error
      track('account_deleted')
      await signOut()
      navigate('/login', { replace: true })
    } catch (e) {
      setDeleteErr(errorText(e))
    } finally {
      setDeleting(false)
    }
  }

  async function becomeOwner() {
    const { error } = await supabase.rpc('become_facility_owner')
    if (error) return setErr(errorText(error))
    await refresh()
    navigate('/my-facilities')
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-5xl space-y-4">
      {wizard && (
        <LevelWizard
          sport={wizard}
          onDone={(o) => onWizardDone(wizard, o)}
          onSkip={() => onWizardSkip(wizard)}
          onCancel={() => setWizard(null)}
        />
      )}
      <div>
        <h1 className="page-title">{onboarding ? 'נעים להכיר 👋' : 'הפרופיל שלי'}</h1>
        {onboarding && (
          <p className="text-sm text-ink-soft">
            כמה פרטים קצרים, ומנוע ההתאמה ימצא לך משחקים ברמה שלך, קרוב אליך ובשעות שנוחות לך.
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="space-y-4">
      <Card className="space-y-3">
        <Field label="שם מלא">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="טלפון נייד" hint="יוצג רק למארגן של אירוע שהצטרפת אליו, ולך כשאתה המארגן">
          <input className={inputClass} dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="050-1234567" />
        </Field>
      </Card>

      <Card className="space-y-3">
        <div>
          <div className="font-semibold">באילו ענפים אתה משחק?</div>
          <div className="text-xs text-ink-soft">ובאיזו רמה, בסולם 1–5 (כמו כוכבי הדירוג). שאלון קצר לכל ענף קובע רמת פתיחה, ומשם היא מתעדכנת לפי הדירוגים שתקבל/י משחקנים אחרים</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {sports.map((s) => (
            <Chip key={s.id} active={!!levels[s.id]} onClick={() => toggleSport(s)}>
              {s.emoji} {s.name_he}
            </Chip>
          ))}
        </div>
        {sports
          .filter((s) => levels[s.id])
          .map((s) => (
            <SportLevelCard
              key={s.id}
              sport={s}
              level={levels[s.id]}
              meta={meta[s.id]}
              peer={peer[s.id]}
              blockedUntil={retakeBlockedUntil(s.id)}
              onManual={(v) => {
                setLevels((p) => ({ ...p, [s.id]: v }))
                setMeta((p) => ({ ...p, [s.id]: { weight: MANUAL_WEIGHT, assessment: null, assessed_at: null, verified: false } }))
              }}
              onQuiz={() => setWizard(s)}
            />
          ))}
      </Card>

      </div>
      <div className="space-y-4">
      <Card className="space-y-3">
        <div className="font-semibold">איפה אתה גר / משחק בדרך כלל?</div>
        <MapPicker value={place} onChange={setPlace} emoji="🏠" height={200} />
        <Field label={`מרחק מקסימלי לאירועים: ${maxKm} ק"מ`}>
          <input
            type="range"
            min={2}
            max={60}
            step={1}
            value={maxKm}
            onChange={(e) => setMaxKm(Number(e.target.value))}
            className="w-full accent-[var(--color-accent)]"
          />
        </Field>
      </Card>

      <Card className="space-y-2">
        <div className="font-semibold">מתי נוח לך לשחק?</div>
        {['אמצע שבוע', 'סופ"ש'].map((group) => (
          <div key={group} className="flex items-center gap-2">
            <span className="w-20 text-sm text-ink-soft">{group}</span>
            {SLOTS.filter((s) => s.group === group).map((s) => (
              <Chip
                key={s.value}
                active={slots.includes(s.value)}
                onClick={() => setSlots((p) => (p.includes(s.value) ? p.filter((x) => x !== s.value) : [...p, s.value]))}
              >
                {s.label}
              </Chip>
            ))}
          </div>
        ))}
        <div className="text-xs text-ink-soft">בלי בחירה – נתייחס לכל השעות באופן שווה</div>
      </Card>

      </div>
      </div>

      <ErrorBox>{err}</ErrorBox>
      {saved && <div className="rounded-xl bg-brand-light px-3 py-2 text-sm text-brand-dark">נשמר ✓</div>}
      <div className="flex justify-center">
        <Button type="submit" variant="hero" className="w-64 py-3.5 text-lg" loading={busy}>
          {onboarding ? 'סיום והתחלה' : 'שמירה'}
        </Button>
      </div>

      {!onboarding && (
        <div className="mx-auto max-w-md">
          <PushCard />
        </div>
      )}

      {!onboarding && (
        <Card className="mx-auto max-w-md space-y-2">
          <div className="text-sm text-ink-soft">מחובר כ-{session?.user.email}</div>
          {profile?.role === 'user' && (
            <Button type="button" variant="secondary" className="w-full" onClick={becomeOwner}>
              🏟️ יש לי מתקן ספורט – הרשמה כבעל מתקן
            </Button>
          )}
          {(profile?.role === 'facility_owner' || profile?.role === 'admin') && (
            <Link to="/my-facilities" className="block">
              <Button type="button" variant="secondary" className="w-full">
                🏟️ המתקנים שלי
              </Button>
            </Link>
          )}
          <Link to="/about" className="block py-1 text-center text-sm text-brand-dark underline">
            איך SportMatch עובדת? · צור קשר
          </Link>
          <Button type="button" variant="ghost" className="w-full" onClick={() => void signOut()}>
            התנתקות
          </Button>
          <div className="flex justify-center gap-4 pt-1 text-xs text-ink-soft">
            <Link to="/privacy" className="underline">מדיניות פרטיות</Link>
            <Link to="/terms" className="underline">תנאי שימוש</Link>
          </div>
        </Card>
      )}

      {!onboarding && (
        <Card className="mx-auto max-w-md space-y-2">
          {!deleteOpen ? (
            <Button type="button" variant="danger" className="w-full" onClick={() => setDeleteOpen(true)}>
              מחיקת חשבון
            </Button>
          ) : (
            <>
              <div className="font-semibold text-red-700">מחיקת החשבון לצמיתות</div>
              <ul className="list-disc space-y-0.5 pr-5 text-sm text-ink-soft">
                <li>הפרופיל, הדירוגים וההיסטוריה שלך יימחקו ולא יהיה אפשר לשחזר אותם.</li>
                <li>אירועים עתידיים שאתה מארגן יבוטלו, והמשתתפים יקבלו הודעה.</li>
                <li>תצא מאירועים עתידיים שנרשמת אליהם, והמקום יעבור לרשימת ההמתנה.</li>
              </ul>
              <Field label='כדי לאשר, כתוב "מחיקה"'>
                <input className={inputClass} value={deleteText} onChange={(e) => setDeleteText(e.target.value)} />
              </Field>
              <ErrorBox>{deleteErr}</ErrorBox>
              <div className="flex gap-2">
                <Button type="button" variant="danger" className="flex-1" disabled={deleteText.trim() !== 'מחיקה'} loading={deleting} onClick={deleteAccount}>
                  מחיקה סופית
                </Button>
                <Button type="button" variant="ghost" onClick={() => { setDeleteOpen(false); setDeleteText('') }}>
                  ביטול
                </Button>
              </div>
            </>
          )}
        </Card>
      )}
    </form>
  )
}

function SportLevelCard({
  sport,
  level,
  meta,
  peer,
  blockedUntil,
  onManual,
  onQuiz,
}: {
  sport: Sport
  level: number
  meta?: LevelMeta
  peer?: PeerLevel
  blockedUntil: Date | null
  onManual: (v: number) => void
  onQuiz: () => void
}) {
  const res = meta?.assessment?.result
  const n = peer?.n_ratings ?? 0
  const provisional = !meta?.verified && n < PROVISIONAL_UNTIL
  const current = peer && n > 0 ? peer.level : level
  return (
    <div className="rounded-xl bg-mint p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-medium">
            {sport.emoji} {sport.name_he}
          </div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-2xl text-brand">{current.toFixed(1)}</span>
            <span className="text-xs text-ink-soft">{levelName(current)}</span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 text-[11px]">
          {meta?.verified ? (
            <span className="rounded-full bg-ok px-2 py-0.5 font-semibold text-white">✓ אומת במועדון</span>
          ) : provisional ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
              רמה זמנית · {n}/{PROVISIONAL_UNTIL} דירוגים
            </span>
          ) : (
            <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-ok">מבוסס על {n} דירוגים</span>
          )}
          {res && <span className="text-ink-soft">ודאות {CONFIDENCE_HE[res.confidence as keyof typeof CONFIDENCE_HE] ?? res.confidence}</span>}
        </div>
      </div>

      {peer && n > 0 && Math.abs(peer.level - level) >= 0.2 && (
        <div className="mt-2 text-[11px] text-ink-soft">
          הערכה עצמית {level.toFixed(1)} → אחרי {n} דירוגים {peer.level.toFixed(1)}
        </div>
      )}

      {meta?.verified ? (
        <div className="mt-2 text-[11px] text-ink-soft">
          הרמה אושרה על ידי מועדון מאומת ושווה כמו 8 דירוגים. שינוי עצמי של הרמה יבטל את האימות.
        </div>
      ) : res ? (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-ink-soft">
          <span>
            לפי השאלון · כנראה בין {res.low.toFixed(1)} ל-{res.high.toFixed(1)}
          </span>
          {blockedUntil ? (
            <span>אפשר לענות שוב מ-{blockedUntil.toLocaleDateString('he-IL')}</span>
          ) : (
            <button type="button" onClick={onQuiz} className="font-semibold text-brand underline-offset-2 hover:underline">
              לענות שוב
            </button>
          )}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={onQuiz}
            className="mt-2 flex w-full items-center justify-between rounded-xl bg-white px-3 py-2.5 text-start text-sm shadow-sm"
          >
            <span>
              <b className="text-brand">שאלון רמה (2 דק')</b>
              <span className="block text-[11px] text-ink-soft">רמה מדויקת יותר ומשחקים צמודים יותר מבחירה ידנית</span>
            </span>
            <span className="text-brand">←</span>
          </button>
          <div className="mt-2 text-[11px] text-ink-soft">או בחירה ידנית:</div>
          <div className="mt-1 grid grid-cols-4 gap-1" dir="ltr">
            {LEVELS.map((l) => (
              <button
                key={l.value}
                type="button"
                onClick={() => onManual(l.value)}
                className={`rounded-lg py-1.5 text-sm font-semibold ${
                  level === l.value ? 'bg-brand text-white' : 'bg-white text-ink-soft'
                }`}
                title={l.hint}
              >
                {l.label}
              </button>
            ))}
          </div>
          <div className="mt-1 text-[11px] text-ink-soft">
            {levelLabel(level)} · {levelHint(level)}
          </div>
        </>
      )}
    </div>
  )
}
