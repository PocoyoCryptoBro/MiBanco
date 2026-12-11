import { useEffect } from 'react'

export default function Push() {
  useEffect(() => {
    const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PushNotifications
    if (!P) return
    let off = false
    const enviar = (token) => fetch('/api/auth/push/registrar', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'banco' },
      body: JSON.stringify({ token }),
    }).catch(() => {})
    P.addListener('registration', (t) => { if (!off && t && t.value) enviar(t.value) })
    P.requestPermissions().then((r) => { if (r.receive === 'granted') return P.register() }).catch(() => {})
    return () => { off = true }
  }, [])
  return null
}
