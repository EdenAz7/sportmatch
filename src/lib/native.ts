// Everything that differs when the app runs inside the iOS / Android shell (Capacitor) instead of a browser.
import { Capacitor } from '@capacitor/core'
import { supabase } from './supabase'

export const isNative = Capacitor.isNativePlatform()

/** Public web address of the app; email links (password reset) always open here */
export const WEB_URL = (import.meta.env.VITE_WEB_URL as string | undefined) ?? 'https://edenaz7.github.io/sportmatch/'

/** Where Supabase sends the user back after Google / Apple sign-in */
export const OAUTH_REDIRECT = isNative ? 'il.sportmatch.app://auth' : `${window.location.origin}${window.location.pathname}`

/** Take a Supabase session out of a redirect URL fragment (#access_token=...&refresh_token=...&type=...) */
export async function sessionFromFragment(fragment: string): Promise<string | null> {
  const p = new URLSearchParams(fragment.replace(/^#?\/?/, ''))
  const access_token = p.get('access_token')
  const refresh_token = p.get('refresh_token')
  if (!access_token || !refresh_token) return null
  await supabase.auth.setSession({ access_token, refresh_token })
  return p.get('type')
}

/** Native only: finish OAuth when the system browser hands the app its deep link */
export async function listenForAuthDeepLinks(navigate: (path: string) => void) {
  if (!isNative) return
  const { App } = await import('@capacitor/app')
  await App.addListener('appUrlOpen', async ({ url }) => {
    const hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''
    const type = await sessionFromFragment(hash)
    if (type) navigate(type === 'recovery' ? '/reset-password' : '/')
  })
}
