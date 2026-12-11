import datetime
from fastapi import Body, HTTPException


SIEMPRE_SUSC = ["trading room"]


def _mas_un_mes(d):
    m = d.month % 12 + 1
    y = d.year + (d.month == 12)
    return datetime.date(y, m, min(d.day, 28))


def register(app, db):
    def q(sql, a=()):
        with db() as con:
            return con.execute(sql, a).fetchall()

    def run(sql, a=()):
        with db() as con:
            con.execute(sql, a)
            con.commit()

    run("CREATE TABLE IF NOT EXISTS presupuestos(category TEXT PRIMARY KEY, limite REAL NOT NULL)")

    @app.get("/presupuestos")
    def presupuestos_get():
        mes = datetime.date.today().strftime("%Y-%m")
        gastado = {
            r[0]: float(r[1])
            for r in q(
                "SELECT category, -SUM(amount) FROM transactions "
                "WHERE substr(booking_date,1,7)=? AND category NOT IN ('Transferencia','Nómina') "
                "GROUP BY category", (mes,))
            if r[1] is not None and r[1] > 0
        }
        limites = {r[0]: float(r[1]) for r in q("SELECT category, limite FROM presupuestos")}
        items = [{"category": c, "limite": l, "gastado": round(gastado.get(c, 0), 2)}
                 for c, l in limites.items()]
        items.sort(key=lambda x: -(x["gastado"] / x["limite"] if x["limite"] else 0))
        cats = sorted(gastado, key=lambda c: -gastado[c])
        return {"mes": mes, "items": items, "categorias": cats}

    @app.put("/presupuestos")
    def presupuestos_put(body: dict = Body(...)):
        c = str(body.get("category", "")).strip()
        try:
            l = float(body.get("limite"))
        except Exception:
            raise HTTPException(400, "límite no válido")
        if not c or l <= 0:
            raise HTTPException(400, "datos no válidos")
        run("INSERT INTO presupuestos(category, limite) VALUES(?,?) "
            "ON CONFLICT(category) DO UPDATE SET limite=excluded.limite", (c, l))
        return {"ok": True}

    @app.delete("/presupuestos/{cat}")
    def presupuestos_del(cat: str):
        run("DELETE FROM presupuestos WHERE category=?", (cat,))
        return {"ok": True}

    @app.get("/suscripciones")
    def suscripciones():
        hoy = datetime.date.today()
        desde = (hoy - datetime.timedelta(days=120)).isoformat()
        rows = q(
            "SELECT substr(booking_date,1,10), amount, "
            "COALESCE(NULLIF(counterparty,''), description) FROM transactions "
            "WHERE (category='Suscripciones' OR " + " OR ".join(
                "lower(coalesce(counterparty,'')||' '||description) LIKE '%" + x + "%'"
                for x in SIEMPRE_SUSC) + ") AND amount<0 AND booking_date>=? "
            "ORDER BY booking_date", (desde,))
        ult = {}
        for f, a, n in rows:
            k = (n or "").strip().lower()
            if k:
                ult[k] = (f, float(a), (n or "").strip())
        out, total = [], 0.0
        for f, a, n in ult.values():
            d = datetime.date.fromisoformat(f)
            prox = _mas_un_mes(d)
            if prox < hoy - datetime.timedelta(days=10):
                continue
            total += -a
            out.append({"nombre": n, "importe": round(-a, 2), "ultimo": f,
                        "proximo": prox.isoformat()})
        out.sort(key=lambda x: x["proximo"])
        return {"total_mensual": round(total, 2), "items": out}

    @app.get("/inversion/posiciones")
    def posiciones():
        rows = q("SELECT symbol, description, asset_class, currency, qty, price, value "
                 "FROM ibkr_positions ORDER BY value DESC")
        return [{"symbol": r[0], "description": r[1], "asset_class": r[2],
                 "currency": r[3], "qty": r[4], "price": r[5], "value": r[6]} for r in rows]
