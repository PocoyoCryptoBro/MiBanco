import { useEffect, useState } from 'react'

const CATS = ["Ingreso","Gasto","Nómina","Transferencia","Compras","Supermercado","Restauración","Transporte","Suscripciones","Ocio","Salud","Hogar","Viajes","Educación","Comisiones","Impuestos","Trading","Familia y amigos","Efectivo","Juego","Beca"].sort()
const J = { 'Content-Type': 'application/json' }
const muted = { opacity: 0.65, fontSize: 13 }

export default function Pendientes({ api, eur }) {
  const [l, setL] = useState([])
  const [sel, setSel] = useState({})
  const [oculto, setOculto] = useState({})
  const [msg, setMsg] = useState('')
  const cargar = () => api('/admin/pendientes').then(setL).catch(() => {})
  useEffect(() => { cargar() }, [])
  const aplicar = async (g) => {
    const c = sel[g.clave]
    if (!c) return
    if (g.clave.length < 3) { setMsg('Nombre demasiado corto para crear una regla'); return }
    try {
      const r = await api('/admin/rules', { method: 'POST', headers: J, body: JSON.stringify({ pattern: g.clave, category: c, aplicar: true }) })
      setMsg(g.nombre + ' → ' + c + ' · ' + r.aplicados + ' movimientos')
      cargar()
    } catch (e) { setMsg('No se pudo guardar la regla') }
  }
  const vis = l.filter((g) => !oculto[g.clave])
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h2 style={{ marginTop: 0 }}>Sin categoría concreta</h2>
      <div style={muted}>Comercios que han quedado en Gasto, Ingreso u Otros. Elige categoría y se crea una regla para todos sus movimientos, pasados y futuros.</div>
      {msg && <div style={{ margin: '8px 0' }}>{msg}</div>}
      <div style={{ maxHeight: 420, overflowY: 'auto', marginTop: 8 }}>
        {vis.length === 0 && <div style={muted}>Todo categorizado ✔</div>}
        {vis.map((g) => (
          <div key={g.clave} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 22px 8px 0', flexWrap: 'wrap' }}>
            <span style={{ flex: '1 1 200px' }}>{g.nombre}<div style={muted}>{g.n} mov · {eur(g.total)} · {g.desde} → {g.hasta}</div></span>
            <select value={sel[g.clave] || ''} onChange={(e) => setSel({ ...sel, [g.clave]: e.target.value })}>
              <option value="">Categoría…</option>
              {CATS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <button className="btn dark" disabled={!sel[g.clave]} onClick={() => aplicar(g)}>Aplicar</button>
            <button className="btn ghost" onClick={() => { setOculto({ ...oculto, [g.clave]: true }); api('/admin/pendientes/ignorar', { method: 'POST', headers: J, body: JSON.stringify({ clave: g.clave }) }).catch(() => {}) }}>Ignorar</button>
          </div>
        ))}
      </div>
    </div>
  )
}
