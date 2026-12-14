import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { errorText, supabase } from '../lib/supabase'
import { track } from '../lib/analytics'
import { isNative, OAUTH_REDIRECT, WEB_URL } from '../lib/native'
import { Button, ErrorBox, Logo } from '../components/ui'

function PillInput({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center rounded-full border-[2.5px] border-ink bg-white/95 shadow-sm">
      <span className="flex w-14 shrink-0 justify-center text-ink">{icon}</span>
      <span className="h-7 w-[2.5px] shrink-0 bg-ink" />
      {children}
    </div>
  )
}

const pill = 'w-full bg-transparent px-4 py-3 outline-none placeholder:text-ink-soft/70'

// Turned on per provider once it is configured in Supabase → Authentication → Providers, e.g. VITE_OAUTH_PROVIDERS=google,apple
const OAUTH = ((import.meta.env.VITE_OAUTH_PROVIDERS as string | undefined) ?? '')
  .split(',')
  .map((x) => x.trim())
  .filter((x): x is 'google' | 'apple' => x === 'google' || x === 'apple')

const icons = {
  user: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
    </svg>
  ),
  mail: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6 8.5 7 8.5-7" />
    </svg>
  ),
  lock: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  ),
}

export default function Login() {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signup')
  const [resetSent, setResetSent] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const next = new URLSearchParams(location.search).get('next') || '/'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: isNative ? WEB_URL : `${window.location.origin}${window.location.pathname}`,
        })
        if (error) throw error
        track('password_reset_requested')
        setResetSent(true)
        return
      }
      if (mode === 'signup') {
        if (name.trim().length < 2) throw new Error('נא להזין שם מלא')
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        })
        if (error) throw error
        track('sign_up')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
        track('login')
      }
      navigate(next, { replace: true })
    } catch (e2) {
      setErr(errorText(e2))
    } finally {
      setBusy(false)
    }
  }

  async function oauth(provider: 'google' | 'apple') {
    setErr('')
    // Google refuses sign-in inside an embedded web view, so the native app opens the system browser
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: OAUTH_REDIRECT, skipBrowserRedirect: isNative },
    })
    if (error) return setErr(errorText(error))
    track(mode === 'signup' ? 'sign_up' : 'login', { method: provider })
    if (isNative && data.url) {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url: data.url })
    }
  }

  return (
    <div className="app-bg min-h-screen">
      <div className="mx-auto max-w-sm px-7 pt-10 pb-10 lg:grid lg:min-h-screen lg:max-w-5xl lg:grid-cols-2 lg:items-center lg:gap-20 lg:py-12">
        <div>
          <div className="mb-5 flex justify-center">
            <span className="lg:hidden">
              <Logo size={150} />
            </span>
            <span className="hidden lg:inline">
              <Logo size={230} />
            </span>
          </div>
          <h1 className="mb-1 text-center font-display text-5xl text-brand lg:text-6xl">{mode === 'signup' ? 'הרשמה' : mode === 'signin' ? 'התחברות' : 'שכחתי סיסמה'}</h1>
          <p className="mb-8 text-center text-sm text-ink-soft lg:text-base">מוצאים משחק ברמה שלך, קרוב אליך, תוך דקות</p>
          <div className="hidden gap-3 lg:grid lg:grid-cols-3">
            {[
              ['🎯', 'התאמה חכמה', 'ענף, רמה, מרחק ושעות'],
              ['⚖️', 'קבוצות מאוזנות', 'חלוקה אוטומטית לפי רמה'],
              ['⭐', 'דירוג שחקנים', 'ספורטיביות והגעה'],
            ].map(([icon, title, sub]) => (
              <div key={title} className="rounded-2xl bg-white/90 p-3 text-center shadow-md">
                <div className="text-2xl">{icon}</div>
                <div className="font-display text-brand">{title}</div>
                <div className="text-xs text-ink-soft">{sub}</div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4 lg:rounded-3xl lg:bg-black/15 lg:p-8 lg:backdrop-blur-sm">
          {mode === 'signup' && (
            <PillInput icon={icons.user}>
              <input className={pill} placeholder="שם מלא" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </PillInput>
          )}
          <PillInput icon={icons.mail}>
            <input
              className={pill}
              type="email"
              dir="ltr"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </PillInput>
          {mode !== 'reset' && (
          <PillInput icon={icons.lock}>
            <input
              className={pill}
              type="password"
              dir="ltr"
              placeholder={mode === 'signup' ? 'Password (6+)' : 'Password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              minLength={6}
              required
            />
          </PillInput>
          )}
          {mode === 'signin' && (
            <p className="text-center text-sm">
              <button type="button" onClick={() => { setMode('reset'); setErr(''); setResetSent(false) }} className="font-semibold text-[#c9a9ff] hover:underline">
                שכחתי סיסמה
              </button>
            </p>
          )}
          {mode === 'reset' && (
            <p className="text-center text-sm text-white/90">
              {resetSent ? 'אם הכתובת רשומה אצלנו, שלחנו אליה קישור לבחירת סיסמה חדשה. כדאי לבדוק גם בספאם.' : 'נשלח אליך קישור לאיפוס הסיסמה'}
            </p>
          )}

          <p className="pt-2 text-center text-sm font-medium text-white">
            {mode === 'signup' ? 'כבר יש לך חשבון? ' : mode === 'reset' ? 'נזכרת? ' : 'אין לך חשבון? '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin')
                setErr('')
              }}
              className="font-semibold text-[#c9a9ff] underline-offset-2 hover:underline"
            >
              {mode === 'signin' ? 'הרשמה' : 'התחברות'}
            </button>
          </p>

          <ErrorBox>{err}</ErrorBox>

          <div className="flex justify-center pt-2">
            <Button type="submit" variant="hero" className="w-56 py-3.5 text-lg tracking-wide" loading={busy}>
              {mode === 'signup' ? 'יאללה, נרשמים' : mode === 'signin' ? 'כניסה' : 'שליחת קישור'}
            </Button>
          </div>
          {mode !== 'reset' && OAUTH.length > 0 && (
            <div className="space-y-2 pt-2">
              <div className="text-center text-xs text-white/70">או</div>
              {OAUTH.includes('apple') && (
                <Button type="button" variant="dark" className="w-full py-3" onClick={() => oauth('apple')}>
                   המשך עם Apple
                </Button>
              )}
              {OAUTH.includes('google') && (
                <Button type="button" variant="secondary" className="w-full py-3" onClick={() => oauth('google')}>
                  <span className="font-bold text-[#4285f4]">G</span> המשך עם Google
                </Button>
              )}
            </div>
          )}
          <p className="pt-3 text-center text-xs text-white/80">
            {mode === 'signup' && (
              <>
                בהרשמה אני מסכים/ה ל
                <Link to="/terms" className="underline">תנאי השימוש</Link> ול
                <Link to="/privacy" className="underline">מדיניות הפרטיות</Link>
                . בהמשך נבקש טלפון ואזור כדי להתאים לך משחקים.
              </>
            )}
            {mode !== 'signup' && (
              <>
                <Link to="/privacy" className="underline">מדיניות פרטיות</Link> · <Link to="/terms" className="underline">תנאי שימוש</Link>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  )
}
