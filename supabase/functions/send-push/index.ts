// SportMatch – send a push message to every device of a user:
//   * browsers / home-screen web app: Web Push (VAPID)
//   * the store apps (Android + iOS): Firebase Cloud Messaging HTTP v1, service account in private.app_config 'fcm_service_account'
// Called by the database (pg_net) right after a row is inserted into public.notifications.
// It connects to the database directly (SUPABASE_DB_URL is provided by Supabase to every function)
// and reads its settings from private.app_config: push_secret, vapid_public, vapid_private.
// No key is stored in this code.
import webpush from 'npm:web-push@3.6.7'
import postgres from 'npm:postgres@3.4.5'
import { importPKCS8, SignJWT } from 'npm:jose@5.9.6'

type ServiceAccount = { project_id: string; client_email: string; private_key: string }
let fcmToken: { value: string; exp: number } | null = null

/** OAuth access token for FCM, cached for the life of the function instance */
async function fcmAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (fcmToken && fcmToken.exp > now + 60) return fcmToken.value
  const key = await importPKCS8(sa.private_key, 'RS256')
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key)
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(`fcm auth ${res.status}: ${JSON.stringify(json)}`)
  fcmToken = { value: json.access_token, exp: now + (json.expires_in ?? 3600) }
  return fcmToken.value
}

/** Returns 'ok', 'gone' (token no longer valid) or an error text */
async function sendFcm(sa: ServiceAccount, token: string, title: string, body: string, url: string, tag: string): Promise<string> {
  const access = await fcmAccessToken(sa)
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data: { url, tag },
        android: { collapse_key: tag, notification: { tag } },
        apns: { headers: { 'apns-collapse-id': tag.slice(0, 64) }, payload: { aps: { sound: 'default' } } },
      },
    }),
  })
  if (res.ok) return 'ok'
  const text = await res.text()
  if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/i.test(text)) return 'gone'
  return `${res.status} ${text.slice(0, 200)}`
}

const APP_URL = 'https://edenaz7.github.io/sportmatch/'

const TITLES: Record<string, string> = {
  promoted: 'התפנה לך מקום!',
  joined: 'שחקן חדש הצטרף',
  left: 'שחקן ביטל השתתפות',
  full: 'המשחק התמלא',
  cancelled: 'משחק בוטל',
  updated: 'עדכון במשחק',
  teams: 'הקבוצות נקבעו',
  reminder: 'תזכורת למשחק',
  rate: 'איך היה המשחק?',
  facility_booked: 'משחק חדש במתקן שלך',
  facility_cancelled: 'משחק במתקן שלך בוטל',
  facility_updated: 'שינוי במשחק במתקן שלך',
  test: 'SportMatch',
}

function linkFor(kind: string, eventId: string | null): string {
  if (kind.startsWith('facility_')) return `${APP_URL}#/my-facilities`
  if (eventId) return `${APP_URL}#/events/${eventId}`
  return `${APP_URL}#/notifications`
}

type Body = { user_id?: string; kind?: string; message?: string; event_id?: string | null; notification_id?: number }

Deno.serve(async (req) => {
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { max: 1, prepare: false })
  try {
    const rows = await sql<{ key: string; value: string }[]>`
      select key, value from private.app_config
      where key in ('push_secret', 'vapid_public', 'vapid_private', 'fcm_service_account')`
    const cfg = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    if (!cfg.push_secret || req.headers.get('x-push-secret') !== cfg.push_secret) {
      return new Response('forbidden', { status: 403 })
    }

    let body: Body
    try {
      body = await req.json()
    } catch {
      return new Response('bad json', { status: 400 })
    }
    if (!body.user_id || !body.message) return new Response('missing fields', { status: 400 })

    webpush.setVapidDetails(APP_URL, cfg.vapid_public, cfg.vapid_private)
    const subs = await sql<{ id: string; endpoint: string; p256dh: string | null; auth: string | null; platform: string }[]>`
      select id, endpoint, p256dh, auth, platform from public.push_subscriptions where user_id = ${body.user_id}`
    const sa: ServiceAccount | null = cfg.fcm_service_account ? JSON.parse(cfg.fcm_service_account) : null

    const kind = body.kind ?? 'test'
    const title = TITLES[kind] ?? 'SportMatch'
    const url = linkFor(kind, body.event_id ?? null)
    const tag = body.event_id ? `ev-${body.event_id}` : `n-${body.notification_id ?? Date.now()}`
    const payload = JSON.stringify({ title, body: body.message, url, tag })

    let sent = 0
    let removed = 0
    const failed: string[] = []
    for (const s of subs) {
      if (s.platform !== 'web') {
        if (!sa) {
          failed.push('fcm_service_account missing')
          continue
        }
        const r = await sendFcm(sa, s.endpoint.replace(/^fcm:/, ''), title, body.message, url, tag)
        if (r === 'ok') {
          sent++
          await sql`update public.push_subscriptions set last_success_at = now() where id = ${s.id}`
        } else if (r === 'gone') {
          removed++
          await sql`delete from public.push_subscriptions where id = ${s.id}`
        } else failed.push(r)
        continue
      }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh!, auth: s.auth! } }, payload, {
          TTL: 60 * 60 * 24,
          urgency: kind === 'promoted' || kind === 'cancelled' ? 'high' : 'normal',
        })
        sent++
        await sql`update public.push_subscriptions set last_success_at = now() where id = ${s.id}`
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          removed++
          await sql`delete from public.push_subscriptions where id = ${s.id}`
        } else {
          failed.push(`${status ?? ''} ${(e as Error).message ?? e}`.trim())
        }
      }
    }
    return Response.json({ sent, removed, failed })
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 })
  } finally {
    await sql.end({ timeout: 2 })
  }
})
