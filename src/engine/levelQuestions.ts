/**
 * Question banks for the initial self-assessment, per sport.
 *
 * Every level here is on the app's 1..5 scale (the same scale as the post-game star ratings).
 * A "skill" is a concrete, checkable ability ("can you…") with the level at which a typical
 * player has it consistently. The ladder is ordered from easy to hard and is walked adaptively.
 */

export interface Choice {
  label: string
  /** numeric code stored with the answers */
  value: number
}

export interface Skill {
  id: string
  text: string
  /** short clarification shown under the question */
  hint?: string
  /** level (1..5) at which a typical player does this consistently in a real game */
  level: number
}

export type RatingSystem = 'playtomic' | 'ntrp' | 'none'

export interface SportBank {
  sportId: number
  /** related sports whose experience transfers (shown as one question) */
  transferQuestion?: string
  /** "vs a reference player" scenario; omitted for sports without head-to-head (running, cycling) */
  scenario?: string
  ratingSystem: RatingSystem
  skills: Skill[]
}

// ---------------------------------------------------------------------------
// Shared background questions (wording is sport-neutral)
// ---------------------------------------------------------------------------

export const YEARS: Choice[] = [
  { label: 'פחות מחצי שנה', value: 0 },
  { label: 'חצי שנה עד שנתיים', value: 1 },
  { label: '2 עד 5 שנים', value: 2 },
  { label: '5 עד 10 שנים', value: 3 },
  { label: 'יותר מ-10 שנים', value: 4 },
]

export const FREQUENCY: Choice[] = [
  { label: 'פחות מפעם בחודש', value: 0 },
  { label: 'כמה פעמים בחודש', value: 1 },
  { label: 'בערך פעם בשבוע', value: 2 },
  { label: '2–3 פעמים בשבוע', value: 3 },
  { label: '4 פעמים בשבוע ומעלה', value: 4 },
]

export const COACHING: Choice[] = [
  { label: 'אף פעם לא', value: 0 },
  { label: 'כמה שיעורים בודדים', value: 1 },
  { label: 'התאמנתי עם מאמן באופן קבוע בעבר', value: 2 },
  { label: 'מתאמן/ת עם מאמן באופן קבוע היום', value: 3 },
]

export const COMPETITION: Choice[] = [
  { label: 'לא השתתפתי בתחרויות', value: 0 },
  { label: 'טורנירים חברתיים / של המועדון', value: 1 },
  { label: 'ליגה מאורגנת לחובבים', value: 2 },
  { label: 'ליגה או דירוג של איגוד (מחוזי / ארצי)', value: 3 },
  { label: 'מקצועני / נבחרת / ליגת על', value: 4 },
]

export const TRANSFER: Choice[] = [
  { label: 'לא', value: 0 },
  { label: 'כן, ברמה חובבנית', value: 1 },
  { label: 'כן, ברמה גבוהה / תחרותית', value: 2 },
]

export const SCENARIO: Choice[] = [
  { label: 'בדרך כלל מפסיד/ה בבירור', value: 0 },
  { label: 'מפסיד/ה, אבל צמוד', value: 1 },
  { label: 'פחות או יותר שקול', value: 2 },
  { label: 'מנצח/ת, אבל צמוד', value: 3 },
  { label: 'בדרך כלל מנצח/ת בבירור', value: 4 },
]

/** Answers to a skill question. "sometimes" counts half. */
export const SKILL_ANSWERS: Choice[] = [
  { label: 'כן, באופן קבוע', value: 2 },
  { label: 'לפעמים', value: 1 },
  { label: 'עוד לא', value: 0 },
]

const SCENARIO_RACKET =
  'מול שחקן/ית שמשחק/ת פעמיים בשבוע כבר כשנתיים, בלי רקע תחרותי – איך נגמר משחק ביניכם בדרך כלל?'
const SCENARIO_TEAM =
  'במשחק שכונתי מעורב, כשמחלקים קבוצות – איך את/ה ביחס לשחקן הממוצע במגרש?'

// ---------------------------------------------------------------------------
// Skill ladders. Levels: 1.5 ≈ beginner, 2.5 ≈ casual, 3.5 ≈ regular, 4.5 ≈ strong / competitive
// ---------------------------------------------------------------------------

