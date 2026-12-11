import { useEffect, useRef, useState } from 'react'

export function useMovil() {
  const q = '(max-width: 800px)'
  const [m, setM] = useState(typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const f = () => setM(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  return m
}

const PATHS = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  chart: 'M5 20V11M12 20V4M19 20v-6',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14.5h.01',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  anual: 'M7 3v4M17 3v4M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  admin: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  chev: 'M9 6l6 6-6 6',
}
export const Ico = ({ n, w = 1.9 }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === 'dots' ? 3.2 : w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
)

const EMOJI = { Compras: '🛍️', Supermercado: '🛒', 'Restauración': '🍔', 'Suscripciones': '🔁', Ocio: '🎮', Salud: '❤️', Transporte: '🚌', Viajes: '✈️', Trading: '📈', Juego: '🎲', Ingreso: '💰', 'Nómina': '💼', Transferencia: '↔️', 'Familia y amigos': '👥', Impuestos: '🏛️', Hogar: '🏠', 'Educación': '🎓', Comisiones: '💳', Efectivo: '💵', Beca: '🎓' }
const GRAD = [['#8b7cff', '#5b3fd0'], ['#4da3ff', '#2b6fd6'], ['#6fe3a8', '#2fa36b'], ['#ffb86b', '#d9822b'], ['#ff8fa8', '#d9547a'], ['#c58bff', '#8a4fd6']]
const grad = (s) => { let h = 0; for (const c of s || '') h = (h * 31 + c.charCodeAt(0)) % 997; return GRAD[h % GRAD.length] }

export function ShellMovil({ view, setView, children }) {
  const tabs = [['resumen', 'Inicio', 'home'], ['informes', 'Informes', 'chart'], ['cuentas', 'Cuentas', 'wallet'], ['movimientos', 'Movs.', 'list'], ['mas', 'Más', 'dots']]
  const on = (k) => (k === 'mas' ? ['mas', 'anual', 'admin'].includes(view) : view === k)
  return (
    <div className="app mv-shell" data-theme="glass">
      <main className="mv-main">{children}</main>
      <nav className="mv-nav">
        {tabs.map(([k, l, ic]) => (
          <button key={k} className={'mv-tab' + (on(k) ? ' on' : '')} onClick={() => setView(k)}>
            <Ico n={ic} /><span>{l}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

export function MasMovil({ setView, onLogout }) {
  const fila = (ic, txt, fn) => (
    <button className="mv-fila" onClick={fn}><span className="mv-fi"><Ico n={ic} /></span><span style={{ flex: 1, textAlign: 'left' }}>{txt}</span><Ico n="chev" /></button>
  )
  return (
    <div className="mv-mas">
      <h1 className="mv-h1">Más</h1>
      <div className="mv-card" style={{ padding: 8 }}>
        {fila('anual', 'Resumen anual', () => setView('anual'))}
        {fila('admin', 'Admin y seguridad', () => setView('admin'))}
        {fila('out', 'Salir', onLogout)}
      </div>
    </div>
  )
}

export function InicioMovil({ s, txs, accounts, setView, api, eur, nombre }) {
  const [obj, setObj] = useState(null)
  const [pag, setPag] = useState(0)
  useEffect(() => { api('/objetivo').then((r) => setObj(r && r.objetivo)).catch(() => {}) }, [])

  const [ent, dec] = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(s.patrimonio || 0).split(',')
  const ser3 = (s.serie || []).slice(-3)
  const ing3 = ser3.reduce((a, m) => a + m.ingresos, 0)
  const gas3 = ser3.reduce((a, m) => a + m.gastos, 0)
  const ahorro = ing3 - gas3

  const [y, m] = (s.month || '').split('-').map(Number)
  const dias = y ? new Date(y, m, 0).getDate() : 30
  const hoy = new Date()
  const actual = y && hoy.getFullYear() === y && hoy.getMonth() + 1 === m
  const trans = actual ? hoy.getDate() : dias
  const proy = trans ? (s.gastos / trans) * dias : 0
  const prev = (s.serie || []).slice(-4, -1)
  const media3 = prev.length ? prev.reduce((a, p) => a + p.gastos, 0) / prev.length : 0
  const dif = media3 > 0 ? Math.round(((proy - media3) / media3) * 100) : null

  const tarjetas = []
  tarjetas.push(
    <div key="p" className="mv-slide">
      <span className="mv-sl">{actual ? 'Proyección a fin de mes' : 'Gasto del mes'}</span>
      <b className="mv-sv">{eur(actual ? proy : s.gastos)}</b>
      <span className="mv-ss">{actual && dif !== null ? (dif >= 0 ? '+' : '') + dif + '% frente a tu media de 3 meses' : 'Media ' + eur(trans ? s.gastos / trans : 0) + ' al día'}</span>
    </div>
  )
  if (obj && obj.meta) {
    const pct = Math.max(0, Math.min(100, (s.patrimonio / obj.meta) * 100))
    tarjetas.push(
      <div key="o" className="mv-slide">
        <span className="mv-sl">{obj.nombre || obj.name || obj.titulo || 'Objetivo de ahorro'}</span>
        <b className="mv-sv">{Math.round(pct)}%</b>
        <div className="mv-bar"><i style={{ width: pct + '%' }} /></div>
        <span className="mv-ss">{eur(s.patrimonio)} de {eur(obj.meta)}</span>
      </div>
    )
  }
  tarjetas.push(
    <div key="a" className="mv-slide">
      <span className="mv-sl">Ahorro de los últimos 3 meses</span>
      <b className="mv-sv" style={{ color: ahorro >= 0 ? '#7ff0b8' : '#ff9fb8' }}>{eur(ahorro)}</b>
      <span className="mv-ss">{ing3 ? Math.round((ahorro / ing3) * 100) : 0}% de tus ingresos</span>
    </div>
  )

  const iso = (d) => d.toISOString().slice(0, 10)
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1)
  const cuando = (f) => (f === iso(hoy) ? 'Hoy' : f === iso(ayer) ? 'Ayer' : f.slice(8) + '/' + f.slice(5, 7))
  const acts = [['Cuentas', 'wallet', 'cuentas'], ['Informes', 'chart', 'informes'], ['Anual', 'anual', 'anual'], ['Más', 'dots', 'mas']]

  return (
    <div className="mv-inicio">
      <div className="mv-top">
        <button className="mv-avatar" onClick={() => setView('mas')} aria-label="Más">E</button>
        <button className="mv-search" onClick={() => setView('movimientos')}><Ico n="search" /><span>Buscar</span></button>
        <button className="mv-rb" onClick={() => setView('informes')} aria-label="Informes"><Ico n="chart" /></button>
        <button className="mv-rb" onClick={() => setView('cuentas')} aria-label="Cuentas"><Ico n="wallet" /></button>
      </div>

      <div className="mv-hero">
        <span className="mv-eti">Patrimonio · EUR</span>
        <div className="mv-bal">{ent}<small>,{dec} €</small></div>
        <div className="mv-mes"><span className="pos">▲ {eur(s.ingresos)}</span><span className="neg">▼ {eur(s.gastos)}</span></div>
        <div className="mv-inv">{eur(s.invertido)} en inversión · {accounts.length} cuentas</div>
        <button className="mv-chip" onClick={() => setView('cuentas')}>Cuentas</button>
      </div>

      <div className="mv-acts">
        {acts.map(([l, ic, v]) => (
          <button key={l} className="mv-act" onClick={() => setView(v)}><span className="mv-circ"><Ico n={ic} /></span><span>{l}</span></button>
        ))}
      </div>

      <div className="mv-car" onScroll={(e) => { const el = e.currentTarget; const w = el.firstChild ? el.firstChild.getBoundingClientRect().width + 12 : 1; setPag(Math.round(el.scrollLeft / w)) }}>
        {tarjetas}
      </div>
      <div className="mv-dots">{tarjetas.map((_, i) => <i key={i} className={i === pag ? 'on' : ''} />)}</div>

      <div className="mv-card">
        <div className="mv-ct"><b>Últimos movimientos</b><button className="mv-link" onClick={() => setView('movimientos')}>Ver todos</button></div>
        {txs.slice(0, 6).map((t) => {
          const g = grad(t.category)
          return (
            <div className="mv-tx" key={t.id}>
              <span className="mv-ico" style={{ background: 'linear-gradient(135deg,' + g[0] + ',' + g[1] + ')' }}>{EMOJI[t.category] || '💳'}</span>
              <div className="mv-tn"><b>{nombre(t)}</b><small>{cuando(t.booking_date)} · {t.account}</small></div>
              <b className={t.amount < 0 ? '' : 'pos'}>{(t.amount > 0 ? '+' : '') + eur(t.amount)}</b>
            </div>
          )
        })}
        {txs.length === 0 && <div className="mv-ss" style={{ padding: 16 }}>Sin movimientos este mes</div>}
      </div>
    </div>
  )
}


export function ResumenMovil({ children, setView }) {
  const ref = useRef(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const arreglar = () => {
      root.querySelectorAll('h1,h2,h3,h4,b,strong,span,div,p').forEach((el) => {
        if (el.children.length) return
        const t = el.textContent.trim()
        if (t === 'Últimos movimientos') {
          const c = el.closest('.card, section, article') || el.parentElement
          if (c && !c.dataset.mvOculto) { c.dataset.mvOculto = '1'; c.style.display = 'none' }
        }
        if (t === 'invertido') {
          let r = el
          while (r && r !== root && !r.querySelector('svg')) r = r.parentElement
          if (r && r !== root && !r.dataset.mvRing) {
            r.dataset.mvRing = '1'
            const c = r.closest('.card') || r.parentElement
            if (c) c.style.position = 'relative'
            r.style.cssText += ';position:absolute;right:16px;top:16px;left:auto;bottom:auto;margin:0;z-index:2'
          }
        }
      })
    }
    arreglar()
    const mo = new MutationObserver(arreglar)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])
  return (
    <div ref={ref} className="mv-res">
      <div className="mv-accesos">
        <button aria-label="Informes" onClick={() => setView('informes')}><Ico n="chart" /></button>
        <button aria-label="Cuentas" onClick={() => setView('cuentas')}><Ico n="wallet" /></button>
        <button aria-label="Resumen anual" onClick={() => setView('anual')}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg></button>
      </div>
      {children}
    </div>
  )
}


export function RingArriba({ children }) {
  const ref = useRef(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const arreglar = () => {
      root.querySelectorAll('div,span,small,p').forEach((el) => {
        if (el.children.length || el.textContent.trim() !== 'invertido') return
        let r = el
        while (r && r !== root && !r.querySelector('svg')) r = r.parentElement
        if (r && r !== root && !r.dataset.mvRing) {
          r.dataset.mvRing = '1'
          const c = r.closest('.card') || r.parentElement
          if (c) c.style.position = 'relative'
          r.style.cssText += ';position:absolute;right:18px;top:18px;left:auto;bottom:auto;margin:0;z-index:2'
        }
      })
    }
    arreglar()
    const mo = new MutationObserver(arreglar)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])
  return <div ref={ref} style={{ display: 'contents' }}>{children}</div>
}
