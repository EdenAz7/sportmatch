/**
 * Initial level self-assessment.
 *
 * Instead of "pick 1-2 / 2-3 / 3-4 / 4-5", the player answers a short adaptive questionnaire per sport:
 *   1. background  – years, frequency, coaching, competition, related sports, official rating
 *   2. skill ladder – concrete "can you…" abilities, walked adaptively from the background estimate
 *   3. a head-to-head scenario against a described reference player
 *
 * The result is a level on the app's 1..5 scale AND a confidence, expressed as a prior weight k:
 * the number of peer ratings the self-assessment is worth. The server blends
 *   level = (k·self + Σ peer skill) / (k + n)
 * so a thorough, consistent answer moves slowly, and a sloppy or contradictory one is quickly
 * overridden by peers. Anti-inflation caps keep 4.5+ for players with competitive evidence.
 */
import { bankFor, type RatingSystem, type Skill, type SportBank } from './levelQuestions'

export interface AssessmentAnswers {
  years?: number
  frequency?: number
  coaching?: number
  competition?: number
  transfer?: number
  /** official rating in the sport's own system (Playtomic 0..7, NTRP 1.5..7); null = "I don't have one" */
  rating?: number | null
  scenario?: number
  /** skill id -> 2 yes / 1 sometimes / 0 not yet */
  skills: Record<string, number>
}

export interface AssessmentResult {
  level: number
  /** prior weight: how many peer ratings this self-assessment is worth (1..4; club verification = 8) */
  weight: number
  confidence: 'low' | 'medium' | 'high'
  /** plausible range shown to the user */
  low: number
  high: number
  /** the parts the result was built from, for transparency */
  parts: { background: number; skills: number | null; scenario: number | null; official: number | null }
  /** human-readable notes (Hebrew) – why the result is what it is */
  notes: string[]
  /** contradictions in the skill ladder (yes on a harder skill after "not yet" on an easier one) */
  inversions: number
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const round1 = (x: number) => Math.round(x * 10) / 10

// ---------------------------------------------------------------------------
// Background estimate
// ---------------------------------------------------------------------------

const YEARS_BASE = [1.3, 1.9, 2.6, 3.1, 3.4]
const FREQ_ADJ = [-0.4, -0.2, 0, 0.2, 0.35]
const COACH_ADJ = [0, 0.1, 0.25, 0.35]
const COMP_ADJ = [0, 0.1, 0.4, 0.8, 1.2]

export function backgroundEstimate(a: AssessmentAnswers): number {
  const years = a.years ?? 1
  let x = YEARS_BASE[years] + FREQ_ADJ[a.frequency ?? 2] + COACH_ADJ[a.coaching ?? 0] + COMP_ADJ[a.competition ?? 0]
  // related experience (tennis → padel, youth club → football) matters most for newcomers
  const t = a.transfer ?? 0
  x += years <= 1 ? [0, 0.3, 0.7][t] : [0, 0.1, 0.2][t]
  return clamp(x, 1, 5)
}

// ---------------------------------------------------------------------------
// Official ratings → 1..5
// ---------------------------------------------------------------------------

type Knots = [number, number][]
const PLAYTOMIC: Knots = [[0, 1], [1, 1.5], [2, 2.2], [3, 2.9], [4, 3.6], [5, 4.2], [6, 4.7], [7, 5]]
const NTRP: Knots = [[1.5, 1], [2, 1.4], [2.5, 1.9], [3, 2.6], [3.5, 3.2], [4, 3.7], [4.5, 4.2], [5, 4.6], [5.5, 4.85], [7, 5]]

function interp(k: Knots, x: number): number {
  if (x <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) {
      const [x0, y0] = k[i - 1]
      const [x1, y1] = k[i]
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)
    }
  }
  return k[k.length - 1][1]
}

export function officialToLevel(system: RatingSystem, rating: number): number | null {
  if (system === 'playtomic') return interp(PLAYTOMIC, rating)
  if (system === 'ntrp') return interp(NTRP, rating)
  return null
}

// ---------------------------------------------------------------------------
// Adaptive skill ladder
// ---------------------------------------------------------------------------

/** Where to start the ladder: the first skill at or above (estimate − 0.6) */
export function startIndex(skills: Skill[], estimate: number): number {
  const i = skills.findIndex((s) => s.level >= estimate - 0.6)
  return i < 0 ? skills.length - 1 : i
}

/**
 * Next skill to ask, or null when the ladder is done.
 * Up from the start until two answers in a row are not a clear "yes" (a "not yet" on the very first
 * question stops the climb at once); if the first answer is not "yes", also walk down until a "yes".
 */
export function nextSkill(bank: SportBank, a: AssessmentAnswers): Skill | null {
  const sk = bank.skills
  if (!sk.length) return null
  const s = startIndex(sk, backgroundEstimate(a))
  let misses = 0
  for (let i = s; i < sk.length; i++) {
    const v = a.skills[sk[i].id]
    if (v === undefined) return sk[i]
    if (i === s && v === 0) break // too hard already: only walk down
    misses = v === 2 ? 0 : misses + 1
    if (misses >= 2) break
  }
  if (a.skills[sk[s].id] !== 2) {
    for (let i = s - 1; i >= 0; i--) {
      const v = a.skills[sk[i].id]
      if (v === undefined) return sk[i]
      if (v === 2) break
    }
  }
  return null
}

