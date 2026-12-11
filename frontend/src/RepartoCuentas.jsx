import { useEffect, useState } from 'react'

const COL = ['#8b7cff', '#4da3ff', '#6fe3a8', '#ffb86b', '#ff8fa8', '#c58bff']

export default function RepartoCuentas({ api, eur }) {
  const [a, setA] = useState([])
  useEffect(() => { api('/accounts').then(setA).catch(() => {}) }, [])
  const items = a.filter((x) => x.balance > 0.005).sort((x, y) => y.balance - x.balance)
  const total = items.reduce((s, x) => s + x.balance, 0)
  if (!total) return null
  const R = 54
  const C = 2 * Math.PI * R
  let acum = 0
  return (
    <div className="card rep-card">
      <div className="rep-donut">
        <svg viewBox="0 0 140 140" width="150" height="150">
          <g transform="rotate(-90 70 70)">
            <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="16" />
            {items.map((x, i) => {
              const len = (x.balance / total) * C
              const el = (
                <circle key={x.id} cx="70" cy="70" r={R} fill="none" stroke={COL[i % COL.length]} strokeWidth="16"
                  strokeDasharray={Math.max(len - 2, 0.6) + ' ' + C} strokeDashoffset={-acum} strokeLinecap="butt">
                  <title>{x.name + ': ' + eur(x.balance)}</title>
                </circle>
              )
              acum += len
              return el
            })}
          </g>
        </svg>
        <div className="rep-centro">
          <b>{eur(total)}</b>
          <span>en cuentas</span>
        </div>
      </div>
      <div className="rep-leg">
        <h2 style={{ margin: '0 0 8px' }}>Dónde está tu dinero</h2>
        {items.map((x, i) => (
          <div key={x.id} className="rep-fila">
            <i style={{ background: COL[i % COL.length] }} />
            <span className="rep-nom">{x.name}</span>
            <b>{eur(x.balance)}</b>
            <small>{Math.round((x.balance / total) * 100)}%</small>
          </div>
        ))}
      </div>
    </div>
  )
}
