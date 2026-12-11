import { useEffect, useState } from 'react'

export default function RendimientoIbkr({ api, eur }) {
  const [d, setD] = useState(null)
  useEffect(() => { api('/inversion/rendimiento').then(setD).catch(() => setD(null)) }, [])
  if (!d || !d.aportado) return null
  const g = d.ganancia
  const pos = g >= 0
  const ratio = Math.min(100, Math.max(0, (d.valor / d.aportado) * 100))
  return (
    <div className="card rend-card">
      <div className="rend-top">
        <h2 style={{ margin: 0 }}>Rendimiento IBKR</h2>
        <span className="rend-tag">invertido</span>
      </div>
      <div className="rend-main">
        <b className={pos ? 'pos' : 'neg'}>{(pos ? '+' : '') + eur(g)}</b>
        <span className={pos ? 'pos' : 'neg'}>{(pos ? '+' : '') + d.pct.toFixed(2)}%</span>
      </div>
      <div className="rend-barra"><i style={{ width: ratio + '%' }} /></div>
      <div className="rend-datos">
        <div><span>Aportado</span><b>{eur(d.aportado)}</b></div>
        <div><span>Valor hoy</span><b>{eur(d.valor)}</b></div>
        <div><span>En dólares</span><b>{d.valor_usd.toFixed(2)} $</b></div>
        <div><span>EUR/USD</span><b>{d.tasa}</b></div>
      </div>
    </div>
  )
}
