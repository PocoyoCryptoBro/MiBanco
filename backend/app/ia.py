import json
import os
import urllib.request
from datetime import date

from fastapi import Body, HTTPException

try:
    from .categorize import OLLAMA_URL, OLLAMA_MODEL
except ImportError:
    from categorize import OLLAMA_URL, OLLAMA_MODEL

URL = OLLAMA_URL or "http://ollama:11434"
MODELO = os.environ.get("IA_MODEL") or "gemma3:4b"

SISTEMA = (
    "Eres el asistente financiero de Eric. Responde en español con UNA sola frase corta que "
    "contenga solo lo que se pregunta (por ejemplo: 'Este mes has gastado 151,74 EUR.'). "
    "No des desglose, ni listas, ni consejos, salvo que lo pidan expresamente. "
    "Usa SOLO los datos dados; si algo no esta, dilo en una frase. "
    "Cuando exista una cifra ya calculada en los datos, copiala tal cual, no hagas sumas."
)


def _e(x):
    return "{:,.2f}".format(x).replace(",", "X").replace(".", ",").replace("X", ".")


def _contexto(con):
    hoy = date.today()
    fx = con.execute("SELECT usd FROM fx ORDER BY day DESC LIMIT 1").fetchone()
    t = fx[0] if fx and fx[0] else 1.0
    L = ["Fecha de hoy: %s" % hoy.isoformat(), "Cuentas:"]
    total = 0.0
    for n, b, k, bal in con.execute("SELECT name, bank, kind, balance FROM accounts").fetchall():
        v = bal / t if k == "inversion" else bal
        total += v
        L.append("- %s (%s): %.2f EUR" % (n, b, v))
    L.append("Patrimonio total: %.2f EUR" % total)
    y, m = hoy.year, hoy.month - 11
    while m < 1:
        m += 12
        y -= 1
    desde = "%04d-%02d-01" % (y, m)
    ING = "CASE WHEN amount>0 AND category!='Familia y amigos' THEN amount ELSE 0 END"
    GAS = "CASE WHEN amount<0 THEN -amount WHEN category='Familia y amigos' THEN -amount ELSE 0 END"
    actual = hoy.strftime("%Y-%m")
    L.append("CIFRAS YA CALCULADAS por mes (copialas tal cual, no hagas sumas):")
    for mes, ing, gas in con.execute(
        "SELECT substr(booking_date,1,7), SUM(%s), SUM(%s) FROM transactions "
        "WHERE category!='Transferencia' AND booking_date>=? GROUP BY 1 ORDER BY 1" % (ING, GAS), (desde,)).fetchall():
        ing, gas = ing or 0, gas or 0
        L.append("%s%s: ingresos %s EUR, gastos %s EUR, balance del mes (ingresos menos gastos, NO son los ahorros totales) %s EUR" % (
            mes, " (MES ACTUAL)" if mes == actual else "", _e(ing), _e(gas), _e(ing - gas)))
    _fil = con.execute(
        "SELECT substr(booking_date,1,7), SUM(%s), SUM(%s) FROM transactions "
        "WHERE category!='Transferencia' AND booking_date>=? GROUP BY 1 ORDER BY 1" % (ING, GAS), (desde,)).fetchall()
    L.append("ACUMULADOS YA CALCULADOS (copialos tal cual):")
    for n in (3, 6, 12):
        _u = _fil[-n-1:-1]
        _i = sum((a or 0) for _, a, _g in _u)
        _g = sum((g or 0) for _, _a, g in _u)
        L.append("Ultimos %d meses completos (sin contar el mes actual, igual que el panel): ingresos %s EUR, gastos %s EUR, balance (ingresos menos gastos) %s EUR" % (
            n, _e(_i), _e(_g), _e(_i - _g)))
    L.append("Gastos por categoria y mes:")
    por = {}
    for mes, cat, g in con.execute(
        "SELECT substr(booking_date,1,7), category, SUM(%s) FROM transactions "
        "WHERE category!='Transferencia' AND booking_date>=? "
        "GROUP BY 1, 2 HAVING SUM(%s) > 0 ORDER BY 1, 3 DESC" % (GAS, GAS), (desde,)).fetchall():
        por.setdefault(mes, []).append("%s %s" % (cat, _e(g)))
    for mes in sorted(por):
        L.append("%s: %s" % (mes, "; ".join(por[mes])))
    L.append("Ultimos movimientos (fecha, concepto, importe, categoria):")
    for f, cp, d, a, c in con.execute(
        "SELECT booking_date, counterparty, description, amount, category FROM transactions "
        "ORDER BY booking_date DESC, id DESC LIMIT 60").fetchall():
        L.append("%s | %s | %.2f | %s" % (f, (cp or d or "")[:40], a, c))
    return "\n".join(L)


