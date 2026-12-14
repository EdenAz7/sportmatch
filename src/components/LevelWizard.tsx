import { useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Sport } from '../lib/types'
import {
  COACHING,
  COMPETITION,
  FREQUENCY,
  RATING_CHOICES,
  SCENARIO,
  SKILL_ANSWERS,
  TRANSFER,
  YEARS,
  bankFor,
  type Choice,
} from '../engine/levelQuestions'
import {
  CONFIDENCE_HE,
  PROVISIONAL_UNTIL,
  assess,
  levelName,
  nextSkill,
  type AssessmentAnswers,
  type AssessmentResult,
} from '../engine/levelAssessment'
import { Button } from './ui'

export interface WizardOutcome {
  level: number
  weight: number
  answers: AssessmentAnswers
  result: AssessmentResult
}

type Step =
  | { kind: 'intro' }
  | { kind: 'choice'; key: 'years' | 'frequency' | 'coaching' | 'competition' | 'transfer' | 'scenario'; title: string; sub?: string; choices: Choice[] }
  | { kind: 'rating' }
  | { kind: 'skill' }
  | { kind: 'result' }

/**
 * Full-screen, one-question-per-screen self-assessment for one sport.
 * Background → official rating → adaptive skill ladder → scenario → result with confidence.
 */
