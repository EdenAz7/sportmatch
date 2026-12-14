import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../components/ui'

// TODO before launch: a real support mailbox on the app's own domain, and a lawyer's review of both texts.
export const SUPPORT_EMAIL = 'support@sportmatch.co.il'
const UPDATED = '4 בדצמבר 2026'

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="page-title">{title}</h1>
      <Card className="legal space-y-3 text-sm leading-relaxed">
        <p className="text-xs text-ink-soft">עודכן לאחרונה: {UPDATED}</p>
        {children}
        <p>
          שאלות? כתבו לנו: <a className="text-brand underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </p>
      </Card>
      <div className="flex justify-center gap-4 text-sm">
        <Link className="text-brand-dark underline" to="/privacy">מדיניות פרטיות</Link>
        <Link className="text-brand-dark underline" to="/terms">תנאי שימוש</Link>
      </div>
    </div>
  )
}

const H = ({ children }: { children: ReactNode }) => <h2 className="pt-2 font-display text-lg text-brand">{children}</h2>

export function Privacy() {
  return (
    <LegalPage title="מדיניות פרטיות">
      <p>
        SportMatch עוזרת למצוא שותפים ומשחקי ספורט קרובים. כדי לעשות את זה אנחנו אוספים מעט מידע, ומשתמשים בו רק כדי להפעיל את
        השירות. אנחנו לא מוכרים מידע אישי.
      </p>
      <H>איזה מידע אנחנו אוספים</H>
      <ul className="list-disc space-y-1 pr-5">
        <li>פרטי חשבון: שם, אימייל וסיסמה מוצפנת.</li>
        <li>פרטי פרופיל: מספר טלפון נייד, עיר ומיקום בית משוער, ענפים ורמה, שעות מועדפות ומרחק מקסימלי.</li>
        <li>מיקום נוכחי: רק אם אישרתם, ורק כדי להציג משחקים קרובים. המיקום הנוכחי לא נשמר בשרת.</li>
        <li>פעילות באפליקציה: אירועים שיצרתם או הצטרפתם אליהם, דירוגים שנתתם וקיבלתם, נוכחות ותשלומים שסומנו.</li>
        <li>התראות: מזהה מכשיר לשליחת התראות Push, אם אישרתם.</li>
        <li>נתוני שימוש: אילו מסכים נצפו ופעולות מרכזיות, דרך Google Analytics, כדי לשפר את האפליקציה.</li>
      </ul>
      <H>מי רואה את המידע</H>
      <ul className="list-disc space-y-1 pr-5">
        <li>משתמשים אחרים רואים את השם, העיר, הרמה והדירוג שלכם.</li>
        <li>מספר הטלפון מוצג רק למארגן של אירוע שהצטרפתם אליו, ולמשתתפים באירוע שאתם מארגנים.</li>
        <li>בעלי מתקנים רואים את המשחקים שנקבעו במתקן שלהם.</li>
        <li>
          ספקי שירות שמפעילים עבורנו את המערכת: Supabase (שרת ובסיס נתונים, באירופה), Google Analytics, ו-OpenStreetMap
          לחיפוש כתובות.
        </li>
      </ul>
      <H>כמה זמן נשמר המידע</H>
      <p>כל עוד החשבון פעיל. אחרי מחיקת חשבון, המידע האישי נמחק. דיווחים על הפרות נשמרים ללא פרטים מזהים לצורך בטיחות.</p>
      <H>הזכויות שלכם</H>
      <p>
        אפשר לעיין במידע ולתקן אותו במסך הפרופיל. אפשר למחוק את החשבון בכל רגע מתוך מסך הפרופיל, בכפתור "מחיקת חשבון", או
        לבקש מחיקה באימייל. זה כולל את הזכויות לפי חוק הגנת הפרטיות, התשמ"א-1981.
      </p>
      <H>ילדים</H>
      <p>השירות מיועד לבני 16 ומעלה.</p>
    </LegalPage>
  )
}

export function Terms() {
  return (
    <LegalPage title="תנאי שימוש">
      <p>השימוש ב-SportMatch מותנה בתנאים האלה. ההרשמה לאפליקציה מהווה הסכמה להם.</p>
      <H>התנהגות</H>
      <ul className="list-disc space-y-1 pr-5">
        <li>אין אפס סובלנות לתוכן פוגעני, הטרדה, אלימות, אפליה, ספאם או התחזות, באירועים, בשמות ובתיאורים.</li>
        <li>אפשר לדווח על משתמש או אירוע בכפתור 🚩, ולחסום משתמש. אנחנו בודקים דיווחים תוך 24 שעות ומסירים תוכן או חוסמים משתמשים שמפרים את התנאים.</li>
        <li>מארגנים אחראים לפרטים שפרסמו: מקום, שעה, מחיר ומדיניות התשלום.</li>
      </ul>
      <H>משחקים ובטיחות</H>
      <p>
        SportMatch מחברת בין שחקנים ואינה מארגנת את המשחקים בעצמה. ההשתתפות בפעילות ספורטיבית היא באחריות המשתתפים. מומלץ לוודא
        כשירות גופנית ולהיפגש במקומות ציבוריים.
      </p>
      <H>תשלומים וביטולים</H>
      <p>
        התשלום על משחק עובר ישירות בין המשתתף למארגן (למשל ב-Bit). מדיניות הביטול באפליקציה: ביטול עד 24 שעות לפני המשחק מזכה
        בהחזר מלא, ביטול מאוחר יותר מזכה ב-50%, ואי אפשר לבטל פחות מ-3 שעות לפני.
      </p>
      <H>חשבון</H>
      <p>אפשר למחוק את החשבון בכל זמן מתוך מסך הפרופיל. אנחנו רשאים להשעות חשבון שמפר את התנאים.</p>
    </LegalPage>
  )
}
