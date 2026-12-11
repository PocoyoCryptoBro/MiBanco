import { useEffect, useState } from 'react'

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const nombre = (ym) => (ym ? MESES[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4) : '')

export default function Anual({ api, eur }) {
  const hoy = new Date().getFullYear()
  const [y, setY] = useState(hoy)
  const [d, setD] = useState(null)
  useEffect(() => { api('/anual?year=' + y).then(setD).catch(() => setD(null)) }, [y])

  const vacio = !d || !d.meses || d.meses.length === 0
  const max = vacio ? 1 : Math.max(1, ...d.meses.flatMap((m) => [m.ingresos, m.gastos]))
  const maxc = !vacio && d.categorias.length ? d.categorias[0].total : 1
  const mejorMes = !vacio && d.mejor ? d.mejor[0] : null

  return (
    <div className="an-wrap">
      <div className="an-head">
        <div className="an-year">
          <button className="an-nav" onClick={() => setY(y - 1)} aria-label="Año anterior">‹</button>
          <b>{y}</b>
          <button className="an-nav" onClick={() => setY(y + 1)} disabled={y >= hoy} aria-label="Año siguiente">›</button>
        </div>
      </div>

      {vacio ? <div className="card muted">Sin datos de {y}</div> : (
        <>
          <div className="an-kpis">
            <div className="card an-kpi"><span>Ingresos</span><b className="pos">{eur(d.ingresos)}</b></div>
            <div className="card an-kpi"><span>Gastos</span><b className="neg">{eur(d.gastos)}</b></div>
            <div className="card an-kpi hl"><span>Ahorro</span><b>{eur(d.ahorro)}</b><small>{d.tasa}% de tus ingresos</small></div>
            <div className="card an-kpi">
              <span>Mejor / peor mes</span>
              <b style={{ fontSize: '1.05rem' }}>{d.mejor ? nombre(d.mejor[0]) : '—'} <em className="pos">{d.mejor ? eur(d.mejor[1]) : ''}</em></b>
              <small>{d.peor ? nombre(d.peor[0]) + ' · ' : ''}<span className="neg">{d.peor ? eur(d.peor[1]) : ''}</span></small>
            </div>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Mes a mes</h2>
            <div className="an-chart">
              <div className="an-grid"><i /><i /><i /></div>
              {d.meses.map((m) => (
                <div key={m.mes} className={'an-mes' + (m.mes === mejorMes ? ' best' : '')} title={nombre(m.mes) + ' · ingresos ' + eur(m.ingresos) + ' · gastos ' + eur(m.gastos)}>
                  <div className="an-bars">
                    <div className="an-b in" style={{ height: Math.max(1.5, (m.ingresos / max) * 100) + '%' }} />
                    <div className="an-b out" style={{ height: Math.max(1.5, (m.gastos / max) * 100) + '%' }} />
                  </div>
                  <span>{MESES[Number(m.mes.slice(5, 7)) - 1]}</span>
                </div>
              ))}
            </div>
            <div className="an-leyenda"><span><i className="in" />Ingresos</span><span><i className="out" />Gastos</span></div>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>En qué se ha ido el año</h2>
            <div className="an-cats">
              {d.categorias.map((c) => (
                <div key={c.categoria} className="an-cat">
                  <div className="an-cat-top">
                    <span>{c.categoria}</span>
                    <span><b>{eur(c.total)}</b> <small>{d.gastos > 0 ? Math.round((c.total / d.gastos) * 100) : 0}%</small></span>
                  </div>
                  <div className="an-track"><i style={{ width: (c.total / maxc) * 100 + '%' }} /></div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
