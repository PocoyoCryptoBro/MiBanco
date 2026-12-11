import { ProximosCobros, Objetivo, Comparativa, ResultadoNeto } from './Panel.jsx'
import Admin from './Admin.jsx'
import Ritmo from "./Ritmo.jsx";
import RitmoMini from "./RitmoMini.jsx";
import RepartoCuentas from "./RepartoCuentas.jsx";
import RendimientoIbkr from "./RendimientoIbkr.jsx";
import Passkeys, { PasskeyLogin } from "./Passkeys.jsx";
import Login, { ConfigAcceso } from "./Acceso.jsx";
import { AprobarLogin } from "./Aprobar.jsx";
import { EnrolarHuella } from "./Huella.jsx";
import Push from "./Push.jsx";
import Asistente from "./Asistente.jsx";
import { InicioMovil2 } from "./Inicio2.jsx";
import { ShellMovil, InicioMovil, MasMovil, useMovil, Ico, ResumenMovil, RingArriba } from "./Movil.jsx";
import Anual from "./Anual.jsx";
import Pendientes from "./Pendientes.jsx";
import Alertas from "./Alertas.jsx";
import Extras from './Extras.jsx'
import { useCallback, useEffect, useState } from "react";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const COLORS = ["#9b72cf", "#e8548c", "#6fd39a", "#f0b86f", "#6fb7f0", "#f08a8a", "#d18ae0", "#8d7fa3"];
const CATS = ["Supermercado", "Restauración", "Transporte", "Suscripciones", "Compras", "Nómina",
  "Bizum", "Gasto", "Ingreso", "Reembolso", "Transferencia", "Sin categoría"];
const NAV = [["resumen", "Resumen", "home"], ["informes", "Informes", "chart"], ["anual", "Resumen anual", "pig"], ["cuentas", "Cuentas", "wallet"], ["movimientos", "Movimientos", "list"]];
const THEMES = [["light", "Claro"], ["dark", "Oscuro"], ["glass", "Cristal"]];
const eur = (n) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n);
const eur0 = (n) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);
const loadTheme = () => { try { return localStorage.getItem("banco-theme") || "light"; } catch { return "light"; } };
const saveTheme = (t) => { try { localStorage.setItem("banco-theme", t); } catch { /* sin almacenamiento */ } };

async function api(path, opts = {}) {
  const r = await fetch("/api" + path, { ...opts, credentials: "same-origin", headers: { "X-Requested-With": "banco", ...(opts.headers || {}) } });
  if (r.status === 401) { const e = new Error("401"); e.status = 401; throw e; }
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

const ICONS = {
  home: "M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  wallet: "M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l3-3h11v3M17 14h2",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  sun: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6L4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  download: "M12 3v12m0 0l-4-4m4 4l4-4M4 21h16",
  palette: "M12 3a9 9 0 1 0 0 18 2 2 0 0 0 2-2c0-1-1-1.5-1-2.5S14 15 15 15h2a4 4 0 0 0 4-4c0-4-4-8-9-8z",
  up: "M7 17L17 7M8 7h9v9",
  down: "M7 7l10 10M16 8v9H7",
  pig: "M4 12a8 7 0 0 1 16 0v3a3 3 0 0 1-3 3h-1l-1 2h-3l-1-2H8a4 4 0 0 1-4-4z",
};
const Icon = ({ name, size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name]} /></svg>
);

const delta = (a, b) => (b ? ((a - b) / b) * 100 : null);
function Delta({ v, invert }) {
  if (v === null) return <span>sin datos del mes anterior</span>;
  const good = invert ? v <= 0 : v >= 0;
  return <span className={good ? "pos" : "neg"}>{v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1)}% vs mes anterior</span>;
}

