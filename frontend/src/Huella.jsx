import { useEffect } from 'react'

const NB = () => (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NativeBiometric) || null
export const enApp = () => !!NB()

const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'banco' }
const post = (p, b) => fetch('/api' + p, { method: 'POST', headers: H, credentials: 'same-origin', body: JSON.stringify(b || {}) })

export function HuellaNativa({ onOk }) {
  const tocar = async () => {
    const nb = NB()
    if (!nb) return
    try {
      await nb.verifyIdentity({ reason: 'Entrar en Mi banco', title: 'Mi banco', subtitle: 'Usa tu huella' })
      const c = await nb.getCredentials({ server: 'mibanco' })
      const r = await post('/auth/dispositivo/entrar', { token: c.password })
      if (!r.ok) return
      const t = await r.json()
      await fetch('/api/auth/acceso/status?rid=' + encodeURIComponent(t.rid) + '&poll=' + encodeURIComponent(t.poll), { credentials: 'same-origin' })
      onOk()
    } catch (e) { /* cancelado */ }
  }
  return <button type="button" onClick={tocar} aria-label="Huella" />
}

export function EnrolarHuella() {
  useEffect(() => {
    const nb = NB()
    if (!nb) return
    let vivo = true
    ;(async () => {
      try {
        const ok = await nb.isAvailable()
        if (!ok || !ok.isAvailable) return
        try { const c = await nb.getCredentials({ server: 'mibanco' }); if (c && c.password) return } catch (e) { /* no hay */ }
        const r = await post('/auth/dispositivo/registrar', { nombre: 'App Android' })
        if (!r.ok || !vivo) return
        const t = await r.json()
        await nb.setCredentials({ username: 'eric', password: t.token, server: 'mibanco' })
      } catch (e) { /* sin huella */ }
    })()
    return () => { vivo = false }
  }, [])
  return null
}
