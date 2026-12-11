export default function Ritmo({ s, eur }) {
  if (!s || !s.month) return null
  const [y, m] = s.month.split('-').map(Number)
  const dias = new Date(y, m, 0).getDate()
  const arr = Array.from({ length: dias }, (_, i) => (s.por_dia && s.por_dia[s.month + '-' + String(i + 1).padStart(2, '0')]) || 0)
  const media = s.gastos / dias
  const tope = Math.max(media * 3, 20)
  const max = Math.max(1, Math.min(Math.max(...arr), tope))
  return (
    <div className="card cal-tira" style={{ margin: '14px 0' }}>
      <h2 style={{ margin: '0 0 10px' }}>Calendario de gasto · {s.month}</h2>
      <div className="cal-fila">
        {arr.map((v, i) => (
          <div key={i} className="cal-dia" title={'Día ' + (i + 1) + ': ' + eur(v)}
            style={{ background: v > 0 ? 'rgba(139,124,255,' + (0.2 + 0.8 * Math.min(1, v / max)) + ')' : 'rgba(255,255,255,.06)' }}>
            {i + 1}
          </div>
        ))}
      </div>
    </div>
  )
}
