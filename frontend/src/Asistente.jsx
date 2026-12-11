import { useEffect, useRef, useState } from 'react'

const SUG = ['¿Cuánto he gastado este mes?', '¿En qué categoría gasto más?', '¿Cuánto he ahorrado en los últimos 3 meses?', '¿Cuál ha sido mi mayor gasto reciente?']

export default function Asistente() {
  const [abierto, setAbierto] = useState(false)
  const [msgs, setMsgs] = useState([])
  const [q, setQ] = useState('')
  const [cargando, setCargando] = useState(false)
  const fin = useRef(null)
  useEffect(() => { if (fin.current) fin.current.scrollIntoView({ behavior: 'smooth' }) }, [msgs, cargando, abierto])

  const preguntar = async (texto) => {
    const t = (texto || q).trim()
    if (!t || cargando) return
    setQ('')
    setMsgs((m) => [...m, { r: 'u', t }])
    setCargando(true)
    try {
      const r = await fetchRetry('/api/ia/preguntar', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'banco' },
        body: JSON.stringify({ pregunta: t }),
      })
      const d = await r.json().catch(() => ({}))
      setMsgs((m) => [...m, { r: 'a', t: r.ok ? d.respuesta : (d.detail || 'No he podido responder ahora.') }])
    } catch {
      setMsgs((m) => [...m, { r: 'a', t: 'No he podido conectar con el servidor.' }])
    }
    setCargando(false)
  }

  if (!abierto) {
    return (
      <button className="ia-fab" aria-label="Asistente IA" onClick={() => setAbierto(true)}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zM18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6z" /></svg>
      </button>
    )
  }
  return (
    <div className="ia-panel">
      <div className="ia-head"><b>Pregunta a tu banco</b><button onClick={() => setAbierto(false)} aria-label="Cerrar">✕</button></div>
      <div className="ia-msgs">
        {msgs.length === 0 && <div className="ia-m ia-a">Hola Eric. Pregúntame lo que quieras sobre tus cuentas, gastos o ahorro.</div>}
        {msgs.map((m, i) => <div key={i} className={'ia-m ' + (m.r === 'u' ? 'ia-u' : 'ia-a')}>{m.t}</div>)}
        {cargando && <div className="ia-m ia-a ia-pun">Pensando…</div>}
        <div ref={fin} />
      </div>
      {msgs.length === 0 && <div className="ia-sug">{SUG.map((s) => <button key={s} onClick={() => preguntar(s)}>{s}</button>)}</div>}
      <form className="ia-in" onSubmit={(e) => { e.preventDefault(); preguntar() }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escribe tu pregunta…" />
        <button type="submit" disabled={cargando}>Enviar</button>
      </form>
    </div>
  )
}


async function fetchRetry(u, o) {
  let r = await fetch(u, o)
  if (!r.ok) {
    await new Promise((x) => setTimeout(x, 1500))
    r = await fetch(u, o)
  }
  return r
}
