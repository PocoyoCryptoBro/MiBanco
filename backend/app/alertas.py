import calendar
import datetime


def register(app, db):
    @app.get("/alertas-gasto")
    def alertas_gasto():
        hoy = datetime.date.today()
        if hoy.day < 5:
            return []

        def periodo(k):
            y, m = hoy.year, hoy.month - k
            while m <= 0:
                m += 12
                y -= 1
            d = min(hoy.day, calendar.monthrange(y, m)[1])
            return datetime.date(y, m, 1).isoformat(), datetime.date(y, m, d).isoformat()

        def gastos(a, b):
            with db() as con:
                rows = con.execute(
                    "SELECT category, sum(-amount) FROM transactions "
                    "WHERE amount<0 AND category NOT IN ('Transferencia','Trading') "
                    "AND substr(booking_date,1,10) BETWEEN ? AND ? GROUP BY category", (a, b)).fetchall()
            return {c: v for c, v in rows}

        act = gastos(*periodo(0))
        prev = [gastos(*periodo(k)) for k in (1, 2, 3)]
        out = []
        for c, v in act.items():
            media = sum(p.get(c, 0) for p in prev) / 3
            extra = v - media
            if v >= 30 and extra >= 20 and v > media * 1.3:
                out.append({"categoria": c, "actual": round(v, 2), "media": round(media, 2), "extra": round(extra, 2)})
        out.sort(key=lambda x: -x["extra"])
        return out[:5]