def register(app, db):
    @app.post("/ia/preguntar")
    def ia_preguntar(body: dict = Body(...)):
        q = str((body or {}).get("pregunta", "")).strip()[:500]
        if not q:
            raise HTTPException(400, "Escribe una pregunta")
        with db() as con:
            _r = _rapida(q, con)
            if _r:
                return {"respuesta": _r}
            ctx = _contexto(con)
        data = json.dumps({
            "model": MODELO, "stream": False,
            "messages": [
                {"role": "system", "content": SISTEMA},
                {"role": "user", "content": "DATOS:\n" + ctx + "\n\nPREGUNTA: " + q},
            ],
            "keep_alive": "24h",
            "options": {"temperature": 0.2, "num_ctx": 8192},
        }).encode()
        req = urllib.request.Request(URL + "/api/chat", data=data, headers={"Content-Type": "application/json"})
        out = None
        for _intento in range(2):
            try:
                with urllib.request.urlopen(req, timeout=240) as r:
                    out = json.loads(r.read())["message"]["content"].strip()
                break
            except Exception as e:
                print("ia: error", e, flush=True)
        if out is None:
            raise HTTPException(502, "El modelo no responde ahora mismo")
        return {"respuesta": out}


# --- precarga del modelo ---
import threading as _th, time as _tm, json as _js, os as _os, urllib.request as _ur


def _mantener():
    url = _os.environ.get("OLLAMA_URL", "http://ollama:11434").rstrip("/")
    modelo = _os.environ.get("IA_MODEL") or "gemma3:4b"
    _tm.sleep(15)
    while True:
        try:
            req = _ur.Request(url + "/api/generate",
                              data=_js.dumps({"model": modelo, "prompt": "", "keep_alive": "24h", "options": {"num_ctx": 8192}}).encode(),
                              headers={"Content-Type": "application/json"})
            _ur.urlopen(req, timeout=300).read()
        except Exception:
            pass
        _tm.sleep(600)


_th.Thread(target=_mantener, daemon=True).start()


SISTEMA = SISTEMA + (
    "\nREGLA PERIODO: si la pregunta menciona un periodo (este mes, ultimos 3 meses, un mes concreto, este ano), "
    "usa SIEMPRE las cifras de ese periodo: 'ahorrado' en ese periodo = balance (ingresos menos gastos) de las lineas "
    "'Ultimos N meses' o del mes pedido. Nunca respondas con el patrimonio total en ese caso. "
    "Solo si preguntan por lo que tienen ahorrado o cuanto dinero tienen, SIN periodo, responde con el PATRIMONIO TOTAL."
)


# --- respuestas calculadas por codigo (misma logica que el panel) ---
import datetime as _dt, re as _re, unicodedata as _ud

_ING = "CASE WHEN amount>0 AND category!='Familia y amigos' THEN amount ELSE 0 END"
_GAS = "CASE WHEN amount<0 THEN -amount WHEN category='Familia y amigos' THEN -amount ELSE 0 END"
_MESN = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
_NUMP = {"un": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "doce": 12}
_STOP = set("cuanto cuantos he has hemos tengo tuve en los las el la mes meses ultimos ultimo este ano pasado actual de del que y me mi total dinero ahorrado gastado ingresado ingresos gastos ahorro gane ganado cobrado gano llevo llevamos he he en un una lo va".split()) | set(_MESN) | set(_NUMP)


def _ym(y, m):
    y += (m - 1) // 12
    m = (m - 1) % 12 + 1
    return "%04d-%02d" % (y, m)