/** Fill in the unasked rungs: below the lowest asked "yes" → yes, everything else unasked → no */
export function completedLadder(bank: SportBank, a: AssessmentAnswers): number[] {
  const sk = bank.skills
  const asked = sk.map((s) => a.skills[s.id])
  let lowestYes = asked.findIndex((v) => v === 2)
  if (lowestYes < 0) lowestYes = 0
  return asked.map((v, i) => (v !== undefined ? v : i < lowestYes ? 2 : 0))
}

/**
 * Continuous estimate from the ladder: start at 1.0 and add each rung's gap, weighted by the answer
 * (yes = full, sometimes = half). Clearing the whole ladder adds a small bonus (the top is "at least").
 */
export function skillEstimate(bank: SportBank, a: AssessmentAnswers): number | null {
  const sk = bank.skills
  if (!sk.length || !Object.keys(a.skills).length) return null
  const vals = completedLadder(bank, a)
  let x = 1
  let prev = 1
  sk.forEach((s, i) => {
    x += (vals[i] / 2) * (s.level - prev)
    prev = s.level
  })
  if (vals.every((v) => v === 2)) x += 0.3
  return clamp(x, 1, 5)
}

export function countInversions(bank: SportBank, a: AssessmentAnswers): number {
  const vals = bank.skills.map((s) => a.skills[s.id])
  let n = 0
  for (let i = 0; i < vals.length; i++)
    for (let j = i + 1; j < vals.length; j++) if (vals[i] === 0 && vals[j] === 2) n++
  return n
}

// ---------------------------------------------------------------------------
// Final result
// ---------------------------------------------------------------------------

const SCENARIO_LEVEL = [2.2, 2.7, 3.1, 3.5, 3.9]

export function assess(sportId: number, a: AssessmentAnswers): AssessmentResult {
  const bank = bankFor(sportId)
  const notes: string[] = []
  const background = backgroundEstimate(a)
  const skills = skillEstimate(bank, a)
  const scenario = bank.scenario && a.scenario != null ? SCENARIO_LEVEL[a.scenario] : null
  const official = a.rating != null ? officialToLevel(bank.ratingSystem, a.rating) : null
  const inversions = countInversions(bank, a)

  // weighted blend of what we have
  const parts: [number, number][] = [[background, 0.25]]
  if (skills != null) parts.push([skills, 0.55])
  if (scenario != null) parts.push([scenario, 0.2])
  const wsum = parts.reduce((s, [, w]) => s + w, 0)
  let level = parts.reduce((s, [x, w]) => s + x * w, 0) / wsum
  if (official != null) {
    level = 0.6 * official + 0.4 * level
    notes.push('הדירוג הרשמי שציינת קיבל משקל גבוה')
  }

  // anti-inflation caps / floors from hard evidence
  const comp = a.competition ?? 0
  if (comp <= 1 && official == null && level > 4.3) {
    level = 4.3
    notes.push('רמה 4.5 ומעלה נפתחת אחרי ניסיון תחרותי או דירוגי עמיתים')
  }
  if ((a.years ?? 1) === 0 && (a.transfer ?? 0) === 0 && level > 3) {
    level = 3
    notes.push('בחצי השנה הראשונה הרמה ההתחלתית מוגבלת ל-3. דירוגי השחקנים יעלו אותה מהר אם צריך')
  }
  if (comp === 3 && level < 3.6) {
    level = 3.6
    notes.push('שחקני ליגה מתחילים מ-3.6 לפחות')
  }
  if (comp === 4 && level < 4.3) level = 4.3

  // confidence = prior weight
  let weight = 2
  const answeredSkills = Object.keys(a.skills).length
  if (answeredSkills >= 3) weight += 0.5
  if (scenario != null) weight += 0.5
  if (official != null) weight += 1
  if (inversions) {
    weight -= Math.min(1.5, 0.75 * inversions)
    notes.push('חלק מהתשובות סותרות זו את זו, לכן הרמה תתעדכן מהר יותר לפי דירוגי השחקנים')
  }
  if (skills != null && Math.abs(skills - background) > 1.1) {
    weight -= 1
    notes.push('יש פער בין הניסיון שלך לבין הכישורים שסימנת, לכן הביטחון בהערכה נמוך יותר')
  }
  weight = clamp(weight, 1, 4)
  const confidence = weight >= 3.5 ? 'high' : weight >= 2.5 ? 'medium' : 'low'
  const spread = 0.9 / Math.sqrt(weight)
  level = round1(clamp(level, 1, 5))

  return {
    level,
    weight,
    confidence,
    low: round1(clamp(level - spread, 1, 5)),
    high: round1(clamp(level + spread, 1, 5)),
    parts: {
      background: round1(background),
      skills: skills == null ? null : round1(skills),
      scenario,
      official: official == null ? null : round1(official),
    },
    notes,
    inversions,
  }
}

/** Prior weight for a manual pick (skipped the questionnaire): worth only 1.5 peer ratings */
export const MANUAL_WEIGHT = 1.5

/** Peer ratings needed before the level stops being "provisional" */
export const PROVISIONAL_UNTIL = 5

/** Days between full retakes of the questionnaire */
export const RETAKE_DAYS = 30

export const CONFIDENCE_HE: Record<AssessmentResult['confidence'], string> = {
  low: 'נמוכה',
  medium: 'בינונית',
  high: 'גבוהה',
}

/** Level descriptors on the 1..5 scale, used on the result screen */
export function levelName(level: number): string {
  if (level < 2) return 'מתחיל/ה'
  if (level < 2.8) return 'חובב/ת'
  if (level < 3.5) return 'שחקן/ית קבוע/ה'
  if (level < 4.2) return 'מתקדם/ת'
  return 'חזק/ה / תחרותי/ת'
}
