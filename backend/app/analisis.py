import datetime


def register(app, db):
    @app.get("/buscar")
    def buscar(texto: str, meses: int = 24):
        t = texto.strip().lower()
        meses = max(1, min(meses, 60))
        if len(t) < 2:
            return {"n": 0, "neto": 0, "meses": [], "ultimos": []}
        hoy = datetime.date.today()
        y, m = hoy.year, hoy.month - (meses - 1)
        while m <= 0:
            m += 12
            y -= 1
        desde = datetime.date(y, m, 1).isoformat()
        cond = "booking_date>=? AND instr(lower(coalesce(counterparty,'')||' '||coalesce(description,'')), ?)>0"
        with db() as con:
            por_mes = con.execute(
                "SELECT substr(booking_date,1,7), round(sum(amount),2), count(*) FROM transactions WHERE " + cond +
                " GROUP BY 1 ORDER BY 1", (desde, t)).fetchall()
            ult = con.execute(
                "SELECT substr(booking_date,1,10), amount, coalesce(nullif(counterparty,''), substr(description,1,40)) "
                "FROM transactions WHERE " + cond + " ORDER BY booking_date DESC, id DESC LIMIT 8", (desde, t)).fetchall()
        return {"n": sum(r[2] for r in por_mes), "neto": round(sum(r[1] for r in por_mes), 2),
                "meses": [{"mes": r[0], "total": r[1], "n": r[2]} for r in por_mes],
                "ultimos": [{"fecha": r[0], "importe": r[1], "nombre": r[2]} for r in ult]}

    @app.get("/anual")
    def anual(year: int = 0):
        y = str(year or datetime.date.today().year)
        with db() as con:
            ser = con.execute(
                "SELECT substr(booking_date,1,7),"
                " SUM(CASE WHEN amount>0 AND category!='Familia y amigos' THEN amount ELSE 0 END),"
                " SUM(CASE WHEN amount<0 THEN -amount WHEN category='Familia y amigos' THEN -amount ELSE 0 END)"
                " FROM transactions WHERE category!='Transferencia' AND substr(booking_date,1,4)=?"
                " GROUP BY 1 ORDER BY 1", (y,)).fetchall()
            cats = con.execute(
                "SELECT category, -SUM(amount) FROM transactions WHERE amount<0 AND category!='Transferencia'"
                " AND substr(booking_date,1,4)=? GROUP BY 1 ORDER BY 2 DESC LIMIT 6", (y,)).fetchall()
        meses = [{"mes": r[0], "ingresos": round(r[1], 2), "gastos": round(r[2], 2)} for r in ser]
        ing = round(sum(m["ingresos"] for m in meses), 2)
        gas = round(sum(m["gastos"] for m in meses), 2)
        netos = [(m["mes"], round(m["ingresos"] - m["gastos"], 2)) for m in meses]
        return {"year": int(y), "meses": meses, "ingresos": ing, "gastos": gas, "ahorro": round(ing - gas, 2),
                "tasa": round((ing - gas) / ing * 100) if ing else 0,
                "mejor": max(netos, key=lambda x: x[1]) if netos else None,
                "peor": min(netos, key=lambda x: x[1]) if netos else None,
                "categorias": [{"categoria": c[0], "total": round(c[1], 2)} for c in cats]}
