import { useState } from 'react'
import { Link } from 'react-router-dom'
import { analyticsConsent, setAnalyticsConsent } from '../lib/analytics'

/** One-time question before Google Analytics is loaded */
export default function ConsentBanner() {
  const [open, setOpen] = useState(() => analyticsConsent() === null)
  if (!open) return null
  const answer = (yes: boolean) => {
    setAnalyticsConsent(yes)
    setOpen(false)
  }
  return (
    <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-2xl bg-ink p-4 text-sm text-white shadow-xl lg:bottom-4">
      <p>
        נשמח להשתמש ב-Google Analytics כדי להבין אילו מסכים עובדים ולשפר את האפליקציה. לא נמכור מידע.{' '}
        <Link to="/privacy" className="underline">
          פרטים
        </Link>
      </p>
      <div className="mt-3 flex gap-2">
        <button className="flex-1 rounded-full bg-white py-2 font-semibold text-ink" onClick={() => answer(true)}>
          מאשר/ת
        </button>
        <button className="flex-1 rounded-full border border-white/40 py-2" onClick={() => answer(false)}>
          לא, תודה
        </button>
      </div>
    </div>
  )
}
