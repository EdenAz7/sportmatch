import { Link } from 'react-router-dom'
import { Card } from '../components/ui'
import { SUPPORT_EMAIL } from './Legal'

const MATCH_FACTORS = [
  ['🏅', 'ענף', 'משחקים בענפים שבחרת בפרופיל'],
  ['📶', 'רמה', 'משחקים ברמה קרובה לשלך. הרמה מתעדכנת לפי הדירוגים שתקבל'],
  ['📍', 'מרחק', 'כמה קרוב המשחק אליך או לבית'],
  ['🕒', 'זמן', 'משחקים בשעות שסימנת כנוחות'],
  ['⭐', 'אמינות', 'שחקנים ספורטיביים שמגיעים בזמן'],
  ['🤝', 'היכרות', 'שחקנים ששיחקת איתם בעבר'],
] as const

export default function About() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="page-title">איך SportMatch עובדת?</h1>
      <Card className="space-y-2 text-sm">
        <p>
          לכל משחק פתוח אנחנו מחשבים אחוז התאמה אישי. ככל שהאחוז גבוה יותר, כך המשחק מתאים לך יותר. ההמלצות משתפרות עם הזמן,
          לפי המשחקים שאנשים באמת מצטרפים אליהם.
        </p>
      </Card>
      <div className="grid gap-2 lg:grid-cols-3 lg:gap-3">
        {MATCH_FACTORS.map(([icon, title, text]) => (
          <Card key={title} className="flex gap-3">
            <div className="text-2xl">{icon}</div>
            <div>
              <div className="font-semibold">{title}</div>
              <div className="text-sm text-ink-soft">{text}</div>
            </div>
          </Card>
        ))}
      </div>
      <Card className="space-y-2 text-sm">
        <div className="font-semibold">קבוצות מאוזנות</div>
        <p>המארגן יכול לחלק את המשתתפים לקבוצות בלחיצה, כך שהרמות בכל קבוצה יהיו כמה שיותר שוות.</p>
        <div className="font-semibold">ביטולים ורשימת המתנה</div>
        <p>
          ביטול חינם עד 24 שעות לפני המשחק. בין 24 ל-3 שעות לפני יש החזר של 50%. ב-3 השעות האחרונות אי אפשר לבטל. כשמשחק מלא
          נכנסים לרשימת המתנה, וכשמתפנה מקום הראשון בתור נכנס אוטומטית ומקבל התראה.
        </p>
        <div className="font-semibold">בטיחות</div>
        <p>אפשר לדווח על שחקן או אירוע בכפתור 🚩 ולחסום שחקן. אנחנו בודקים כל דיווח תוך 24 שעות.</p>
        <div className="font-semibold">צור קשר</div>
        <p>
          <a className="text-brand underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>{' '}
          · <Link className="underline" to="/privacy">מדיניות פרטיות</Link> · <Link className="underline" to="/terms">תנאי שימוש</Link>
        </p>
      </Card>
    </div>
  )
}
