import { useEffect, useState } from 'react'

const color = (p) => (p >= 100 ? '#e5484d' : p >= 80 ? '#f5a524' : '#30a46c')
const muted = { opacity: 0.65, fontSize: 13 }
const row = { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0' }

export default function Extras({ api, eur }) {
  const [pos, setPos] = useState([])
  const [pre, setPre] = useState({ items: [], categorias: [] })
  const [sus, setSus] = useState({ total_mensual: 0, items: [] })
  const [busy, setBusy] = useState(false)
  const [cat, setCat] = useState('')
  const [lim, setLim] = useState('')

  const cargar = () => {
    api('/inversion/posiciones').then((r) => setPos(Array.isArray(r) ? r : [])).catch(() => {})
    api('/suscripciones').then(setSus).catch(() => {})
  }
  useEffect(cargar, [])

  const sync = async () => {
    setBusy(true)
    try { await api('/bank/ibkr/sync', { method: 'POST' }) } catch (e) {}
    setTimeout(() => { setBusy(false); cargar() }, 8000)
  }
  const guardar = async () => {
    const c = cat || pre.categorias[0]
    if (!c || !Number(lim)) return
    await api('/presupuestos', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: c, limite: Number(lim) }),
    })
    setLim(''); cargar()
  }
  const borrar = async (c) => {
    await api('/presupuestos/' + encodeURIComponent(c), { method: 'DELETE' })
    cargar()
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ ...row, alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Suscripciones</h3>
          <b>{eur(sus.total_mensual)} / mes</b>
        </div>
        {sus.items.length === 0 && <div style={muted}>No hay suscripciones detectadas.</div>}
        {sus.items.map((s) => (
          <div key={s.nombre} style={row}>
            <div>
              <div>{s.nombre}</div>
              <div style={muted}>Próximo cobro ≈ {s.proximo}</div>
            </div>
            <b>{eur(s.importe)}</b>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ ...row, alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Inversión · posiciones</h3>
          <button className="btn dark" onClick={sync} disabled={busy}>{busy ? 'Sincronizando…' : 'Sincronizar IBKR'}</button>
        </div>
        {pos.length === 0 && <div style={muted}>Sin posiciones todavía.</div>}
        {pos.map((p) => (
          <div key={p.symbol} style={row}>
            <div>
              <div><b>{p.symbol}</b> <span style={muted}>{p.asset_class}</span></div>
              <div style={muted}>{p.qty} × {Number(p.price).toFixed(2)} {p.currency}</div>
            </div>
            <b>{eur(p.value)}</b>
          </div>
        ))}
      </div>
    </>
  )
}
