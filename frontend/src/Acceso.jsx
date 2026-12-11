import { Fragment, useEffect, useRef, useState } from 'react'
import { PasskeyLogin } from './Passkeys.jsx'
import { HuellaNativa, enApp } from './Huella.jsx'

const H = { 'X-Requested-With': 'banco', 'Content-Type': 'application/json' }
const fixSvg = (svg) => {
  if (!svg) return ''
  const w = svg.match(/width="([\d.]+)/), h = svg.match(/height="([\d.]+)/)
  if (!/viewBox/.test(svg) && w && h) svg = svg.replace('<svg', '<svg viewBox="0 0 ' + w[1] + ' ' + h[1] + '"')
  return svg.replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1')
}
const call = async (method, path, body, extra) => {
  const r = await fetch('/api' + path, { method, headers: { ...H, ...(extra || {}) }, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

import { createPortal } from 'react-dom'
const esMovil = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/.test(navigator.userAgent)

function PinBoxes({ value, onChange, onOk }) {
  const v = useRef(value)
  v.current = value
  useEffect(() => {
    const k = (e) => {
      if (/^\d$/.test(e.key)) onChange((v.current + e.key).slice(0, 6))
      else if (e.key === 'Backspace') onChange(v.current.slice(0, -1))
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  useEffect(() => {
    if (!onOk) return
    const t = setTimeout(() => { const b = document.querySelector('.kp-fp button'); if (b) b.click() }, 700)
    return () => clearTimeout(t)
  }, [])
  const tecla = (d) => onChange((v.current + d).slice(0, 6))
  return (
    <div className="kp">
      <div className="kp-dots">
        {[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className={i < value.length ? 'on' : ''} />)}
      </div>
      <div className="kp-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button type="button" key={d} className="kp-key" onClick={() => tecla(d)}>{d}</button>)}
        <span className="kp-fp">{onOk && (enApp() ? <HuellaNativa onOk={onOk} /> : <PasskeyLogin onOk={onOk} />)}</span>
        <button type="button" className="kp-key" onClick={() => tecla('0')}>0</button>
        <button type="button" className="kp-key kp-del" onClick={() => onChange(v.current.slice(0, -1))} aria-label="Borrar">⌫</button>
      </div>
    </div>
  )
}

export default function Login({ onOk }) {
  const [paso, setPaso] = useState('inicio')
  const [disp, setDisp] = useState(null)
  const [req2fa, setReq2fa] = useState(false)
  const [numero, setNumero] = useState('')
  const [pin, setPin] = useState('')
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [qr, setQr] = useState(null)
  const [tk, setTk] = useState(null)
  const ticket = paso === 'espera' ? tk : qr

  const nuevoQr = () => call('POST', '/auth/qr/start').then(setQr).catch(() => setQr(null))
  const volver = () => { setTk(null); setPin(''); setPaso(disp && disp.pin ? 'inicio' : 'clave') }

  useEffect(() => {
    call('GET', '/auth/acceso/disponible').then((d) => { setDisp(d); if (!d.pin) setPaso('clave'); else if (esMovil) setPaso('pin') }).catch(() => { setDisp({ pin: false }); setPaso('clave') })
    call('GET', '/auth/2fa').then((r) => setReq2fa(!!r.required)).catch(() => {})
    nuevoQr()
  }, [])

  useEffect(() => {
    const id = setInterval(() => { if (paso !== 'espera') nuevoQr() }, 100000)
    return () => clearInterval(id)
  }, [paso])

  useEffect(() => {
    if (!ticket) return
    let vivo = true
    const id = setInterval(async () => {
      try {
        const r = await call('GET', '/auth/acceso/status?rid=' + encodeURIComponent(ticket.rid) + '&poll=' + encodeURIComponent(ticket.poll))
        if (!vivo) return
        if (r.state === 'approved') { vivo = false; clearInterval(id); onOk() }
        else if (r.state === 'denied') { setErr('Inicio de sesión rechazado'); volver() }
        else if (r.state === 'expired') { if (paso === 'espera') { setErr('La solicitud ha caducado'); volver() } else nuevoQr() }
      } catch (e) { /* reintenta */ }
    }, 1500)
    return () => { vivo = false; clearInterval(id) }
  }, [ticket && ticket.rid, paso])

  const enviarPin = async () => {
    setErr('')
    try {
      if (esMovil) {
        const r = await call('POST', '/auth/acceso/directo', { pin })
        await call('GET', '/auth/acceso/status?rid=' + encodeURIComponent(r.rid) + '&poll=' + encodeURIComponent(r.poll))
        onOk()
        return
      }
      const r = await call('POST', '/auth/acceso/start', { numero, pin }); setTk(r); setPaso('espera')
    }
    catch (e) { setErr('Datos incorrectos o demasiados intentos'); setPin('') }
  }
  useEffect(() => { if (paso === 'pin' && pin.length === 6) enviarPin() }, [pin])

  const entrarClave = async (e) => {
    e.preventDefault(); setErr('')
    try { await call('POST', '/auth/login', { username: u, password: p }, code ? { 'X-Code': code.trim() } : null); onOk() }
    catch (e2) { setErr(req2fa ? 'Datos o código incorrectos, o demasiados intentos' : 'Usuario o contraseña incorrectos, o demasiados intentos') }
  }

  return (
    <main className="login">
      <div className={'card lg-wrap' + (paso === 'espera' ? ' lg-solo' : '') + (paso === 'pin' ? ' lg-pinpage' : '')}>
        <div className="lg-main">
          {paso === 'espera' ? (
            <>
              <button type="button" className="lg-back" onClick={volver} aria-label="Volver">←</button>
              <h2 className="lg-h">Confirma en tu móvil</h2>
              <p className="lg-p">Abre Mi banco en tu móvil y toca <b>Aprobar</b>. Comprueba que el código coincide.</p>
              <div className="lg-code">{tk && tk.code}</div>
              <div className="lg-phone"><i /></div>
              <p className="lg-p" style={{ textAlign: 'center' }}>Esperando confirmación…</p>
              <button type="button" className="lg-link" onClick={volver}>Elegir otro método</button>
            </>
          ) : paso === 'pin' ? createPortal(
            <div className="pn">
              <div className="pn-top">
                <span className="pn-av">E</span>
                <h2>Nos alegra volver a verte, Eric</h2>
                {err && <div className="pn-err">{err}</div>}
              </div>
              <PinBoxes value={pin} onChange={setPin} onOk={esMovil ? onOk : null} />
              <button type="button" className="pn-forgot" onClick={() => { setPin(''); setErr(''); setPaso('clave') }}>¿Has olvidado tu clave de acceso?</button>
            </div>, document.body
          ) : paso === 'clave' ? (
            <>
              {disp && disp.pin && <button type="button" className="lg-back" onClick={() => { setErr(''); setPaso('inicio') }} aria-label="Volver">←</button>}
              <h1 className="lg-h1">Mi banco</h1>
              <form onSubmit={entrarClave}>
                <input placeholder="Usuario" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} />
                <input type="password" placeholder="Contraseña" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} />
                {req2fa && <input placeholder="Código 2FA o código de recuperación" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />}
                <button className="btn dark lg-full">Entrar</button>
              </form>
              <PasskeyLogin onOk={onOk} />
            </>
          ) : (
            <>
              <h1 className="lg-h1">Mi banco</h1>
              <p className="lg-p">Introduce el número de móvil asociado a tu cuenta</p>
              <form onSubmit={(e) => { e.preventDefault(); if (numero.replace(/\D/g, '').length >= 9) { setErr(''); setPaso('pin') } }}>
                <input type="tel" inputMode="tel" placeholder="Número de móvil" autoComplete="tel" value={numero} onChange={(e) => setNumero(e.target.value)} />
                <button className="btn light lg-full">Continuar</button>
              </form>
              <div className="lg-o"><span>o continúa con</span></div>
              <PasskeyLogin onOk={onOk} />
              <button type="button" className="btn ghost lg-full" onClick={() => { setErr(''); setPaso('clave') }}>Contraseña</button>
            </>
          )}
          {err && <div className="err" style={{ marginTop: 6 }}>{err}</div>}
        </div>
        {paso !== 'espera' && paso !== 'pin' && (
          <div className="lg-qr">
            <div className="lg-qrbox" dangerouslySetInnerHTML={{ __html: fixSvg(qr && qr.svg) }} />
            <b>Entrar con el móvil</b>
            <span>Escanea el código con la cámara de tu móvil{qr ? ' · código ' + qr.code : ''}</span>
          </div>
        )}
      </div>
    </main>
  )
}

export function AprobarLogin() {
  const movil = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const [lista, setLista] = useState([])
  useEffect(() => {
    const m = window.location.search.match(/aprobar=([\w-]+)/)
    const rid = m && m[1]
    if (rid) window.history.replaceState({}, '', window.location.pathname)
    if (!movil) return undefined
    let on = true
    const t = () => call('GET', '/auth/acceso/pendientes').then((r) => { if (on) setLista(r) }).catch(() => {})
    ;(async () => { if (rid) { try { await call('POST', '/auth/acceso/escanear', { rid }) } catch (e) { /* caducada */ } } t() })()
    const id = setInterval(t, 3000)
    return () => { on = false; clearInterval(id) }
  }, [])
  if (!movil || !lista.length) return null
  const r = lista[0]
  const resp = async (ok) => {
    try { await call('POST', '/auth/acceso/responder', { rid: r.rid, ok }) } catch (e) { /* caducada */ }
    setLista(lista.filter((x) => x.rid !== r.rid))
  }
  return (
    <div className="lg-aprob">
      <div className="card">
        <b>¿Eres tú entrando en Mi banco?</b>
        <div className="lg-code" style={{ fontSize: '2.4rem', margin: '6px 0' }}>{r.code}</div>
        <div className="lg-p">Comprueba que este código es el que ves en la otra pantalla.</div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button className="btn light" style={{ flex: 1, justifyContent: 'center' }} onClick={() => resp(true)}>Aprobar</button>
          <button className="btn ghost" style={{ flex: 1, justifyContent: 'center' }} onClick={() => resp(false)}>Rechazar</button>
        </div>
      </div>
    </div>
  )
}

export function ConfigAcceso() {
  const [conf, setConf] = useState(null)
  const [numero, setNumero] = useState('')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [msg, setMsg] = useState('')
  const movil = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const carga = () => call('GET', '/auth/acceso/config').then((d) => setConf(!!d.configurado)).catch(() => {})
  useEffect(() => { carga() }, [])
  if (conf === null) return null
  const guardar = async () => {
    setMsg('')
    if (pin !== pin2) { setMsg('Los dos códigos no coinciden'); return }
    if (!confirm('Este código no se podrá cambiar después. ¿Guardarlo?')) return
    try { await call('POST', '/auth/acceso/config', { numero, pin }); setNumero(''); setPin(''); setPin2(''); carga() }
    catch (e) { setMsg('Usa tu número de 9 cifras y un código de 6 cifras') }
  }
  return (
    <div className="card" style={{ margin: '14px 0' }}>
      <h2 style={{ marginTop: 0 }}>Acceso con número y código</h2>
      {conf ? (
        <div style={{ opacity: 0.8, fontSize: 13 }}>Activado ✓ Tu código se creó en el móvil y no se puede cambiar.</div>
      ) : !movil ? (
        <div style={{ opacity: 0.8, fontSize: 13 }}>Por seguridad, el código solo se crea desde el móvil. Abre esta página en tu móvil y vuelve a esta tarjeta.</div>
      ) : (
        <>
          <div style={{ opacity: 0.7, fontSize: 13, marginBottom: 10 }}>Crea tu código de 6 cifras. Se crea una sola vez y no se puede cambiar. Al entrar con él, tendrás que aprobarlo en tu móvil.</div>
          <div style={{ display: 'grid', gap: 8, maxWidth: 320 }}>
            <input type="tel" placeholder="Número de móvil" value={numero} onChange={(e) => setNumero(e.target.value)} />
            <input type="password" inputMode="numeric" maxLength={6} placeholder="Código de 6 cifras" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            <input type="password" inputMode="numeric" maxLength={6} placeholder="Repite el código" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
          </div>
          <button className="btn light" style={{ marginTop: 10 }} onClick={guardar}>Activar</button>
          {msg && <div style={{ marginTop: 8, fontSize: 13 }}>{msg}</div>}
        </>
      )}
    </div>
  )
}