export default function LevelWizard({
  sport,
  onDone,
  onSkip,
  onCancel,
}: {
  sport: Sport
  onDone: (o: WizardOutcome) => void
  /** skip the questionnaire and pick a band manually */
  onSkip?: () => void
  onCancel: () => void
}) {
  const bank = bankFor(sport.id)
  const [answers, setAnswers] = useState<AssessmentAnswers>({ skills: {} })
  const [history, setHistory] = useState<AssessmentAnswers[]>([])
  const [stage, setStage] = useState(0)

  // the fixed (non-skill) part of the flow
  const pre: Step[] = useMemo(() => {
    const s: Step[] = [
      { kind: 'intro' },
      { kind: 'choice', key: 'years', title: `כמה זמן את/ה משחק/ת ${sport.name_he}?`, choices: YEARS },
      { kind: 'choice', key: 'frequency', title: 'כמה פעמים את/ה משחק/ת בתקופה האחרונה?', choices: FREQUENCY },
      { kind: 'choice', key: 'coaching', title: 'למדת עם מאמן/ת?', choices: COACHING },
      { kind: 'choice', key: 'competition', title: 'מה הניסיון התחרותי שלך?', sub: 'הכי גבוה שהגעת אליו, גם אם זה היה מזמן', choices: COMPETITION },
    ]
    if (bank.transferQuestion) s.push({ kind: 'choice', key: 'transfer', title: bank.transferQuestion, choices: TRANSFER })
    if (bank.ratingSystem !== 'none') s.push({ kind: 'rating' })
    return s
  }, [sport, bank])

  const skillsDone = stage >= pre.length && !nextSkill(bank, answers)
  let step: Step
  if (stage < pre.length) step = pre[stage]
  else if (!skillsDone) step = { kind: 'skill' }
  else if (bank.scenario && answers.scenario === undefined)
    step = { kind: 'choice', key: 'scenario', title: bank.scenario, choices: SCENARIO }
  else step = { kind: 'result' }

  const result = step.kind === 'result' ? assess(sport.id, answers) : null
  const skill = step.kind === 'skill' ? nextSkill(bank, answers) : null

  // progress: background + ~4 skill questions + scenario
  const total = pre.length + Math.max(4, Object.keys(answers.skills).length + (skill ? 1 : 0)) + (bank.scenario ? 1 : 0)
  const done = Math.min(total, stage + Object.keys(answers.skills).length + (answers.scenario !== undefined ? 1 : 0))
  const pct = step.kind === 'result' ? 100 : Math.round((done / total) * 100)

  function answer(patch: Partial<AssessmentAnswers>, advance = true) {
    setHistory((h) => [...h, answers])
    setAnswers((a) => ({ ...a, ...patch, skills: { ...a.skills, ...patch.skills } }))
    if (advance && stage < pre.length) setStage((s) => s + 1)
  }

  function back() {
    if (!history.length) return onCancel()
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    // the fixed stages advance the stage counter; skill / scenario answers do not
    const wasSkillOrScenario =
      Object.keys(prev.skills).length !== Object.keys(answers.skills).length || prev.scenario !== answers.scenario
    if (!wasSkillOrScenario && stage > 0) setStage((s) => s - 1)
    setAnswers(prev)
  }

  function restart() {
    setAnswers({ skills: {} })
    setHistory([])
    setStage(1)
  }

  return createPortal(
    <div className="fixed inset-0 z-[2000] flex flex-col bg-[#f6f4f1]" dir="rtl" role="dialog" aria-label={`שאלון רמה – ${sport.name_he}`}>
      {/* header */}
      <div className="bg-brand px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] text-white">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <button type="button" onClick={back} className="rounded-full px-2 py-1 text-sm text-white/85 hover:bg-white/10">
            → חזרה
          </button>
          <div className="font-semibold">
            {sport.emoji} הרמה שלי ב{sport.name_he}
          </div>
          <button type="button" onClick={onCancel} className="rounded-full px-2 py-1 text-sm text-white/85 hover:bg-white/10" aria-label="סגירה">
            ✕
          </button>
        </div>
        <div className="mx-auto mt-2 h-1.5 max-w-xl overflow-hidden rounded-full bg-white/25">
          <div className="h-full rounded-full bg-white transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto max-w-xl">
          {step.kind === 'intro' && (
            <div className="space-y-4">
              <div className="text-5xl">{sport.emoji}</div>
              <h2 className="font-display text-2xl text-ink">בוא/י נמצא את הרמה האמיתית שלך</h2>
              <p className="text-ink-soft">
                כ-2 דקות. נשאל על הניסיון שלך ועל דברים שאת/ה עושה במגרש, ונתאים את השאלות לתשובות שלך.
                הרמה שתצא היא נקודת פתיחה: אחרי כל משחק השחקנים האחרים מדרגים, והרמה מתכווננת.
              </p>
              <ul className="space-y-2 rounded-2xl bg-white p-4 text-sm shadow-sm">
                <li>🎯 עונים על מה שקורה <b>במשחק אמיתי</b>, לא בחימום</li>
                <li>⬇️ לא בטוח/ה? בחר/י את התשובה הנמוכה. קל יותר לעלות מאשר לרדת</li>
                <li>🤝 רמה מדויקת = משחקים צמודים וכיפיים יותר לכולם</li>
              </ul>
              <Button type="button" className="w-full" onClick={() => setStage(1)}>
                מתחילים
              </Button>
              {onSkip && (
                <button type="button" onClick={onSkip} className="block w-full text-center text-sm text-ink-soft underline-offset-2 hover:underline">
                  דלג/י ובחר/י רמה ידנית
                </button>
              )}
            </div>
          )}

          {step.kind === 'choice' && (
            <Question title={step.title} sub={step.sub}>
              {step.choices.map((c) => (
                <Option
                  key={c.value}
                  label={c.label}
                  selected={answers[step.key] === c.value}
                  onClick={() => answer({ [step.key]: c.value })}
                />
              ))}
            </Question>
          )}

          {step.kind === 'rating' && bank.ratingSystem !== 'none' && (
            <Question title={RATING_CHOICES[bank.ratingSystem].title} sub="לא חובה. אם יש לך דירוג עדכני, זה עוזר לנו לדייק">
              <div className="grid grid-cols-4 gap-2" dir="ltr">
                {RATING_CHOICES[bank.ratingSystem].choices.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => answer({ rating: r })}
                    className={`rounded-xl border py-2.5 font-semibold ${answers.rating === r ? 'border-brand bg-brand text-white' : 'border-black/10 bg-white'}`}
                  >
                    {r.toFixed(1)}
                  </button>
                ))}
              </div>
              <Option label="אין לי דירוג כזה" selected={answers.rating === null} onClick={() => answer({ rating: null })} />
            </Question>
          )}

          {step.kind === 'skill' && skill && (
            <Question
              eyebrow={`שאלת כישורים ${Object.keys(answers.skills).length + 1}`}
              title={`במשחק אמיתי, את/ה ${skill.text}?`}
              sub={skill.hint}
            >
              {SKILL_ANSWERS.map((c) => (
                <Option key={c.value} label={c.label} onClick={() => answer({ skills: { [skill.id]: c.value } }, false)} />
              ))}
            </Question>
          )}

          {step.kind === 'result' && result && (
            <ResultView result={result} sport={sport} onSave={() => onDone({ level: result.level, weight: result.weight, answers, result })} onRestart={restart} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Question({ eyebrow, title, sub, children }: { eyebrow?: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="space-y-4">
      {eyebrow && <div className="text-xs font-semibold text-brand">{eyebrow}</div>}
      <h2 className="text-xl font-semibold leading-snug text-ink">{title}</h2>
      {sub && <p className="-mt-2 text-sm text-ink-soft">{sub}</p>}
      <div className="space-y-2">{children}</div>
    </div>
  )
}

function Option({ label, selected, onClick }: { label: string; selected?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`block w-full rounded-2xl border px-4 py-3.5 text-start font-medium shadow-sm transition active:scale-[0.99] ${
        selected ? 'border-brand bg-brand/5 text-brand' : 'border-black/5 bg-white text-ink hover:border-brand/40'
      }`}
    >
      {label}
    </button>
  )
}

function ResultView({ result, sport, onSave, onRestart }: { result: AssessmentResult; sport: Sport; onSave: () => void; onRestart: () => void }) {
  const pos = (x: number) => `${((x - 1) / 4) * 100}%`
  const bars = [
    ['ניסיון ורקע', result.parts.background],
    ['כישורים', result.parts.skills],
    ['השוואה לשחקן אחר', result.parts.scenario],
    ['דירוג רשמי', result.parts.official],
  ] as const
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white p-5 text-center shadow-md">
        <div className="text-sm text-ink-soft">הרמה ההתחלתית שלך ב{sport.name_he}</div>
        <div className="font-display text-6xl text-brand">{result.level.toFixed(1)}</div>
        <div className="font-semibold">{levelName(result.level)}</div>
        {/* scale with the plausible range */}
        <div className="relative mx-auto mt-4 h-2 max-w-sm rounded-full bg-line" dir="ltr">
          <div className="absolute h-2 rounded-full bg-brand/30" style={{ left: pos(result.low), width: `calc(${pos(result.high)} - ${pos(result.low)})` }} />
          <div className="absolute -top-1 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-brand shadow" style={{ left: pos(result.level) }} />
        </div>
        <div className="mx-auto mt-1 flex max-w-sm justify-between text-[11px] text-ink-soft" dir="ltr">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n}>{n}</span>
          ))}
        </div>
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-mint px-3 py-1 text-sm">
          ודאות {CONFIDENCE_HE[result.confidence]} · כנראה בין {result.low.toFixed(1)} ל-{result.high.toFixed(1)}
        </div>
      </div>

      <div className="space-y-2 rounded-2xl bg-white p-4 text-sm shadow-sm">
        <div className="font-semibold">ממה זה הורכב</div>
        {bars.map(([label, v]) =>
          v == null ? null : (
            <div key={label} className="flex items-center gap-2">
              <span className="w-32 shrink-0 text-ink-soft">{label}</span>
              <div className="h-2 flex-1 rounded-full bg-line" dir="ltr">
                <div className="h-2 rounded-full bg-accent" style={{ width: pos(v) }} />
              </div>
              <span className="w-8 text-end font-semibold">{v.toFixed(1)}</span>
            </div>
          ),
        )}
        {result.notes.map((n) => (
          <div key={n} className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            {n}
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white p-4 text-sm text-ink-soft shadow-sm">
        <b className="text-ink">מה קורה עכשיו?</b> עד {PROVISIONAL_UNTIL} דירוגים משחקנים אחרים, הרמה מסומנת כ"זמנית".
        כל דירוג אחרי משחק מזיז אותה. ההערכה הזאת שווה בערך {result.weight.toFixed(1).replace('.0', '')} דירוגים, כך שאחרי כמה משחקים
        הרמה נקבעת בעיקר לפי מה שקורה במגרש.
      </div>

      <div className="flex gap-2">
        <Button type="button" className="flex-1" onClick={onSave}>
          זאת הרמה שלי
        </Button>
        <Button type="button" variant="secondary" onClick={onRestart}>
          לענות מחדש
        </Button>
      </div>
    </div>
  )
}
