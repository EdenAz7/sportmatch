import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { errorText, supabase } from '../lib/supabase'
import { track } from '../lib/analytics'
import { Button, Chip, ErrorBox, inputClass } from './ui'

const REASONS = [
  ['abuse', 'התנהגות פוגענית'],
  ['inappropriate', 'תוכן לא הולם'],
  ['spam', 'ספאם או פרסום'],
  ['fake', 'פרופיל או אירוע מזויף'],
  ['no_show', 'לא הגיע שוב ושוב'],
  ['other', 'אחר'],
] as const

type Reason = (typeof REASONS)[number][0]

export interface ReportTarget {
  userId?: string
  userName?: string
  eventId?: string
}

/** Bottom sheet for reporting a user or an event, with an option to block the user too (App Store 1.2) */
export default function ReportSheet({ target, onClose }: { target: ReportTarget; onClose: (blocked: boolean) => void }) {
  const { session } = useAuth()
  const [reason, setReason] = useState<Reason | null>(null)
  const [details, setDetails] = useState('')
  const [block, setBlock] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const me = session?.user.id
  const aboutUser = !!target.userId

  async function submit() {
    if (!me) return setErr('צריך להתחבר כדי לדווח')
    if (!reason) return setErr('נא לבחור סיבה')
    setBusy(true)
    setErr('')
    try {
      const { error } = await supabase.from('user_reports').insert({
        reporter_id: me,
        reported_user_id: target.userId ?? null,
        event_id: target.eventId ?? null,
        reason,
        details: details.trim() || null,
      })
      if (error) throw error
      if (block && target.userId) {
        const { error: e2 } = await supabase.from('user_blocks').upsert({ blocker_id: me, blocked_id: target.userId })
        if (e2) throw e2
      }
      track('report_sent', { reason, blocked: block })
      setDone(true)
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 lg:items-center" onClick={() => onClose(false)}>
      <div className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 pb-8 shadow-xl lg:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        {done ? (
          <>
            <div className="text-center text-4xl">🙏</div>
            <div className="text-center font-display text-xl text-brand">תודה, הדיווח התקבל</div>
            <p className="text-center text-sm text-ink-soft">
              צוות SportMatch יבדוק אותו תוך 24 שעות.
              {block && ` ${target.userName ?? 'המשתמש'} נחסם ולא יוכל להצטרף לאירועים שלך.`}
            </p>
            <Button className="w-full" onClick={() => onClose(block)}>
              סגירה
            </Button>
          </>
        ) : (
          <>
            <div className="font-display text-xl text-brand">
              {aboutUser ? `דיווח על ${target.userName ?? 'משתמש'}` : 'דיווח על האירוע'}
            </div>
            <div className="flex flex-wrap gap-2">
              {REASONS.map(([v, label]) => (
                <Chip key={v} active={reason === v} onClick={() => setReason(v)}>
                  {label}
                </Chip>
              ))}
            </div>
            <textarea
              className={`${inputClass} min-h-20`}
              placeholder="פרטים נוספים (לא חובה)"
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
            {aboutUser && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} className="h-4 w-4 accent-[var(--color-brand)]" />
                לחסום גם את {target.userName ?? 'המשתמש'}
              </label>
            )}
            <ErrorBox>{err}</ErrorBox>
            <div className="flex gap-2">
              <Button className="flex-1" loading={busy} onClick={submit}>
                שליחת דיווח
              </Button>
              <Button variant="ghost" onClick={() => onClose(false)}>
                ביטול
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
