export default function RitmoMini({ s, eur }) {
  if (!s || !s.month) return null
  const [y, m] = s.month.split('-').map(Number)
  const dias = new Date(y, m, 0).getDate()
  const hoy = new Date()
  const actual = hoy.getFullYear() === y && hoy.getMonth() + 1 === m
  const trans = actual ? hoy.getDate() : dias
  const arr = Array.from({ length: dias }, (_, i) => (s.por_dia && s.por_dia[s.month + '-' + String(i + 1).padStart(2, '0')]) || 0)
  const media = trans ? s.gastos / trans : 0
  const tope = Math.max(media * 3, 20)
  const max = Math.max(1, Math.min(Math.max(...arr), tope))
  const proy = media * dias
  const prev = (s.serie || []).slice(-4, -1)
  const media3 = prev.length ? prev.reduce((a, p) => a + p.gastos, 0) / prev.length : 0
  const dif = media3 > 0 ? Math.round(((proy - media3) / media3) * 100) : null
  return (
    <div className="card ritmo-mini">
      <div className="ritmo-head">
        <h2 style={{ margin: 0 }}>Ritmo de gasto</h2>
        <span className="ritmo-media">media {eur(media)}/día</span>
      </div>
      <div className="ritmo-bars">
        {arr.map((v, i) => {
          const alto = Math.min(v, max)
          return (
            <div key={i} className="ritmo-col" title={'Día ' + (i + 1) + ': ' + eur(v)}>
              <div style={{ height: Math.max(3, (alto / max) * 100) + '%', borderRadius: 3, background: v > tope ? 'linear-gradient(180deg,#ff7ab8,#ff5a9a)' : 'linear-gradient(180deg,#8b7cff,#4da3ff)', opacity: actual && i + 1 > trans ? 0.18 : 0.95 }} />
            </div>
          )
        })}
        {media > 0 && media <= max && <div className="ritmo-linea" style={{ bottom: (media / max) * 100 + '%' }} />}
      </div>
      <div className="ritmo-pie">
        {actual ? <>Proyección: <b>{eur(proy)}</b></> : <>Total: <b>{eur(s.gastos)}</b></>}
        {actual && dif !== null && <span className="ritmo-dif"> · {dif >= 0 ? '+' : ''}{dif}% vs media 3 meses</span>}
      </div>
    </div>
  )
}
