import { useEffect, useState } from 'react'

export default function Alertas({ api }) {
  const [l, setL] = useState([])
  useEffect(() => { api('/alertas-gasto').then(setL).catch(() => {}) }, [])
  return (
    <>
      {l.slice(0, 3).map((a) => (
        <span
          key={a.categoria}
          title={a.categoria + ': ' + Math.round(a.actual) + ' € este mes frente a ' + Math.round(a.media) + ' € de media en el mismo tramo de los últimos 3 meses'}
          style={{ display: 'inline-block', marginLeft: 8, padding: '2px 10px', borderRadius: 999, background: 'var(--soft)', border: '1px solid var(--border)', color: 'var(--neg)', fontSize: 12, fontWeight: 600 }}
        >
          ⚠ {a.categoria} +{Math.round(a.extra)} €
        </span>
      ))}
    </>
  )
}
