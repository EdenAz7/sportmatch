import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorText, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Button, Card, ErrorBox, Field, inputClass } from '../components/ui'

/** Reached from the password-reset email link: the recovery session is already set, the user picks a new password */
export default function ResetPassword() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setErr('')
    if (password.length < 6) return setErr('הסיסמה צריכה להכיל לפחות 6 תווים')
    if (password !== again) return setErr('הסיסמאות לא תואמות')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setErr(errorText(error))
    navigate('/', { replace: true })
  }

  if (!session) {
    return (
      <Card className="mx-auto max-w-sm text-center text-sm">
        הקישור לאיפוס הסיסמה פג תוקף או כבר נוצל. אפשר לבקש קישור חדש במסך ההתחברות.
      </Card>
    )
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4">
      <h1 className="page-title">סיסמה חדשה</h1>
      <Card className="space-y-3">
        <Field label="סיסמה חדשה">
          <input className={inputClass} type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="שוב, לאימות">
          <input className={inputClass} type="password" dir="ltr" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Field>
        <ErrorBox>{err}</ErrorBox>
        <Button type="submit" className="w-full" loading={busy}>
          שמירת הסיסמה
        </Button>
      </Card>
    </form>
  )
}
