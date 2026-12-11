import { useEffect, useState } from 'react'
import { Ico } from './Movil.jsx'

const EMOJI = { Compras: '🛍️', Supermercado: '🛒', 'Restauración': '🍔', 'Suscripciones': '🔁', Ocio: '🎮', Salud: '❤️', Transporte: '🚌', Viajes: '✈️', Trading: '📈', Juego: '🎲', Ingreso: '💰', 'Nómina': '💼', Transferencia: '↔️', 'Familia y amigos': '👥', Impuestos: '🏛️', Hogar: '🏠', 'Educación': '🎓', Comisiones: '💳', Efectivo: '💵', Beca: '🎓' }
const GRAD = [['#8b7cff', '#5b3fd0'], ['#4da3ff', '#2b6fd6'], ['#6fe3a8', '#2fa36b'], ['#ffb86b', '#d9822b'], ['#ff8fa8', '#d9547a'], ['#c58bff', '#8a4fd6']]
const grad = (s) => { let h = 0; for (const c of s || '') h = (h * 31 + c.charCodeAt(0)) % 997; return GRAD[h % GRAD.length] }

export function InicioMovil2({ s, txs, accounts, setView, api, eur, nombre }) {
  const [obj, setObj] = useState(null)
  useEffect(() => { api('/objetivo').then((r) => setObj(r && r.objetivo)).catch(() => {}) }, [])

  const [ent, dec] = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(s.patrimonio || 0).split(',')
  const ser = s.serie || []
  const ser3 = ser.slice(-3)
  const ing3 = ser3.reduce((a, m) => a + m.ingresos, 0)
  const ahorro = ing3 - ser3.reduce((a, m) => a + m.gastos, 0)

  const [y, m] = (s.month || '').split('-').map(Number)
  const dias = y ? new Date(y, m, 0).getDate() : 30
  const hoy = new Date()
  const actual = !!y && hoy.getFullYear() === y && hoy.getMonth() + 1 === m
  const trans = actual ? hoy.getDate() : dias
  const proy = trans ? (s.gastos / trans) * dias : 0
  const prev = ser.slice(-4, -1)
  const media3 = prev.length ? prev.reduce((a, p) => a + p.gastos, 0) / prev.length : 0
  const dif = media3 > 0 ? Math.round(((proy - media3) / media3) * 100) : null
  const mesPas = ser.length > 1 ? ser[ser.length - 2].gastos : null

  const porDia = Array(dias).fill(0)
  txs.forEach((t) => { if (t.amount < 0) { const d = Number(String(t.booking_date).slice(8, 10)); if (d >= 1 && d <= dias) porDia[d - 1] += -t.amount } })
  let ac = 0
  const cum = porDia.map((v) => (ac += v))
  const esc = s.gastos > 0 && ac > 0 ? s.gastos / ac : 1
  const real = cum.slice(0, trans).map((v) => v * esc)
  const maxV = Math.max(proy, real[real.length - 1] || 0, 1)
  const X = (i) => (dias > 1 ? (i / (dias - 1)) * 300 : 0)
  const Yv = (v) => 84 - (v / maxV) * 74
  const linea = real.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yv(v).toFixed(1)).join(' ')
  const area = real.length ? linea + ' L' + X(real.length - 1).toFixed(1) + ' 84 L0 84 Z' : ''
  const ult = real.length ? real[real.length - 1] : 0
  const punt = actual && real.length ? 'M' + X(real.length - 1).toFixed(1) + ' ' + Yv(ult).toFixed(1) + ' L300 ' + Yv(proy).toFixed(1) : ''

  const iso = (d) => d.toISOString().slice(0, 10)
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1)
  const cuando = (f) => (f === iso(hoy) ? 'Hoy' : f === iso(ayer) ? 'Ayer' : f.slice(8) + '/' + f.slice(5, 7))
  const acts = [['Cuentas', 'wallet', 'cuentas'], ['Informes', 'chart', 'informes'], ['Anual', 'anual', 'anual'], ['Más', 'dots', 'mas']]
  const cuentas = (accounts || []).filter((a) => a.balance > 0.005).sort((a, b) => b.balance - a.balance).slice(0, 5)
  const pct = obj && obj.meta ? Math.max(0, Math.min(100, (s.patrimonio / obj.meta) * 100)) : 0

  return (
    <div className="mv-inicio">
      <div className="mv-top">
        <button className="mv-avatar" onClick={() => setView('mas')} aria-label="Más">E</button>
        <button className="mv-search" onClick={() => setView('movimientos')}><Ico n="search" /><span>Buscar</span></button>
        <button className="mv-rb" onClick={() => setView('informes')} aria-label="Informes"><Ico n="chart" /></button>
        <button className="mv-rb" onClick={() => setView('cuentas')} aria-label="Cuentas"><Ico n="wallet" /></button>
      </div>

      <div className="mv-hero">
        <span className="mv-eti">Patrimonio total · EUR</span>
        <div className="mv-bal">{ent}<small>,{dec} €</small></div>
        <div className="mv-inv">{eur(s.invertido)} en inversión · {(accounts || []).length} cuentas</div>
        <button className="mv-chip" onClick={() => setView('cuentas')}>Cuentas</button>
      </div>

      <div className="mv-acts">
        {acts.map(([l, ic, v]) => (
          <button key={l} className="mv-act" onClick={() => setView(v)}><span className="mv-circ"><Ico n={ic} /></span><span>{l}</span></button>
        ))}
      </div>

      <div className="mv-card">
        <div className="mv-ct"><b>Últimos movimientos</b><button className="mv-link" onClick={() => setView('movimientos')}>Ver todo</button></div>
        {txs.slice(0, 5).map((t) => {
          const g = grad(t.category)
          return (
            <div className="mv-tx" key={t.id}>
              <span className="mv-ico" style={{ background: 'linear-gradient(135deg,' + g[0] + ',' + g[1] + ')' }}>{EMOJI[t.category] || '💳'}</span>
              <div className="mv-tn"><b>{nombre(t)}</b><small>{cuando(t.booking_date)} · {t.account}</small></div>
              <b className={t.amount < 0 ? '' : 'pos'}>{(t.amount > 0 ? '+' : '') + eur(t.amount)}</b>
            </div>
          )
        })}
        {txs.length === 0 && <div className="mv-ss" style={{ padding: 14 }}>Sin movimientos este mes</div>}
      </div>

      <div className="mv-kpis">
        <div className="mv-kpi"><span>Ingresos</span><b className="pos">{eur(s.ingresos)}</b><small>Mes en curso</small></div>
        <div className="mv-kpi"><span>Gastos</span><b className="neg">{eur(s.gastos)}</b><small>Mes en curso</small></div>
        <div className="mv-kpi hl"><span>Ahorro 3 meses</span><b>{eur(ahorro)}</b><small>{ing3 ? Math.round((ahorro / ing3) * 100) : 0}% de tus ingresos</small></div>
        <div className="mv-kpi"><span>Proyección fin de mes</span><b>{eur(actual ? proy : s.gastos)}</b><small>{actual && dif !== null ? (dif >= 0 ? '+' : '') + dif + '% vs media 3 meses' : 'Gasto del mes'}</small></div>
      </div>

      <div className="mv-card mv-spark">
        <div className="mv-ct"><span>Gastado este mes</span></div>
        <div className="mv-big">{eur(s.gastos)}</div>
        {mesPas !== null && <div className="mv-ss">{s.gastos <= mesPas ? '▼' : '▲'} {eur(mesPas)} el mes pasado</div>}
        <svg viewBox="0 0 300 92" preserveAspectRatio="none" style={{ marginTop: 10 }}>
          <defs><linearGradient id="mvg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8b7cff" stopOpacity=".55" /><stop offset="1" stopColor="#8b7cff" stopOpacity="0" /></linearGradient></defs>
          {area && <path d={area} fill="url(#mvg)" />}
          {linea && <path d={linea} fill="none" stroke="#b9b0ff" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
          {punt && <path d={punt} fill="none" stroke="#b9b0ff" strokeWidth="2" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="mv-ax"><span>1</span><span>6</span><span>11</span><span>16</span><span>21</span><span>26</span><span>{dias}</span></div>
      </div>

      <div className="mv-card">
        <div className="mv-ct"><b>Tus cuentas</b><button className="mv-link" onClick={() => setView('cuentas')}>Ver todas</button></div>
        {cuentas.map((a, i) => (
          <div className="mv-acc" key={i}>
            <i>{(a.name || a.alias || '?').slice(0, 1).toUpperCase()}</i>
            <span>{a.name || a.alias || 'Cuenta'}</span>
            <b>{eur(a.balance)}</b>
          </div>
        ))}
      </div>

      {obj && obj.meta ? (
        <div className="mv-card" style={{ padding: '12px 16px 14px' }}>
          <div className="mv-ct" style={{ paddingTop: 2 }}><b>{obj.nombre || 'Objetivo de ahorro'}</b><span className="mv-ss">{Math.round(pct)}%</span></div>
          <div className="mv-bar"><i style={{ width: pct + '%' }} /></div>
          <div className="mv-ss" style={{ marginTop: 8 }}>{eur(s.patrimonio)} de {eur(obj.meta)}</div>
        </div>
      ) : null}
    </div>
  )
}
