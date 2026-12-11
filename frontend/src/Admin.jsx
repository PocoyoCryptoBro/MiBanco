import { useEffect, useState } from 'react'

const CATS = ["Ingreso","Gasto","Nómina","Transferencia","Compras","Supermercado","Restauración","Transporte","Suscripciones","Ocio","Salud","Hogar","Viajes","Educación","Comisiones","Impuestos","Trading","Familia y amigos","Efectivo","Juego","Beca"].sort()
const J = { 'Content-Type': 'application/json' }
const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '8px 22px 8px 0' }
const muted = { opacity: 0.65, fontSize: 13 }
const box = { maxHeight: 340, overflowY: 'auto', marginTop: 8 }

export default function Admin({ api, eur }) {
  const [rules, setRules] = useState([])
  const [pat, setPat] = useState('')
  const [cat, setCat] = useState('Compras')
  const [q, setQ] = useState('')
  const [txs, setTxs] = useState([])
  const [edit, setEdit] = useState({})
  const [est, setEst] = useState(null)
  const [msg, setMsg] = useState('')

  const cargarReglas = () => api('/admin/rules').then(setRules).catch(() => {})
  const buscar = (t) => api('/admin/tx?texto=' + encodeURIComponent(t)).then((r) => { setTxs(r); setEdit({}) }).catch(() => {})
  useEffect(() => {
    cargarReglas(); buscar('')
    api('/admin/estado').then(setEst).catch(() => {})
  }, [])

  const addRegla = async () => {
    const p = pat.trim()
    if (p.length < 3) { setMsg('El texto de la regla debe tener al menos 3 letras'); return }
    const aplicar = window.confirm('¿Aplicar también a los movimientos que ya existen con "' + p + '"?')
    try {
      const r = await api('/admin/rules', { method: 'POST', headers: J, body: JSON.stringify({ pattern: p, category: cat, aplicar }) })
      setMsg('Regla guardada' + (aplicar ? ' · ' + r.aplicados + ' movimientos actualizados' : ''))
      setPat(''); cargarReglas()
    } catch (e) { setMsg('No se pudo guardar la regla') }
  }
  const borrarRegla = async (r) => {
    if (!window.confirm('¿Borrar la regla "' + r.pattern + '" → ' + r.category + '?')) return
    await api('/admin/rules/' + r.id, { method: 'DELETE' }); cargarReglas()
  }
  const guardarTx = async (t) => {
    await api('/admin/tx/' + t.id, { method: 'PUT', headers: J, body: JSON.stringify({ category: edit[t.id] }) })
    setMsg('Movimiento actualizado'); buscar(q)
  }

  return (
    <>
      <h1 className="title">Admin</h1>
      <p className="sub">Reglas, correcciones y estado del sistema.</p>
      {msg && <div className="card" style={{ marginBottom: 14 }}>{msg}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Estado de las conexiones</h2>
        {est && est.sesiones.map((s) => (
          <div key={s.bank} style={row}>
            <span><b>{s.bank}</b><div style={muted}>Última sync: {s.last_sync || '—'} · caduca {String(s.valid_until || '').slice(0, 10)}</div></span>
            <span className={s.error ? 'neg' : 'pos'}>{s.error ? 'Error' : 'OK'}</span>
          </div>
        ))}
        {est && est.sesiones.filter((s) => s.error).map((s) => (
          <div key={'e' + s.bank} style={{ ...muted, paddingBottom: 6 }}>{s.bank}: {String(s.error).slice(0, 120)}</div>
        ))}
        <div style={{ ...muted, marginTop: 8 }}>Movimientos por cuenta</div>
        {est && est.cuentas.map((c) => (
          <div key={c.name} style={row}><span>{c.name}</span><span style={muted}>{c.n} · {c.desde || '—'} → {c.hasta || '—'}</span></div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Reglas de categorías</h2>
        <div className="presu-form" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={pat} onChange={(e) => setPat(e.target.value)} placeholder="Texto (ej. bwin)" style={{ flex: 1, width: 'auto', minWidth: 140 }} />
          <select value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
          <button className="btn dark" onClick={addRegla}>Guardar regla</button>
        </div>
        <div className="thin" style={box}>
          {rules.map((r) => (
            <div key={r.id} style={row}>
              <span><b>{r.pattern}</b> <span style={muted}>→ {r.category}</span></span>
              <button className="chip" onClick={() => borrarRegla(r)} style={{ cursor: 'pointer', border: 'none', padding: '5px 12px', fontSize: '.78rem', background: 'var(--soft)', color: 'var(--text)' }}>Borrar</button>
            </div>
          ))}
          {rules.length === 0 && <div style={muted}>Sin reglas guardadas.</div>}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>Corregir un movimiento</h2>
        <form className="presu-form" onSubmit={(e) => { e.preventDefault(); buscar(q) }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar comercio, texto o categoría" style={{ flex: 1, width: 'auto', minWidth: 160 }} />
          <button className="btn dark" type="submit">Buscar</button>
        </form>
        <div className="thin" style={box}>
          {txs.map((t) => (
            <div key={t.id} style={{ ...row, flexWrap: 'wrap' }}>
              <span style={{ flex: 1, minWidth: 180 }}>{(t.counterparty || t.description).slice(0, 48)}<div style={muted}>{t.date} · {t.account} · {eur(t.amount)}</div></span>
              <span className="presu-form" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <select value={edit[t.id] || t.category} onChange={(e) => setEdit({ ...edit, [t.id]: e.target.value })} style={{ minWidth: 0, flex: 'none' }}>
                  {[...new Set([...CATS, t.category])].map((c) => <option key={c}>{c}</option>)}
                </select>
                {edit[t.id] && edit[t.id] !== t.category && <button className="btn dark" onClick={() => guardarTx(t)}>Guardar</button>}
              </span>
            </div>
          ))}
          {txs.length === 0 && <div style={muted}>Sin resultados.</div>}
        </div>
      </div>
    </>
  )
}
