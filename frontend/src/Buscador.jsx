import { useEffect, useState } from 'react'

const muted = { opacity: 0.65, fontSize: 13 }

export default function Buscador({ api, eur }) {
  const [t, setT] = useState('')
  const [r, setR] = useState(null)
  useEffect(() => {
    const q = t.trim()
    if (q.length < 2) { setR(null); return }
    const id = setTimeout(() => { api('/buscar?texto=' + encodeURIComponent(q) + '&meses=24').then(setR).catch(() => setR(null)) }, 350)
    return () => clearTimeout(id)
  }, [t])
  const max = r ? Math.max(1, ...r.meses.map((m) => Math.abs(m.total))) : 1
  return (
    <div className="card" style={{ margin: '14px 0' }}>
      <h2 style={{ marginTop: 0 }}>Buscador de gasto</h2>
      <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Comercio o texto (ej. mercadona)" style={{ width: '100%' }} />
      {r && r.n === 0 && <div style={{ ...muted, marginTop: 8 }}>Sin resultados</div>}
      {r && r.n > 0 && (
        <>
          <div style={{ marginTop: 10 }}><b>{r.n}</b> movimientos · neto <b>{eur(r.neto)}</b> <span style={muted}>(últimos 24 meses)</span></div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 70, marginTop: 10 }}>
            {r.meses.map((m) => (
              <div key={m.mes} title={m.mes + ': ' + eur(m.total) + ' · ' + m.n + ' mov'} style={{ flex: 1, height: Math.max(3, (Math.abs(m.total) / max) * 100) + '%', borderRadius: 3, background: 'linear-gradient(180deg,#8b7cff,#4da3ff)' }} />
            ))}
          </div>
          <div style={{ marginTop: 10 }}>
            {r.ultimos.map((u, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0' }}>
                <span>{u.nombre}<span style={muted}> · {u.fecha}</span></span>
                <b className={u.importe < 0 ? 'neg' : 'pos'}>{eur(u.importe)}</b>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