const safe = (v) => { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
function exportCsv(txs, month) {
  const lines = ["fecha;concepto;cuenta;categoria;importe"];
  txs.forEach((t) => lines.push([safe(t.booking_date), safe(t.counterparty || t.description), safe(t.account), safe(t.category),
    '"' + String(t.amount).replace(".", ",") + '"'].join(";")));
  const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `movimientos-${month}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Kpi({ icon, label, value, sub, hl, tone }) {
  return (
    <div className={"card kpi" + (hl ? " hl" : "")}>
      <div className="kpi-top"><span className="kpi-ic"><Icon name={icon} size={16} /></span><span className="label">{label}</span></div>
      <div className={"kpi-val " + (tone || "")}>{value}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

function Ring({ pct }) {
  return (
    <svg className="ring" viewBox="0 0 42 42" width="120">
      <circle cx="21" cy="21" r="15.9155" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="3" />
      <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"
        strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset="25" />
      <text x="21" y="21.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#fff">{pct}%</text>
      <text x="21" y="27" textAnchor="middle" fontSize="3.2" fill="#fff" opacity=".85">invertido</text>
    </svg>
  );
}

const trimPat = (a, d) => {
  if (d < 3650 || a.length < 2) return a;
  const j = a.findIndex((p) => p.total !== a[0].total);
  return j > 1 ? a.slice(j - 1) : a;
};

function Patrimonio() {
  const [dias, setDias] = useState(90);
  const [pts, setPts] = useState([]);
  const [hi, setHi] = useState(null);
  useEffect(() => {
    let off = false;
    api(`/patrimonio?dias=${dias}`).then((r) => { if (!off) { setPts(trimPat(r.puntos || [], dias)); setHi(null); } }).catch(() => {});
    return () => { off = true; };
  }, [dias]);
  const W = 640, H = 230, P = 30;
  const vals = pts.map((p) => p.total);
  const lo = vals.length ? Math.min(...vals) : 0;
  const top = vals.length ? Math.max(...vals) : 1;
  const span = top - lo || Math.max(1, Math.abs(top) * 0.05);
  const x = (i) => P + (i * (W - 2 * P)) / Math.max(1, pts.length - 1);
  const y = (v) => H - P - ((v - lo + span * 0.1) / (span * 1.2)) * (H - 2 * P);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.total)}`).join(" ");
  const area = pts.length ? `${line} L${x(pts.length - 1)},${H - P} L${x(0)},${H - P} Z` : "";
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - P) / (W - 2 * P)) * (pts.length - 1));
    setHi(Math.max(0, Math.min(pts.length - 1, i)));
  };
  const first = pts[0], last = pts[pts.length - 1];
  const cambio = first && last ? last.total - first.total : 0;
  const shown = hi !== null && pts[hi] ? pts[hi] : last;
  const umbralSalto = Math.max(250, span * 0.25);
  return (
    <div className="chartbox">
      <div className="head">
        <div>
          <h2>Patrimonio</h2>
          <b style={{ fontSize: "1.5rem" }}>{shown ? eur(shown.total) : "—"}</b>{" "}
          <span className={cambio >= 0 ? "pos" : "neg"}>{cambio >= 0 ? "▲" : "▼"} {eur(Math.abs(cambio))}</span>
        </div>
        <div className="range">{[["1M", 30], ["3M", 90], ["6M", 180], ["1A", 365], ["2A", 730], ["Todo", 3650]].map(([l, n]) => <button key={n} className={dias === n ? "on" : ""} onClick={() => setDias(n)}>{l}</button>)}</div>
      </div>
      {pts.length > 1 && (
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ touchAction: "pan-y" }} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHi(null)}>
          <defs><linearGradient id="gp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--accent)", stopOpacity: 0.35 }} /><stop offset="1" style={{ stopColor: "var(--accent)", stopOpacity: 0 }} /></linearGradient></defs>
          {[0, 0.5, 1].map((t) => <line key={t} x1={P} x2={W - P} y1={H - P - t * (H - 2 * P)} y2={H - P - t * (H - 2 * P)} style={{ stroke: "var(--border)" }} />)}
          <path d={area} fill="url(#gp)" />
          <path d={line} fill="none" strokeWidth="2.5" style={{ stroke: "var(--accent)" }} />
          {pts.map((p, i) => {
            if (i === 0) return null;
            const dd = p.total - pts[i - 1].total;
            if (Math.abs(dd) < umbralSalto) return null;
            return (
              <circle key={"salto" + i} cx={x(i)} cy={y(p.total)} r="4.5" strokeWidth="1.5" style={{ fill: dd > 0 ? "var(--pos)" : "var(--neg)", stroke: "var(--card)" }}>
                <title>{p.date + ": " + (dd > 0 ? "+" : "−") + eur(Math.abs(dd))}</title>
              </circle>
            );
          })}
          <text x={P} y={H - 8} fontSize="11" style={{ fill: "var(--muted)" }}>{dias >= 365 ? first.date.slice(0, 7) : first.date.slice(5)}</text>
          <text x={W - P} y={H - 8} fontSize="11" textAnchor="end" style={{ fill: "var(--muted)" }}>{dias >= 365 ? last.date.slice(0, 7) : last.date.slice(5)}</text>
          {hi !== null && pts[hi] && (
            <g>
              <line x1={x(hi)} x2={x(hi)} y1={P / 2} y2={H - P} style={{ stroke: "var(--muted)" }} strokeDasharray="3 3" />
              <circle cx={x(hi)} cy={y(pts[hi].total)} r="5" style={{ fill: "var(--accent)" }} />
            </g>
          )}
        </svg>
      )}
      {hi !== null && pts[hi] && <div className="muted">{pts[hi].date}</div>}
      {pts.length <= 1 && <span className="muted">Todavía no hay datos suficientes</span>}
    </div>
  );
}