const PADEL: SportBank = {
  sportId: 4,
  ratingSystem: 'playtomic',
  transferQuestion: 'שיחקת בעבר טניס, סקווש או ספורט מחבט אחר?',
  scenario: SCENARIO_RACKET,
  skills: [
    { id: 'pd_rally', text: 'מחזיק/ה ראלי איטי של 5 מכות ומעלה מהקו האחורי', level: 1.4 },
    { id: 'pd_serve', text: 'מגיש/ה ומחזיר/ה הגשה ברוב הפעמים', level: 1.8 },
    { id: 'pd_backwall', text: 'מחזיר/ה כדור שחזר מהזכוכית האחורית', hint: 'נותן/ת לכדור לפגוע בקיר ומכה אחריו, בלי לחבוט מוקדם', level: 2.4 },
    { id: 'pd_volley', text: 'משחק/ת וולה ליד הרשת, פורהנד ובקהנד, בשליטה', level: 2.8 },
    { id: 'pd_lob', text: 'מרים/ה לוב מכוון מעל זוג שעומד ברשת ועולה לרשת אחריו', level: 3.2 },
    { id: 'pd_bandeja', text: 'בנדחה מהרשת שמשאירה אותך ברשת', hint: 'מכה עליונה עם חיתוך, לא סמאש', level: 3.6 },
    { id: 'pd_double', text: 'מחזיר/ה כדור מקיר כפול (צד + אחורי) ומבצע/ת באחה (bajada) מהזכוכית', level: 4.0 },
    { id: 'pd_vibora', text: 'ויבורה או סמאש שיוצא מהמגרש (x3 / x4)', level: 4.4 },
    { id: 'pd_tactics', text: 'בונה נקודה טקטית: משנה קצב, מחכה לכדור הנכון ומתאם תנועה עם השותף', level: 4.7 },
  ],
}

const TENNIS: SportBank = {
  sportId: 3,
  ratingSystem: 'ntrp',
  transferQuestion: 'שיחקת בעבר פאדל, סקווש או ספורט מחבט אחר?',
  scenario: SCENARIO_RACKET,
  skills: [
    { id: 'tn_rally', text: 'מחזיק/ה ראלי איטי מהקו האחורי במרכז המגרש', level: 1.4 },
    { id: 'tn_serve', text: 'מכניס/ה הגשה ראשונה או שנייה ברוב הפעמים', level: 1.9 },
    { id: 'tn_fh', text: 'פורהנד בכיוון שבחרת (אלכסון / לאורך הקו) ברוב הפעמים', level: 2.5 },
    { id: 'tn_bh', text: 'בקהנד יציב שלא נשבר בראלי בקצב בינוני', level: 2.9 },
    { id: 'tn_net', text: 'עולה לרשת וסוגר/ת נקודה בוולה', level: 3.3 },
    { id: 'tn_spin', text: 'משתמש/ת בספין (טופספין / חיתוך) בכוונה כדי לשנות קצב', level: 3.7 },
    { id: 'tn_serve2', text: 'הגשה ראשונה חזקה ושנייה עם ספין שאפשר לסמוך עליה תחת לחץ', level: 4.1 },
    { id: 'tn_pattern', text: 'משחק/ת לפי תבנית: בונה נקודה ותוקף/ת חולשה של היריב', level: 4.5 },
  ],
}

const FOOTBALL_SKILLS: Skill[] = [
  { id: 'fb_pass', text: 'מוסר/ת ומקבל/ת מסירה קצרה בשליטה', level: 1.4 },
  { id: 'fb_shot', text: 'בועט/ת לשער לכיוון שבחרת', level: 1.9 },
  { id: 'fb_weak', text: 'משתמש/ת ברגל החלשה למסירה ולבעיטה', level: 2.6 },
  { id: 'fb_control', text: 'עוצר/ת כדור גבוה באוויר ושומר/ת עליו תחת לחץ', level: 3.0 },
  { id: 'fb_1v1', text: 'עובר/ת שחקן אחד על אחד', level: 3.4 },
  { id: 'fb_fitness', text: 'מחזיק/ה קצב גבוה לאורך משחק של שעה ומעלה', level: 3.7 },
  { id: 'fb_vision', text: 'משחק/ת עם הראש למעלה: מיקום בלי כדור ומסירות עומק בתזמון', level: 4.2 },
]

const FOOTBALL: SportBank = {
  sportId: 1,
  ratingSystem: 'none',
  transferQuestion: 'שיחקת בעבר כדורגל במסגרת מאורגנת (מחלקת נוער, קבוצה)?',
  scenario: SCENARIO_TEAM,
  skills: FOOTBALL_SKILLS,
}

const BEACH_SOCCER: SportBank = {
  sportId: 8,
  ratingSystem: 'none',
  transferQuestion: 'שיחקת בעבר כדורגל במסגרת מאורגנת (מחלקת נוער, קבוצה)?',
  scenario: SCENARIO_TEAM,
  skills: [
    { id: 'bs_pass', text: 'מוסר/ת ומקבל/ת מסירה על החול בלי לאבד את הכדור', level: 1.4 },
    { id: 'bs_lift', text: 'מרים/ה את הכדור מהחול לעצמך (הרמה ברגל)', level: 2.1 },
    { id: 'bs_volley', text: 'בועט/ת וולה מהאוויר לכיוון השער', level: 2.7 },
    { id: 'bs_juggle', text: 'מסירות באוויר עם חבר בלי שהכדור נוגע בחול', level: 3.2 },
    { id: 'bs_fitness', text: 'מחזיק/ה קצב ספרינטים על החול לאורך כל המשחק', level: 3.6 },
    { id: 'bs_bicycle', text: 'בעיטת מספרת / אופניים מכוונת', level: 4.2 },
  ],
}

