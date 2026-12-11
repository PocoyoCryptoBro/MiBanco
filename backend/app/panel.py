import datetime
from fastapi import Body, HTTPException, Query

JUEGO = ["electraworks", "bwin", "bet365"]
TRADING = ["apex trader", "apextrader", "myfunded", "my funded", "bulenox", "earnmax", "earn max", "ninjatrad", "ofpfunding", "ofp funding", "phidias"]
def _prev(mes):
    y, m = int(mes[:4]), int(mes[5:7]) - 1
    if m == 0:
        y, m = y - 1, 12
    return "%04d-%02d" % (y, m)


def register(app, db):
    def q(sql, a=()):
        with db() as con:
            return con.execute(sql, a).fetchall()

    with db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS objetivo(id INTEGER PRIMARY KEY CHECK(id=1), "
                    "nombre TEXT, meta REAL, fecha TEXT, base REAL)")
        con.commit()

    def gastos_mes(mes):
        rows = q("SELECT category, -SUM(amount) FROM transactions WHERE substr(booking_date,1,7)=? "
                 "AND category NOT IN ('Transferencia','Nómina') GROUP BY category", (mes,))
        return {r[0]: float(r[1]) for r in rows if r[1] is not None and r[1] > 0}

    @app.get("/comparativa")
    def comparativa(month: str = Query(...)):
        if len(month) != 7 or month[4] != "-":
            raise HTTPException(400, "mes no válido")
        a, b = gastos_mes(month), gastos_mes(_prev(month))
        cats = sorted(set(a) | set(b), key=lambda c: -a.get(c, 0))
        return {"mes": month, "prev": _prev(month),
                "items": [{"category": c, "actual": round(a.get(c, 0), 2),
                           "anterior": round(b.get(c, 0), 2)} for c in cats]}

    def patrimonio():
        r = q("SELECT usd FROM fx ORDER BY day DESC LIMIT 1")
        t = float(r[0][0]) if r and r[0][0] else 1.0
        return float(q("SELECT coalesce(sum(CASE WHEN kind='inversion' THEN balance/%r ELSE balance END),0) FROM accounts" % t)[0][0] or 0)

    @app.get("/objetivo")
    def objetivo_get():
        r = q("SELECT nombre, meta, fecha, base FROM objetivo WHERE id=1")
        if not r:
            return {"objetivo": None, "patrimonio": patrimonio()}
        n, m, f, b = r[0]
        return {"objetivo": {"nombre": n, "meta": m, "fecha": f, "base": b}, "patrimonio": patrimonio()}

    @app.put("/objetivo")
    def objetivo_put(body: dict = Body(...)):
        nombre = (str(body.get("nombre", "")).strip()[:60]) or "Objetivo"
        try:
            meta = float(body.get("meta"))
            datetime.date.fromisoformat(str(body.get("fecha")))
        except Exception:
            raise HTTPException(400, "datos no válidos")
        if meta <= 0:
            raise HTTPException(400, "meta no válida")
        with db() as con:
            con.execute("INSERT INTO objetivo(id,nombre,meta,fecha,base) VALUES(1,?,?,?,?) "
                        "ON CONFLICT(id) DO UPDATE SET nombre=excluded.nombre, meta=excluded.meta, "
                        "fecha=excluded.fecha, base=excluded.base",
                        (nombre, meta, str(body.get("fecha")), patrimonio()))
            con.commit()
        return {"ok": True}

    @app.delete("/objetivo")
    def objetivo_del():
        with db() as con:
            con.execute("DELETE FROM objetivo WHERE id=1")
            con.commit()
        return {"ok": True}

    def _tasas(desde):
        import json, urllib.request
        def bajar(con, a, b):
            try:
                url = "https://api.frankfurter.dev/v1/%s..%s?base=EUR&symbols=USD" % (a, b)
                with urllib.request.urlopen(url, timeout=10) as r:
                    data = json.loads(r.read())
                for d, v in data.get("rates", {}).items():
                    con.execute("INSERT OR REPLACE INTO fx VALUES(?,?)", (d, v["USD"]))
                con.commit()
            except Exception:
                pass
        with db() as con:
            con.execute("CREATE TABLE IF NOT EXISTS fx(day TEXT PRIMARY KEY, usd REAL)")
            hoy = datetime.date.today()
            mn, mx = con.execute("SELECT min(day), max(day) FROM fx").fetchone()
            if mx is None:
                bajar(con, desde, hoy.isoformat())
            else:
                if (hoy - datetime.date.fromisoformat(mx)).days > 3:
                    bajar(con, mx, hoy.isoformat())
                if (datetime.date.fromisoformat(mn) - datetime.date.fromisoformat(desde)).days > 7:
                    bajar(con, desde, mn)
            return dict(con.execute("SELECT day, usd FROM fx ORDER BY day").fetchall())

    def _a_eur(a, cur, day, tasas):
        if cur != "USD" or not tasas:
            return a
        ds = [d for d in tasas if d <= day]
        rate = tasas[max(ds)] if ds else tasas[min(tasas)]
        return a / rate

    def neto(pats, desde=None):
        cond = " OR ".join("lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE ?" for _ in pats)
        args = ["%" + p + "%" for p in pats]
        sql = "SELECT amount, currency, booking_date FROM transactions WHERE (" + cond + ")"
        if desde:
            sql += " AND booking_date>=?"
            args.append(desde)
        rows = q(sql, tuple(args))
        usd = [r[2][:10] for r in rows if r[1] == "USD"]
        tasas = _tasas(min(usd)) if usd else {}
        puesto = cobrado = 0.0
        for a, c, d in rows:
            v = _a_eur(a, c, d[:10], tasas)
            if v < 0:
                puesto -= v
            else:
                cobrado += v
        return {"puesto": round(puesto, 2), "cobrado": round(cobrado, 2),
                "neto": round(cobrado - puesto, 2), "movs": len(rows)}

    @app.get("/resultado-neto")
    def resultado_neto():
        d = (datetime.date.today() - datetime.timedelta(days=365)).isoformat()
        return {"juego": {"anual": neto(JUEGO, d), "total": neto(JUEGO)},
                "trading": {"anual": neto(TRADING, d), "total": neto(TRADING)}}