function AreaChart({ serie }) {
  const [hi, setHi] = useState(null);
  const W = 640, H = 230, P = 30;
  const max = Math.max(1, ...serie.flatMap((s) => [s.ingresos, s.gastos]));
  const x = (i) => P + (i * (W - 2 * P)) / Math.max(1, serie.length - 1);
  const y = (v) => H - P - (v / max) * (H - 2 * P);
  const line = (k) => serie.map((s, i) => `${i ? "L" : "M"}${x(i)},${y(s[k])}`).join(" ");
  const area = (k) => `${line(k)} L${x(serie.length - 1)},${H - P} L${x(0)},${H - P} Z`;
  const colW = (W - 2 * P) / Math.max(1, serie.length - 1);
  return (
    <div className="chartbox">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" onMouseLeave={() => setHi(null)}>
        <defs>
          <linearGradient id="gi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--pos)", stopOpacity: 0.3 }} /><stop offset="1" style={{ stopColor: "var(--pos)", stopOpacity: 0 }} /></linearGradient>
          <linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--accent)", stopOpacity: 0.35 }} /><stop offset="1" style={{ stopColor: "var(--accent)", stopOpacity: 0 }} /></linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => <line key={t} x1={P} x2={W - P} y1={y(max * t)} y2={y(max * t)} style={{ stroke: "var(--border)" }} />)}
        <path d={area("ingresos")} fill="url(#gi)" /><path className="draw" d={line("ingresos")} fill="none" strokeWidth="2.5" style={{ stroke: "var(--pos)" }} />
        <path d={area("gastos")} fill="url(#gg)" /><path className="draw" d={line("gastos")} fill="none" strokeWidth="2.5" style={{ stroke: "var(--accent)" }} />
        {serie.map((s, i) => <text key={s.month} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" style={{ fill: "var(--muted)" }}>{MESES[+s.month.slice(5) - 1]}</text>)}
        {serie.map((s, i) => <rect key={s.month} x={x(i) - colW / 2} y="0" width={colW} height={H} fill="transparent" onMouseEnter={() => setHi(i)} />)}
        {hi !== null && (
          <g>
            <line x1={x(hi)} x2={x(hi)} y1={P / 2} y2={H - P} style={{ stroke: "var(--muted)" }} strokeDasharray="3 3" />
            <circle cx={x(hi)} cy={y(serie[hi].ingresos)} r="5" style={{ fill: "var(--pos)" }} />
            <circle cx={x(hi)} cy={y(serie[hi].gastos)} r="5" style={{ fill: "var(--accent)" }} />
          </g>
        )}
      </svg>
      {hi !== null && (
        <div className="tip"><b>{MESES[+serie[hi].month.slice(5) - 1]} {serie[hi].month.slice(0, 4)}</b>
          <span>▲ {eur0(serie[hi].ingresos)}</span><span>▼ {eur0(serie[hi].gastos)}</span></div>
      )}
      <div className="muted"><span className="dot" style={{ background: "var(--pos)" }} />Ingresos<span className="dot" style={{ background: "var(--accent)", marginLeft: 14 }} />Gastos</div>
    </div>
  );
}

