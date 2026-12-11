import { useEffect, useState } from 'react'

const H = { 'X-Requested-With': 'banco', 'Content-Type': 'application/json' }
const call = async (method, path, body) => {
  const r = await fetch('/api' + path, { method, headers: H, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}
const b2buf = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4)); return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer }
const buf2b = (b) => { let s = ''; new Uint8Array(b).forEach((x) => { s += String.fromCharCode(x) }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }

const parseCreate = (o) => {
  if (window.PublicKeyCredential && PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o)
  return { ...o, challenge: b2buf(o.challenge), user: { ...o.user, id: b2buf(o.user.id) },
    excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b2buf(c.id) })) }
}
const parseGet = (o) => {
  if (window.PublicKeyCredential && PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o)
  return { ...o, challenge: b2buf(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b2buf(c.id) })) }
}
const toJSON = (c) => {
  if (c.toJSON) return c.toJSON()
  const r = c.response
  const resp = { clientDataJSON: buf2b(r.clientDataJSON) }
  if (r.attestationObject) { resp.attestationObject = buf2b(r.attestationObject); resp.transports = r.getTransports ? r.getTransports() : [] }
  if (r.authenticatorData) { resp.authenticatorData = buf2b(r.authenticatorData); resp.signature = buf2b(r.signature); if (r.userHandle) resp.userHandle = buf2b(r.userHandle) }
  return { id: c.id, rawId: buf2b(c.rawId), type: c.type, response: resp, clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {} }
}

export function PasskeyLogin({ onOk }) {
  const [ok, setOk] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (!window.PublicKeyCredential) return
    fetch('/api/auth/passkey/status').then((r) => r.json()).then((d) => setOk(!!d.available)).catch(() => {})
  }, [])
  if (!ok) return null
  const entrar = async () => {
    setMsg('')
    try {
      const { cid, options } = await call('POST', '/auth/passkey/login/options')
      const cred = await navigator.credentials.get({ publicKey: parseGet(options) })
      await call('POST', '/auth/passkey/login/verify', { cid, credential: toJSON(cred) })
      onOk && onOk()
    } catch (e) { setMsg('No se pudo entrar con la huella') }
  }
  return (
    <div style={{ marginTop: 12, textAlign: 'center' }}>
      <button type="button" className="btn light" onClick={entrar} style={{ width: '100%' }}>🔑 Entrar con huella</button>
      {msg && <div style={{ marginTop: 8, fontSize: 13, color: '#ff8fa8' }}>{msg}</div>}
    </div>
  )
}

export default function Passkeys() {
  const [lista, setLista] = useState([])
  const [msg, setMsg] = useState('')
  const movil = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  const carga = () => call('GET', '/auth/passkey/list').then(setLista).catch(() => {})
  useEffect(() => { carga() }, [])
  const añadir = async () => {
    setMsg('')
    if (!window.PublicKeyCredential) { setMsg('Este navegador no admite huellas'); return }
    const name = prompt('Nombre para este dispositivo', 'Mi móvil')
    if (!name) return
    try {
      const { cid, options } = await call('POST', '/auth/passkey/register/options')
      const cred = await navigator.credentials.create({ publicKey: parseCreate(options) })
      await call('POST', '/auth/passkey/register/verify', { cid, credential: toJSON(cred), name })
      setMsg('Dispositivo añadido')
      carga()
    } catch (e) { setMsg('No se pudo añadir: ' + e.message) }
  }
  const borrar = async (id) => { if (confirm('¿Quitar este dispositivo?')) { await call('DELETE', '/auth/passkey/' + id); carga() } }
  return (
    <div className="card" style={{ margin: '14px 0' }}>
      <h2 style={{ marginTop: 0 }}>Acceso con huella</h2>
      <div style={{ opacity: 0.7, fontSize: 13, marginBottom: 10 }}>Entra sin contraseña ni código usando la huella o el bloqueo de tu dispositivo.</div>
      {lista.map((p) => (
        <div key={p.id} className="row">
          <span>{p.name}<div className="muted">{(p.created || '').slice(0, 10)}</div></span>
          <button className="btn ghost" onClick={() => borrar(p.id)}>Quitar</button>
        </div>
      ))}
      {lista.length === 0 && <div className="muted" style={{ marginBottom: 8 }}>Ningún dispositivo todavía</div>}
      {movil
        ? <button className="btn light" onClick={añadir} style={{ marginTop: 8 }}>+ Añadir este dispositivo</button>
        : <div style={{ opacity: 0.8, fontSize: 13, marginTop: 8 }}>Por seguridad, la huella solo se añade desde el móvil. Abre esta página en tu móvil y vuelve a esta tarjeta.</div>}
      {msg && <div style={{ marginTop: 8, fontSize: 13 }}>{msg}</div>}
    </div>
  )
}
