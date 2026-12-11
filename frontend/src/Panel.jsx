import { useEffect, useState } from 'react'

const J = { 'Content-Type': 'application/json' }
const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '8px 0' }
const muted = { opacity: 0.65, fontSize: 13 }
const hoy = () => new Date().toISOString().slice(0, 10)
const dias = (f) => Math.round((new Date(f + 'T00:00:00') - new Date(hoy() + 'T00:00:00')) / 86400000)

export function ProximosCobros({ api, eur }) {
  const [d, setD] = useState({ items: [], total_mensual: 0 })
  useEffect(() => { api('/suscripciones').then(setD).catch(() => {}) }, [])
  return (
    <div className="card">
      <div style={row}><h2 style={{ margin: 0 }}>Próximos cobros</h2><b>{eur(d.total_mensual)} / mes</b></div>
      {d.items.length === 0 && <div style={muted}>No hay cobros detectados.</div>}
      {d.items.slice(0, 5).map((s) => {
        const n = dias(s.proximo)
        return (
          <div key={s.nombre} style={row}>
            <span>{s.nombre}<div style={muted}>{n < 0 ? 'Previsto hace ' + -n + ' días' : n === 0 ? 'Hoy' : 'En ' + n + ' días'} · {s.proximo.slice(5)}</div></span>
            <b>{eur(s.importe)}</b>
          </div>
        )
      })}
    </div>
  )
}

export function Objetivo({ api, eur }) {
  const [d, setD] = useState(null)
  const [edit, setEdit] = useState(false)
  const [nombre, setNombre] = useState('')
  const [meta, setMeta] = useState('')
  const [fecha, setFecha] = useState('')
  const cargar = () => api('/objetivo').then(setD).catch(() => {})
  useEffect(() => { cargar() }, [])
  const guardar = async () => {
    if (!Number(meta) || !fecha) return
    await api('/objetivo', { method: 'PUT', headers: J, body: JSON.stringify({ nombre: nombre || 'Objetivo', meta: Number(meta), fecha }) })
    setEdit(false); cargar()
  }
  const borrar = async () => {
    if (!window.confirm('¿Quitar el objetivo?')) return
    await api('/objetivo', { method: 'DELETE' }); cargar()
  }
  const o = d && d.objetivo
  const act = d ? d.patrimonio : 0
  let pct = 0, falta = 0, cuota = 0, nd = 0
  if (o) {
    const rec = o.meta - o.base
    pct = o.meta > 0 ? Math.max(0, Math.min(100, (act / o.meta) * 100)) : 0
    falta = Math.max(0, o.meta - act)
    nd = dias(o.fecha)
    cuota = falta / Math.max(1, Math.ceil(nd / 30.4))
  }
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Objetivo de ahorro</h2>
      {(!o || edit) ? (
        <div className="presu-form" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre (ej. Coche)" style={{ flex: 1, width: 'auto', minWidth: 130 }} />
          <input type="number" inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value)} placeholder="Meta en €" style={{ width: 110 }} />
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ width: 'auto' }} />
          <button className="btn dark" onClick={guardar}>Guardar</button>
        </div>
      ) : (
        <>
          <div style={row}><b>{o.nombre}</b><span>{eur(act)} / {eur(o.meta)}</span></div>
          <div style={{ height: 14, borderRadius: 8, background: 'rgba(255,255,255,.18)', overflow: 'hidden', marginTop: 10 }}>
            <div style={{ height: 14, borderRadius: 8, width: Math.max(pct, 1.5) + '%', background: 'linear-gradient(90deg,#8b7cff,#4da3ff)' }} />
          </div>
          <div style={{ ...muted, marginTop: 6, textAlign: 'right' }}>{pct.toFixed(0)}%</div>
          <div style={{ ...muted, marginTop: 8 }}>
            {falta <= 0 ? '¡Objetivo conseguido!' : 'Faltan ' + eur(falta) + (nd > 0 ? ' · ' + eur(cuota) + ' al mes hasta el ' + o.fecha : ' · la fecha ya pasó (' + o.fecha + ')')}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button className="chip" onClick={() => { setNombre(o.nombre); setMeta(String(o.meta)); setFecha(o.fecha); setEdit(true) }} style={{ cursor: 'pointer', border: 'none', background: 'var(--soft)', color: 'var(--text)', padding: '5px 12px', fontSize: '.78rem' }}>Cambiar</button>
            <button className="chip" onClick={borrar} style={{ cursor: 'pointer', border: 'none', background: 'var(--soft)', color: 'var(--text)', padding: '5px 12px', fontSize: '.78rem' }}>Quitar</button>
          </div>
        </>
      )}
    </div>
  )
}

export function Comparativa({ api, eur, month }) {
  const [d, setD] = useState(null)
  useEffect(() => { api('/comparativa?month=' + month).then(setD).catch(() => {}) }, [month])
  if (!d || d.items.length === 0) return null
  const items = d.items.slice(0, 10)
  const mx = Math.max(1, ...items.flatMap((i) => [i.actual, i.anterior]))
  return (
    <div className="card comp-card" style={{ margin: '14px 0' }}>
      <h2 style={{ marginBottom: 10 }}>{d.mes} <span style={{ opacity: 0.55, fontWeight: 400 }}>frente a</span> {d.prev}</h2>
      <div className="comp-grid">
        {items.map((it) => {
          const diff = it.actual - it.anterior
          return (
            <div key={it.category} className="comp-item" title={'Antes: ' + eur(it.anterior)}>
              <div className="comp-top">
                <span className="comp-name">{it.category}</span>
                <span>
                  <b>{eur(it.actual)}</b>{' '}
                  <small className={diff > 0.5 ? 'neg' : diff < -0.5 ? 'pos' : ''}>
                    {Math.abs(diff) < 0.5 ? '=' : (diff > 0 ? '▲' : '▼') + ' ' + eur(Math.abs(diff))}
                  </small>
                </span>
              </div>
              <div className="comp-bar"><i style={{ width: Math.max(1.5, (it.actual / mx) * 100) + '%', background: 'linear-gradient(90deg,#8b7cff,#4da3ff)' }} /></div>
              <div className="comp-bar"><i style={{ width: Math.max(1.5, (it.anterior / mx) * 100) + '%', background: 'rgba(255,255,255,.35)' }} /></div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ResultadoNeto({ api, eur }) {
  const [d, setD] = useState(null)
  useEffect(() => { api('/resultado-neto').then(setD).catch(() => {}) }, [])
  if (!d) return null
  const bloque = (titulo, x) => (
    <div className="card" key={titulo}>
      <h2 style={{ marginTop: 0 }}>{titulo} · resultado neto</h2>
      {[['Últimos 12 meses', x.anual], ['Total histórico', x.total]].map(([l, v]) => (
        <div key={l} style={{ padding: '6px 0' }}>
          <div style={muted}>{l}</div>
          <div style={row}>
            <span>Puesto {eur(v.puesto)} · Cobrado {eur(v.cobrado)}</span>
            <b className={v.neto >= 0 ? 'pos' : 'neg'}>{v.neto >= 0 ? '+' : '−'}{eur(Math.abs(v.neto))}</b>
          </div>
        </div>
      ))}
    </div>
  )
  return (
    <>
      <div className="grid g2" style={{ margin: '14px 0 6px' }}>{bloque('Juego', d.juego)}{bloque('Trading', d.trading)}</div>
      <div style={{ ...muted, marginBottom: 14 }}>Puesto = dinero que has metido. Cobrado = dinero que has sacado. Los importes en dólares se suman como euros.</div>
    </>
  )
}