function Desglose({ cats, txs, month }) {
  const [sel, setSel] = useState(null);
  const names = cats.map(([c]) => c);
  const cat = sel && names.includes(sel) ? sel : names[0];
  if (!cat) return <span className="muted">Sin gastos este mes</span>;
  const list = txs.filter((t) => t.category === cat && t.amount < 0)
    .sort((a, b) => (b.booking_date || "").localeCompare(a.booking_date || ""));
  const total = list.reduce((a, t) => a + Math.abs(t.amount), 0);
  const gastoMes = cats.reduce((a, [, v]) => a + v, 0);
  const g = {};
  list.forEach((t) => {
    const nombre = (t.counterparty || t.description || "—").trim().slice(0, 40);
    const tx = ((t.description || "") + " " + (t.counterparty || "")).toLowerCase();
    const RX_TRF = /^(to|from) /i.test((t.description || "").trim());
    const tipo = tx.includes("bizum") ? "Bizum" : (tx.includes("transfer") || RX_TRF) ? "Transferencia" : "";
    const k = tipo + "|" + nombre;
    g[k] = g[k] || { n: 0, v: 0, tipo, nombre };
    g[k].n += 1;
    g[k].v += Math.abs(t.amount);
  });
  const comercios = Object.entries(g).sort((a, b) => b[1].v - a[1].v).slice(0, 8);
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "4px 0 14px" }}>
        {names.map((c) => (
          <button key={c} className="chip" onClick={() => setSel(c)}
            style={{ cursor: "pointer", border: "none", fontSize: ".8rem", padding: "6px 12px",
              background: c === cat ? "var(--pill-on)" : "var(--soft)",
              color: c === cat ? "var(--pill-on-text)" : "var(--text)" }}>{c}</button>
        ))}
      </div>
      <div className="kpi-val">{eur(total)}</div>
      <div className="kpi-sub">{gastoMes ? Math.round((total / gastoMes) * 100) : 0}% de tus gastos · {list.length} movimientos · {month}</div>
      {[["Bizum", "Bizum"], ["Transferencia", "Transferencias"], ["", cat === "Familia y amigos" ? "Otros pagos" : "Por comercio"]].map(([tp, titulo]) => {
        const items = Object.values(g).filter((v) => v.tipo === tp).sort((a, b) => b.v - a.v).slice(0, 8);
        if (!items.length) return null;
        return (
          <div key={titulo}>
            <h2 style={{ marginTop: 18 }}>{titulo}</h2>
            {items.map((v) => (
              <div className="row" key={v.nombre}><span>{v.nombre} <span className="muted">· {v.n}</span></span><b>{eur(v.v)}</b></div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Donut({ data }) {
  const [hot, setHot] = useState(null);
  const total = data.reduce((a, [, v]) => a + v, 0);
  let acc = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 42 42" width="180">
        <circle cx="21" cy="21" r="15.9155" fill="none" style={{ stroke: "var(--soft)" }} strokeWidth="6" />
        {total > 0 && data.map(([c, v], i) => {
          const p = (v / total) * 100;
          const el = <circle key={c} cx="21" cy="21" r="15.9155" fill="none" stroke={COLORS[i % COLORS.length]}
            strokeWidth={hot === i ? 7 : 6} strokeDasharray={`${p} ${100 - p}`} strokeDashoffset={25 - acc}
            onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)} />;
          acc += p;
          return el;
        })}
        <text x="21" y="21.5" textAnchor="middle" fontSize="4.6" fontWeight="700" style={{ fill: "var(--text)" }}>{eur0(hot !== null ? data[hot][1] : total)}</text>
        <text x="21" y="26" textAnchor="middle" fontSize="2.8" style={{ fill: "var(--muted)" }}>{hot !== null ? data[hot][0] : "gasto del mes"}</text>
      </svg>
      <div className="legend">
        {data.map(([c, v], i) => (
          <div key={c} className={"row" + (hot === i ? " hot" : "")} onMouseEnter={() => setHot(i)} onMouseLeave={() => setHot(null)}>
            <span><span className="dot" style={{ background: COLORS[i % COLORS.length] }} />{c}</span><span>{eur(v)} <span className="muted">{total > 0 ? Math.round((v / total) * 100) : 0}%</span></span>
          </div>
        ))}
        {data.length === 0 && <span className="muted">Sin gastos este mes</span>}
      </div>
    </div>
  );
}

function MiniPat() {
  const [pts, setPts] = useState([]);
  useEffect(() => {
    let off = false;
    api("/patrimonio?dias=180").then((r) => { if (!off) setPts(trimPat(r.puntos || [], 180)); }).catch(() => {});
    return () => { off = true; };
  }, []);
  if (pts.length < 2) return null;
  const W = 600, H = 120;
  const v = pts.map((p) => p.total);
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
  const x = (i) => (i * W) / (pts.length - 1);
  const y = (t) => 12 + (1 - (t - lo) / sp) * (H - 28);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  return (
    <div className="minipat">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs><linearGradient id="mpg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".32" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
        <path d={area} fill="url(#mpg)" />
        <path d={line} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <span>Últimos 6 meses</span>
    </div>
  );
}

function limpia(t) {
  let x = (t.counterparty || t.description || "").trim();
  x = x.replace(/^(google|apple) pay:\s*/i, "");
  const m = x.match(/^COMPRA EN\s+(.+?)\s*,?\s*CON LA TARJETA/i);
  if (m) x = m[1];
  x = x.replace(/\s*,?\s*CON LA TARJETA.*$/i, "");
  x = x.replace(/X{4,}\d*/g, "").replace(/\b\d[\d\s]{8,}\d\b/g, "").replace(/\s{2,}/g, " ").trim();
  if (x === x.toUpperCase() && /[A-Z]{4,}/.test(x)) x = x.charAt(0) + x.slice(1).toLowerCase();
  return x || "Movimiento";
}

function Resumen({ s, txs, accounts, setView }) {
  const h = new Date().getHours();
  const inv = s.patrimonio ? Math.max(0, Math.min(100, Math.round((s.invertido / s.patrimonio) * 100))) : 0;
  const ser3 = (s.serie || []).slice(-4, -1);
  const ing3 = ser3.reduce((a, m) => a + m.ingresos, 0);
  const gas3 = ser3.reduce((a, m) => a + m.gastos, 0);
  const ahorro = ing3 - gas3;
  const actual = txs.length > 0 && txs[0].booking_date.slice(0, 7) === new Date().toISOString().slice(0, 7);
  const temprano = actual && new Date().getDate() < 15;
  const _mm = (s.month || "").split("-").map(Number);
  const _dias = _mm.length === 2 ? new Date(_mm[0], _mm[1], 0).getDate() : 30;
  const _trans = actual ? new Date().getDate() : _dias;
  const proyFin = _trans ? (s.gastos / _trans) * _dias : 0;
  const _prev = (s.serie || []).slice(-4, -1);
  const _media3 = _prev.length ? _prev.reduce((a, q) => a + q.gastos, 0) / _prev.length : 0;
  const difProy = _media3 > 0 ? Math.round(((proyFin - _media3) / _media3) * 100) : null;
  return (
    <div className="resumen-fit">
      <h1 className="title">{h < 14 ? "Buenos días" : h < 21 ? "Buenas tardes" : "Buenas noches"}, <em>Eric</em></h1>
      <p className="sub">Así van tus cuentas este mes.{actual && <Alertas api={api} />}</p>
      <div className="grid hero-row">
        <div className="card hero">
          <span className="tag">Patrimonio total</span>
          <div className="hero-num">{eur(s.patrimonio)}</div>
          <p>{eur(s.invertido)} en inversión · {accounts.length} cuentas</p>
          <div className="hero-actions">
            <button className="btn light" onClick={() => setView("cuentas")}>Ver cuentas</button>
            <button className="btn ghost" onClick={() => setView("informes")}>Ver informes</button>
          </div>
          <MiniPat />
          <Ring pct={inv} />
        </div>
        <div className="card">
          <h2>Últimos movimientos</h2>
          {txs.slice(0, 5).map((t) => (
            <div className="row" key={t.id}>
              <span>{limpia(t)}<div className="muted">{t.booking_date.slice(5)} · {t.account}</div></span>
              <b className={t.amount < 0 ? "neg" : "pos"}>{eur(t.amount)}</b>
            </div>
          ))}
          {txs.length === 0 && <span className="muted">Sin movimientos este mes</span>}
        </div>
      </div>
      <div className="grid g4">
        <Kpi icon="up" label="Ingresos" value={eur(s.ingresos)} tone="pos" sub={temprano ? "Mes en curso" : <Delta v={delta(s.ingresos, s.ingresos_prev)} />} />
        <Kpi icon="down" label="Gastos" value={eur(s.gastos)} tone="neg" sub={temprano ? "Mes en curso" : <Delta v={delta(s.gastos, s.gastos_prev)} invert />} />
        <Kpi icon="pig" label="Ahorro últimos 3 meses" value={eur(ahorro)} tone={ahorro >= 0 ? "pos" : "neg"} sub={`${ing3 ? Math.round((ahorro / ing3) * 100) : 0}% de tus ingresos`} hl />
        <Kpi icon="chart" label={actual ? "Proyección a fin de mes" : "Gasto del mes"} value={eur(actual ? proyFin : s.gastos)} tone="neg" sub={actual && difProy !== null ? `${difProy >= 0 ? "+" : ""}${difProy}% vs media de 3 meses` : `media ${eur(_trans ? s.gastos / _trans : 0)}/día`} />
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <ProximosCobros api={api} eur={eur} />
        <Objetivo api={api} eur={eur} />
      </div>
    </div>
  );
}

function Informes({ s, txs, month, setMonth, range, setRange }) {
  const ser = s.serie || [];
  const ing = ser.reduce((a, m) => a + m.ingresos, 0);
  const gas = ser.reduce((a, m) => a + m.gastos, 0);
  const nm = ser.length || 1;
  const net = ing - gas;
  const cats = Object.entries(s.por_categoria).slice(0, 8);
  return (
    <>
      <div className="head">
        <div><h1 className="title">Informes</h1><p className="sub">De dónde viene tu dinero y adónde va.</p></div>
        <div className="actions">
          <div className="range mesinf"><MesNav month={month} setMonth={setMonth} /></div>
          <div className="range">{[3, 6, 12].map((n) => <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>{n} meses</button>)}</div>
          <button className="btn dark" onClick={() => exportCsv(txs, month)}><Icon name="download" size={16} />Exportar CSV</button>
        </div>
      </div>
      <div className="grid g4">
        <Kpi icon="up" label="Ingresos" value={eur0(ing)} tone="pos" sub={`${nm} meses · ${eur0(ing / nm)}/mes`} />
        <Kpi icon="down" label="Gastos" value={eur0(gas)} tone="neg" sub={`${nm} meses · ${eur0(gas / nm)}/mes`} />
        <Kpi icon="chart" label="Beneficio neto" value={eur0(net)} tone={net >= 0 ? "pos" : "neg"} sub={`${nm} meses · ${eur0(net / nm)}/mes`} />
        <Kpi icon="pig" label="Tasa de ahorro" value={`${ing ? Math.round((net / ing) * 100) : 0}%`} sub="de tus ingresos" hl />
      </div>
      <div className="card" style={{ margin: "14px 0" }}><Patrimonio /></div>
      <div className="grid g2">
        <div className="card"><h2>Ingresos vs gastos · últimos {range} meses</h2><AreaChart serie={s.serie} /></div>
        <div className="card"><h2>Gasto por categoría · {month}</h2><Donut data={cats} /></div>
      </div>
      <Ritmo s={s} eur={eur} />
      <div className="card" style={{ margin: "14px 0" }}><h2>Desglose por categoría · {month}</h2><Desglose cats={cats} txs={txs} month={month} /></div>
      <Comparativa api={api} eur={eur} month={month} />
      <ResultadoNeto api={api} eur={eur} />
      <Extras api={api} eur={eur} />
    </>
  );
}

const ORDEN_CUENTAS = ["revolut", "openbank", "laboral"];
const rango = (name) => {
  const n = name.toLowerCase();
  const k = ORDEN_CUENTAS.findIndex((x) => n.includes(x));
  return k === -1 ? 99 : k;
};
const JSON_H = { "Content-Type": "application/json" };

function AvisoBancos() {
  const [st, setSt] = useState([]);
  const [flash, setFlash] = useState("");
  useEffect(() => {
    api("/bank/status").then(setSt).catch(() => {});
    const p = new URLSearchParams(window.location.search);
    if (p.get("conectado")) setFlash("Banco conectado y sincronizado ✔");
    if (p.get("error")) setFlash("No se pudo conectar el banco, inténtalo de nuevo");
    if (p.get("conectado") || p.get("error")) window.history.replaceState({}, "", "/");
  }, []);
  const warn = st.filter((s) => s.days_left !== null && s.days_left <= 10);
  if (!flash && warn.length === 0) return null;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      {flash && <div>{flash}</div>}
      {warn.map((s) => (
        <div key={s.bank + s.country} className="neg">
          {s.days_left < 0 ? `El permiso de ${s.bank} ha caducado` : `El permiso de ${s.bank} caduca en ${s.days_left} días`}: renuévalo en Cuentas.
        </div>
      ))}
    </div>
  );
}

function Conexiones({ reload }) {
  const [st, setSt] = useState([]);
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState("ES");
  const [banks, setBanks] = useState([]);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(() => api("/bank/status").then(setSt).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!open || country.length !== 2) return;
    api(`/bank/aspsps?country=${country}`).then((b) => { setBanks(b); setMsg(""); })
      .catch(() => { setBanks([]); setMsg("No se pudo cargar la lista de bancos"); });
  }, [open, country]);
  const connect = async (b) => {
    try {
      const r = await api("/bank/connect", { method: "POST", headers: JSON_H, body: JSON.stringify({ name: b.name, country: b.country }) });
      window.location.href = r.url;
    } catch { setMsg("No se pudo iniciar la conexión"); }
  };
  const sync = async () => {
    setMsg("Sincronizando…");
    try { const r = await api("/bank/sync", { method: "POST" }); setMsg(`Listo: ${r.nuevas} movimientos nuevos`); load(); reload(); }
    catch { setMsg("No se pudo sincronizar (espera un minuto)"); }
  };
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="head">
        <h2>Conexión bancaria</h2>
        <div className="actions">
          <button className="btn dark" onClick={sync}>Sincronizar ahora</button>
          <button className="btn dark" onClick={() => setOpen(!open)}>Conectar banco</button>
        </div>
      </div>
      {st.map((s) => (
        <div className="row" key={s.bank + s.country}>
          <span><b>{s.bank}</b> <span className="chip">{s.n} cuentas</span>
            <div className="muted">{s.last_sync ? `Última sync: ${s.last_sync.replace("T", " ")}` : "Aún sin sincronizar"}{s.last_error ? ` · ${s.last_error}` : ""}</div></span>
          <span className={s.days_left !== null && s.days_left <= 10 ? "neg" : "muted"}>
            {s.days_left === null ? "" : s.days_left < 0 ? "Permiso caducado" : `Caduca en ${s.days_left} días`}
          </span>
          <button className="btn dark" onClick={() => connect({ name: s.bank, country: s.country })}>Renovar</button>
        </div>
      ))}
      {st.length === 0 && <span className="muted">Todavía no hay bancos conectados.</span>}
      {msg && <p className="muted">{msg}</p>}
      {open && (
        <div style={{ marginTop: 12 }}>
          <div className="actions">
            <input value={country} maxLength={2} style={{ width: 60 }} onChange={(e) => setCountry(e.target.value.toUpperCase())} />
            <input type="search" placeholder="Buscar banco…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="acc-actions" style={{ marginTop: 8 }}>
            {banks.filter((b) => b.name.toLowerCase().includes(q.toLowerCase())).slice(0, 14).map((b) => (
              <button key={b.name} onClick={() => connect(b)}>{b.name}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const SUBORDEN = ["euro", "dolar", "dólar", "madrid", "caprichos"];
const sub = (n) => {
  const i = SUBORDEN.findIndex((x) => n.toLowerCase().includes(x));
  return i >= 0 ? i : 99;
};
const BANCOS = ["Revolut", "OpenBank", "Laboral Kutxa"];
const grupos = (list) => {
  const m = new Map();
  list.forEach((a) => {
    const i = ORDEN_CUENTAS.findIndex((x) => a.name.toLowerCase().includes(x));
    const b = i >= 0 ? BANCOS[i] : "Otros";
    if (!m.has(b)) m.set(b, []);
    m.get(b).push(a);
  });
  return [...m.entries()];
};

function Cuentas({ accounts, reload }) {
  const [verVacias, setVerVacias] = useState(false);
  const uploadCsv = async (id, file) => {
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    try { const r = await api(`/accounts/${id}/import-csv`, { method: "POST", body: fd }); alert(`Nuevas: ${r.nuevas} · Duplicadas: ${r.duplicadas}`); reload(); }
    catch { alert("No se pudo importar el CSV"); }
  };
  const editBalance = async (a) => {
    if (a.kind === "inversion") return;
    const v = prompt(`Nuevo saldo de ${a.name}`, String(a.balance));
    if (v === null) return;
    const n = parseFloat(v.replace(",", "."));
    if (Number.isNaN(n)) return;
    await api(`/accounts/${a.id}`, { method: "PATCH", headers: JSON_H, body: JSON.stringify({ balance: n }) });
    reload();
  };
  const colores = ["#8b7cff", "#4da3ff", "#6fe3a8", "#ffb86b", "#ff8fa8", "#c58bff"];
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const ordenadas = [...accounts].sort((a, b) =>
    (a.kind === "inversion") - (b.kind === "inversion") ||
    rango(a.name) - rango(b.name) || sub(a.name) - sub(b.name) || a.name.localeCompare(b.name));
  const visibles = ordenadas.filter((a) => verVacias || Math.abs(a.balance) > 0.005);
  const nVacias = ordenadas.length - ordenadas.filter((a) => Math.abs(a.balance) > 0.005).length;
  const grupos = new Map();
  visibles.forEach((a) => {
    const g = a.kind === "inversion" ? "Inversión" : (a.bank || "Otros");
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(a);
  });
  return (
    <div className="cuentas-fit">
      <h1 className="title">Cuentas</h1>
      <p className="sub">Saldos y orígenes de datos.</p>
      <Conexiones reload={reload} />
      <div className="cf-grid">
        <div className="card cu-lista">
          <div className="cu-cab">
            <span className="muted">Patrimonio en cuentas</span>
            <b className="cu-total">{eur(total)}</b>
          </div>
          <div className="cu-scroll">
            {[...grupos.entries()].map(([banco, items], gi) => {
              const sub_t = items.reduce((s, a) => s + a.balance, 0);
              return (
                <div key={banco} className="cu-grupo" style={{ flexGrow: items.length }}>
                  <div className="cu-gtit"><span>{banco}</span><span>{eur(sub_t)}</span></div>
                  {items.map((a) => {
                    const pct = total > 0 ? Math.max(0, (a.balance / total) * 100) : 0;
                    const col = colores[(gi + (a.kind === "inversion" ? 1 : 0)) % colores.length];
                    return (
                      <div className="cu-fila" key={a.id}>
                        <span className="cu-av" style={{ background: col }}>{a.name.trim().charAt(0).toUpperCase()}</span>
                        <div className="cu-nom">
                          <b>{a.name}</b>
                          <div className="cu-barra"><i style={{ width: Math.max(1, pct) + "%", background: col }} /></div>
                        </div>
                        {/laboral/i.test(a.name) && (
                          <label className="cu-csv">Importar CSV<input type="file" accept=".csv" hidden onChange={(e) => uploadCsv(a.id, e.target.files[0])} /></label>
                        )}
                        <span className="cu-pct">{pct.toFixed(0)}%</span>
                        <b className="cu-saldo" title={a.kind === "inversion" ? "" : "Doble clic para editar el saldo"} onDoubleClick={() => editBalance(a)}>{eur(a.balance)}</b>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {visibles.length === 0 && <span className="muted">Nada aquí todavía</span>}
            {nVacias > 0 && (
              <button className="cu-vacias" onClick={() => setVerVacias(!verVacias)}>
                {verVacias ? "Ocultar cuentas a 0 €" : `Mostrar ${nVacias} cuentas a 0 €`}
              </button>
            )}
          </div>
        </div>
        <div className="cf-right">
          <RepartoCuentas api={api} eur={eur} />
          <RendimientoIbkr api={api} eur={eur} />
        </div>
      </div>
    </div>
  );
}


const CATS_BASE = ["Ingreso","Gasto","Nómina","Transferencia","Compras","Supermercado","Restauración","Transporte","Suscripciones","Ocio","Salud","Hogar","Viajes","Educación","Comisiones","Impuestos","Trading","Familia y amigos","Efectivo","Juego","Beca"];

function Movimientos({ txs, reload }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState("real");
  const cats = [...new Set([...CATS_BASE, ...txs.map((t) => t.category)])].sort();
  const tr = (t) => t.category === "Transferencia";
  const porTipo = (t) => f === "todos" ? true : f === "real" ? !tr(t) : f === "gastos" ? t.amount < 0 && !tr(t) : f === "ingresos" ? t.amount > 0 && !tr(t) : tr(t);
  const list = txs.filter(porTipo).filter((t) => `${t.counterparty} ${t.description} ${t.account} ${t.category}`.toLowerCase().includes(q.toLowerCase()));
  const setCat = async (id, category) => {
    await api(`/transactions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category, remember: false }) });
    reload();
  };
  return (
    <>
      <div className="head">
        <div><h1 className="title">Movimientos</h1><p className="sub">Categorizados automáticamente.</p></div>
        <input type="search" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "0 0 12px", alignItems: "center" }}>
        {[["real", "Sin traspasos"], ["gastos", "Gastos"], ["ingresos", "Ingresos"], ["transf", "Traspasos"], ["todos", "Todos"]].map(([k, l]) => (
          <button key={k} className="chip" onClick={() => setF(k)} style={{ cursor: "pointer", border: "none", fontSize: ".8rem", padding: "6px 12px", background: f === k ? "var(--pill-on)" : "var(--soft)", color: f === k ? "var(--pill-on-text)" : "var(--text)" }}>{l}</button>
        ))}
        <span className="muted">{list.length} movimientos</span>
      </div>
      <div className="card scroll movs">
        <table>
          <thead><tr><th>Fecha</th><th>Concepto</th><th>Categoría</th><th style={{ textAlign: "right" }}>Importe</th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td>{t.booking_date.slice(5)}</td>
                <td>{t.counterparty || t.description}<div className="muted">{t.account}</div></td>
                <td><span className="chip">{t.category}</span></td>
                <td className={"num " + (t.amount < 0 ? "neg" : "pos")}>{eur(t.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Shell({ theme, setTheme, view, setView, month, setMonth, onLogout, children }) {
  const monthInput = (view === "informes" || view === "anual") ? null : <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />;
  if (theme === "glass") {
    return (
      <div className="shell glass">
        <aside className="side">
          <div className="brand"><span className="logo">B</span><div><b>Mi banco</b><small>Finanzas personales</small></div></div>
          <div className="sec">Principal</div>
          {NAV.map(([k, l, ic]) => <button key={k} className={"side-item" + (view === k ? " on" : "")} onClick={() => setView(k)}><Icon name={ic} />{l}</button>)}
          <div className="grow" />
          <button className={"side-item" + (view === "admin" ? " on" : "")} onClick={() => setView("admin")}><span aria-hidden="true">⚙</span>Admin</button>
          <div className="themes">{THEMES.map(([k, l]) => <button key={k} className={theme === k ? "on" : ""} onClick={() => setTheme(k)}>{l}</button>)}</div>
          <button className="side-item" onClick={onLogout}><Icon name="logout" />Salir</button>
        </aside>
        <section className="content">{monthInput && <div className="bar">{monthInput}</div>}{children}</section>
      </div>
    );
  }
  return (
    <div className="shell spectra">
      <header className="topbar">
        <div className="brand"><span className="logo">B</span><b>Mi banco</b></div>
        <nav className="pills">{NAV.map(([k, l]) => <button key={k} className={"pill" + (view === k ? " on" : "")} onClick={() => setView(k)}>{l}</button>)}</nav>
        <div className="actions">{monthInput}<button className="icon" title="Salir" onClick={onLogout}><Icon name="logout" /></button></div>
      </header>
      <aside className="rail">
        <button className="icon" title="Claro / oscuro" onClick={() => setTheme(theme === "light" ? "dark" : "light")}><Icon name={theme === "light" ? "moon" : "sun"} /></button>
        <button className="icon" title="Estilo cristal" onClick={() => setTheme("glass")}><Icon name="palette" /></button>
        <button className="icon" title="Admin" onClick={() => setView("admin")}>⚙</button>
      </aside>
      <section className="content">{children}</section>
    </div>
  );
}


const MESES_NAV = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function MesNav({ month, setMonth }) {
  const [y, m] = month.split("-").map(Number);
  const ir = (d) => { const t = new Date(y, m - 1 + d, 1); setMonth(t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0")); };
  return (
    <div className="mesnav">
      <button type="button" onClick={() => ir(-1)} aria-label="Mes anterior">‹</button>
      <span>{MESES_NAV[m - 1]} {y}</span>
      <button type="button" onClick={() => ir(1)} aria-label="Mes siguiente">›</button>
    </div>
  );
}

function Dashboard({ theme, setTheme, onLogout }) {
  const [view, setView] = useState("resumen");
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [range, setRange] = useState(6);
  const [accounts, setAccounts] = useState([]);
  const [s, setS] = useState(null);
  const [txs, setTxs] = useState([]);
  const movil = useMovil();
  const Marco = movil ? ShellMovil : Shell;

  const load = useCallback(async () => {
    try {
      const [a, sm, t] = await Promise.all([api("/accounts"), api(`/summary?month=${month}&months_n=${range}`), api(`/transactions?month=${month}`)]);
      setAccounts(a); setS(sm); setTxs(t);
    } catch (e) { if (e.status === 401) onLogout(); }
  }, [month, range, onLogout]);
  useEffect(() => { load(); }, [load]);

  const logout = async () => { try { await api("/auth/logout", { method: "POST" }); } catch { /* ya sin sesión */ } onLogout(); };
  const demo = async () => { await api("/demo", { method: "POST" }); load(); };

  return (
    <Marco theme={theme} setTheme={setTheme} view={view} setView={setView} month={month} setMonth={setMonth} onLogout={logout}>
      <AvisoBancos />
      {accounts.length === 0 && <div className="card"><p>No hay cuentas todavía.</p><button className="btn dark" onClick={demo}>Cargar datos de ejemplo</button></div>}
      {movil && (view === "resumen" || view === "movimientos") && <MesNav month={month} setMonth={setMonth} />}
      {s && view === "resumen" && (movil ? <ResumenMovil setView={setView}><Resumen s={s} txs={txs} accounts={accounts} setView={setView} /></ResumenMovil> : <RingArriba><Resumen s={s} txs={txs} accounts={accounts} setView={setView} /></RingArriba>)}
      {view === "mas" && <MasMovil setView={setView} onLogout={logout} />}
      {s && view === "informes" && <Informes s={s} txs={txs} month={month} setMonth={setMonth} range={range} setRange={setRange} />}
      {view === "admin" && <><Admin api={api} eur={eur} /><Pendientes api={api} eur={eur} /></>}
      {view === "anual" && (
        <div className="anual-page">
          <h1 className="title">Resumen <em>anual</em></h1>
          <p className="sub">Tu año de un vistazo: ingresos, gastos, ahorro y en qué se ha ido.</p>
          <Anual api={api} eur={eur} />
        </div>
      )}
      {view === "cuentas" && <Cuentas accounts={accounts} reload={load} />}
      {view === "movimientos" && <Movimientos txs={txs} reload={load} />}
    </Marco>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(null);
  const [theme, setThemeState] = useState(loadTheme);
  const setTheme = (t) => { setThemeState(t); saveTheme(t); };
  useEffect(() => { api("/auth/me").then(() => setAuthed(true)).catch(() => setAuthed(false)); }, []);
  if (authed === null) return null;
  return (
    <div className="app" data-theme={theme}>
      {authed ? <><Dashboard theme={theme} setTheme={setTheme} onLogout={() => setAuthed(false)} /><AprobarLogin /><EnrolarHuella /><Push /><Asistente /></> : <Login onOk={() => setAuthed(true)} />}
    </div>
  );
}

// MESINF