def _rapida(q, con):
    t = _ud.normalize("NFD", q.lower())
    t = "".join(c for c in t if _ud.category(c) != "Mn")
    t = _re.sub(r"[^a-z0-9 ]", " ", t)
    _extra = set("cuesta cuestan cobran cobra pago pague pagado paga cuantas veces gastado gasto gastos cargo cargos precio vale".split())
    toks = [w for w in t.split() if w not in _STOP and w not in _extra and not w.isdigit() and len(w) > 1]
    if toks and not _re.search(r"ultim[oa]|proyec|invert|patrimonio|categoria", t):
        cond = " AND ".join(["lower(COALESCE(counterparty,'')||' '||description) LIKE ?"] * len(toks))
        filas = con.execute(
            "SELECT booking_date, amount, COALESCE(NULLIF(counterparty,''), description) FROM transactions "
            "WHERE category!='Transferencia' AND " + cond + " ORDER BY booking_date DESC, id DESC",
            ["%" + w + "%" for w in toks]).fetchall()
        if filas:
            tot = sum(f[1] for f in filas)
            return "%s: ultimo movimiento %s EUR (%s); %d movimientos, total %s EUR." % (
                str(filas[0][2])[:40], _e(filas[0][1]), filas[0][0], len(filas), _e(tot))
    mu = _re.search(r"ultim[oa] (gasto|pago|compra|ingreso|movimiento)", t)
    if mu:
        k = mu.group(1)
        cond = "amount>0" if k == "ingreso" else ("1=1" if k == "movimiento" else "amount<0")
        fila = con.execute(
            "SELECT booking_date, amount, COALESCE(NULLIF(counterparty,''), description) FROM transactions "
            "WHERE category!='Transferencia' AND " + cond + " ORDER BY booking_date DESC, id DESC LIMIT 1").fetchone()
        if fila:
            d = str(fila[2] or "").strip()[:60]
            return "Tu ultimo %s: %s, %s EUR (%s)." % (k, d, _e(abs(fila[1])), fila[0])
    if _re.search(r"invert|ibkr|patrimonio|cuanto (dinero )?tengo\b|dinero total", t):
        fx = con.execute("SELECT usd FROM fx ORDER BY day DESC LIMIT 1").fetchone()
        tc = fx[0] if fx and fx[0] else 1
        cuentas = con.execute("SELECT kind, balance FROM accounts").fetchall()
        inv = sum((b or 0) / tc for k_, b in cuentas if k_ == "inversion")
        tot = sum(((b or 0) / tc if k_ == "inversion" else (b or 0)) for k_, b in cuentas)
        if _re.search(r"invert|ibkr", t):
            return "Tienes invertido %s EUR." % _e(inv)
        return "Tu patrimonio total es %s EUR." % _e(tot)
    if _re.search(r"proyec|previs", t):
        import calendar as _cal
        hoy = _dt.date.today()
        gas = con.execute(
            "SELECT COALESCE(SUM(%s),0) FROM transactions WHERE category!='Transferencia' "
            "AND substr(booking_date,1,7)=?" % _GAS, (_ym(hoy.year, hoy.month),)).fetchone()[0]
        dias = _cal.monthrange(hoy.year, hoy.month)[1]
        return "Proyeccion de gasto a fin de mes: %s EUR." % _e(gas / hoy.day * dias)
    if _re.search(r"ahorr", t):
        met = "ahorro"
    elif _re.search(r"gast", t):
        met = "gastos"
    elif _re.search(r"ingres|cobr|\bgan[eo]\b|\bgano\b", t):
        met = "ingresos"
    else:
        return None
    hoy = _dt.date.today()
    y, m = hoy.year, hoy.month
    frase = None
    quitar = None
    mm = _re.search(r"ultimos? (\d+|" + "|".join(_NUMP) + r") mes(?:es)?", t)
    if mm:
        n = int(mm.group(1)) if mm.group(1).isdigit() else _NUMP[mm.group(1)]
        if not 1 <= n <= 24:
            return None
        ini, fin = _ym(y, m - n), _ym(y, m - 1)
        frase = "en los ultimos %d meses completos (sin contar el mes actual)" % n
        quitar = mm.group(0)
    elif "este mes" in t or "mes actual" in t:
        ini = fin = _ym(y, m)
        frase = "este mes"
        quitar = "este mes" if "este mes" in t else "mes actual"
    elif "mes pasado" in t:
        ini = fin = _ym(y, m - 1)
        frase = "el mes pasado"
        quitar = "mes pasado"
    elif _re.search(r"este ano|ano actual|lo que va de ano", t):
        ini, fin = "%04d-01" % y, _ym(y, m)
        frase = "en lo que va de ano"
        quitar = _re.search(r"este ano|ano actual|lo que va de ano", t).group(0)
    else:
        for i, nm in enumerate(_MESN):
            if _re.search(r"\b" + nm + r"\b", t):
                yy = y if i + 1 <= m else y - 1
                ini = fin = _ym(yy, i + 1)
                frase = "en " + nm
                quitar = nm
                break
    if not frase:
        return None
    resto = t.replace(quitar, " ")
    for tok in resto.split():
        if tok not in _STOP and not tok.isdigit():
            return None
    ing, gas = con.execute(
        "SELECT COALESCE(SUM(%s),0), COALESCE(SUM(%s),0) FROM transactions "
        "WHERE category!='Transferencia' AND substr(booking_date,1,7) BETWEEN ? AND ?" % (_ING, _GAS),
        (ini, fin)).fetchone()
    if met == "ahorro":
        return "Has ahorrado %s EUR %s." % (_e(ing - gas), frase)
    if met == "gastos":
        return "Has gastado %s EUR %s." % (_e(gas), frase)
    return "Has ingresado %s EUR %s." % (_e(ing), frase)