const BASKETBALL: SportBank = {
  sportId: 2,
  ratingSystem: 'none',
  transferQuestion: 'שיחקת בעבר כדורסל במסגרת מאורגנת (מחלקת נוער, קבוצה)?',
  scenario: SCENARIO_TEAM,
  skills: [
    { id: 'bb_dribble', text: 'כדרור ביד החזקה תוך כדי הליכה וריצה', level: 1.4 },
    { id: 'bb_layup', text: 'לייאפ מהצד החזק', level: 1.9 },
    { id: 'bb_weak', text: 'כדרור ולייאפ גם ביד החלשה', level: 2.6 },
    { id: 'bb_ft', text: 'קולע/ת לפחות חצי מזריקות העונשין', level: 3.0 },
    { id: 'bb_pnr', text: 'משחק/ת פיק אנד רול ויודע/ת מתי למסור ומתי לסיים', level: 3.5 },
    { id: 'bb_three', text: 'קליעה מחוץ לקשת בקצב משחק, לא רק באימון', level: 3.9 },
    { id: 'bb_defense', text: 'הגנה אישית: נשאר/ת מול השחקן, עזרה וחזרה', level: 4.3 },
  ],
}

const VOLLEYBALL: SportBank = {
  sportId: 5,
  ratingSystem: 'none',
  transferQuestion: 'שיחקת בעבר כדורעף מאורגן (קבוצה, ליגת חופים)?',
  scenario: SCENARIO_TEAM,
  skills: [
    { id: 'vb_bump', text: 'קבלה באמות (באמפ) שמגיעה לחבר לקבוצה', level: 1.4 },
    { id: 'vb_serve', text: 'מכניס/ה הגשה תחתונה למגרש ברוב הפעמים', level: 1.8 },
    { id: 'vb_set', text: 'הגבהה באצבעות (סט) מדויקת לחבר', level: 2.6 },
    { id: 'vb_overserve', text: 'הגשה עליונה שנכנסת ברוב הפעמים', level: 3.0 },
    { id: 'vb_spike', text: 'הנחתה עם ריצת גישה ותזמון קפיצה', level: 3.5 },
    { id: 'vb_block', text: 'חסימה ברשת וקריאת התוקף', level: 3.9 },
    { id: 'vb_jumpserve', text: 'הגשת קפיצה או הגשה צפה מכוונת', level: 4.4 },
  ],
}

const RUNNING: SportBank = {
  sportId: 6,
  ratingSystem: 'none',
  skills: [
    { id: 'rn_5k', text: 'רץ/ה 5 ק"מ בלי לעצור', level: 1.5 },
    { id: 'rn_10k', text: 'רץ/ה 10 ק"מ בלי לעצור', level: 2.3 },
    { id: 'rn_5k30', text: '5 ק"מ מתחת ל-30 דקות', level: 2.7 },
    { id: 'rn_5k25', text: '5 ק"מ מתחת ל-25 דקות', level: 3.2 },
    { id: 'rn_half', text: 'סיימת חצי מרתון (21.1 ק"מ)', level: 3.5 },
    { id: 'rn_5k22', text: '5 ק"מ מתחת ל-22 דקות', level: 3.9 },
    { id: 'rn_5k19', text: '5 ק"מ מתחת ל-19 דקות', level: 4.5 },
  ],
}

const CYCLING: SportBank = {
  sportId: 7,
  ratingSystem: 'none',
  skills: [
    { id: 'cy_30', text: 'רוכב/ת 30 ק"מ ברצף', level: 1.6 },
    { id: 'cy_group', text: 'רוכב/ת בקבוצה צמוד לגלגל של מי שלפניך (דראפטינג)', level: 2.4 },
    { id: 'cy_60', text: 'רוכב/ת 60 ק"מ עם עליות', level: 2.9 },
    { id: 'cy_25', text: 'ממוצע 25 קמ"ש ומעלה במישור', level: 3.3 },
    { id: 'cy_100', text: 'רכיבה של 100 ק"מ ומעלה', level: 3.7 },
    { id: 'cy_30kmh', text: 'ממוצע 30 קמ"ש ומעלה במישור / מחזיק/ה קצב בדבוקה מהירה', level: 4.3 },
  ],
}

export const BANKS: Record<number, SportBank> = Object.fromEntries(
  [FOOTBALL, BASKETBALL, TENNIS, PADEL, VOLLEYBALL, RUNNING, CYCLING, BEACH_SOCCER].map((b) => [b.sportId, b]),
)

/** Generic fallback for sports added later without a bank */
export function bankFor(sportId: number): SportBank {
  return (
    BANKS[sportId] ?? {
      sportId,
      ratingSystem: 'none',
      scenario: SCENARIO_TEAM,
      skills: [],
    }
  )
}

/** Official ratings: Playtomic 0..7 and USTA NTRP 1.5..7.0, as choices */
export const RATING_CHOICES: Record<Exclude<RatingSystem, 'none'>, { title: string; choices: number[] }> = {
  playtomic: { title: 'יש לך רמה ב-Playtomic?', choices: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7] },
  ntrp: { title: 'יש לך דירוג NTRP / רמה ממועדון טניס?', choices: [1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7] },
}
