import { useEffect, useRef, useState } from 'react'

const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'banco' }
const post = (p, b) => fetch('/api' + p, { method: 'POST', headers: H, credentials: 'same-origin', body: JSON.stringify(b) })

export function AprobarLogin() {
  const [lista, setLista] = useState([])
  const [ahora, setAhora] = useState(Date.now())
  const fin = useRef({})
  const [env, setEnv] = useState(false)

  useEffect(() => {
    const u = new URL(window.location.href)
    const rid = u.searchParams.get('aprobar')
    if (rid) {
      post('/auth/acceso/escanear', { rid }).catch(() => {})
      u.searchParams.delete('aprobar')
      window.history.replaceState({}, '', u.pathname + u.search)
    }
  }, [])

  useEffect(() => {
    let vivo = true
    const t = async () => {
      try {
        const r = await fetch('/api/auth/acceso/pendientes', { credentials: 'same-origin' })
        if (!r.ok) return
        const d = await r.json()
        if (!vivo) return
        d.forEach((p) => { if (!fin.current[p.rid]) fin.current[p.rid] = Date.now() + (p.restante ?? 120) * 1000 })
        setLista(d)
      } catch (e) {}
    }
    t()
    const i = setInterval(t, 3000)
    const c = setInterval(() => setAhora(Date.now()), 250)
    return () => { vivo = false; clearInterval(i); clearInterval(c) }
  }, [])

  const p = lista.find((x) => (fin.current[x.rid] || 0) > ahora)
  if (!p) return null

  const seg = Math.max(0, Math.ceil((fin.current[p.rid] - ahora) / 1000))
  const total = 120
  const frac = Math.min(1, seg / Math.max(total, seg))
  const C = 2 * Math.PI * 52
  const resp = async (ok) => {
    if (env) return
    setEnv(true)
    try { await post('/auth/acceso/responder', { rid: p.rid, ok }) } catch (e) {}
    setLista((l) => l.filter((x) => x.rid !== p.rid))
    setEnv(false)
  }

  return (
    <div className="ap-full">
      <div className="ap-ring">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="52" className="ap-bg" />
          <circle cx="60" cy="60" r="52" className="ap-fg" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
        </svg>
        <b>{Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}</b>
      </div>
      <h1>Autorizar inicio de sesión</h1>

      <div className="ap-card">
        <div className="ap-head">
          <span className="ap-logo">€</span>
          <div><b>Mi banco</b><small>inicio de sesión</small></div>
        </div>
        <div className="ap-row"><span>Fecha</span><b>Hace un momento</b></div>
        <div className="ap-row"><span>Dónde</span><b className="warn">{p.donde || p.ip || 'Desconocido'} ⚠</b></div>
        <div className="ap-row"><span>Dispositivo</span><b>{p.dev || 'Navegador'}</b></div>
        <div className="ap-row"><span>Código</span><b>{p.code}</b></div>
      </div>

      <div className="ap-card ap-av">
        <p>Confirma solo si eres tú quien está entrando ahora. Nadie debería pedirte que lo hagas.</p>
        <p>Si continúas, ese dispositivo tendrá acceso completo a tu banco durante 12 horas.</p>
      </div>

      <div className="ap-btns">
        <button className="ap-no" onClick={() => resp(false)} disabled={env}>Rechazar</button>
        <button className="ap-si" onClick={() => resp(true)} disabled={env}>Confirmar</button>
      </div>
    </div>
  )
}
