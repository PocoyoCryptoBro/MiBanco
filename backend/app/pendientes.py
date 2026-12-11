from fastapi import Body


def register(app, db):
    def _init(con):
        con.execute("CREATE TABLE IF NOT EXISTS revisado(clave TEXT PRIMARY KEY)")

    @app.get("/admin/pendientes")
    def pendientes():
        with db() as con:
            _init(con)
            rows = con.execute("""
                SELECT lower(trim(coalesce(nullif(t.counterparty,''), substr(t.description,1,40)))) AS k,
                       count(*) AS n, round(sum(t.amount),2) AS s,
                       min(t.booking_date), max(t.booking_date),
                       max(coalesce(nullif(t.counterparty,''), substr(t.description,1,40)))
                FROM transactions t
                WHERE t.category IN ('Otros','Gasto','Ingreso') AND t.amount != 0
                  AND NOT EXISTS (SELECT 1 FROM revisado v
                        WHERE lower(trim(coalesce(nullif(t.counterparty,''), substr(t.description,1,40)))) = v.clave
                           OR (length(v.clave) >= 3
                               AND lower(coalesce(t.counterparty,'')||' '||coalesce(t.description,'')) LIKE '%'||v.clave||'%'))
                  AND NOT EXISTS (SELECT 1 FROM category_rules r
                        WHERE lower(coalesce(t.counterparty,'')||' '||coalesce(t.description,'')) LIKE '%'||lower(r.pattern)||'%')
                GROUP BY k ORDER BY n DESC, abs(s) DESC LIMIT 60""").fetchall()
        return [{"clave": r[0], "n": r[1], "total": r[2], "desde": r[3][:10], "hasta": r[4][:10], "nombre": r[5]} for r in rows]

    @app.post("/admin/pendientes/ignorar")
    def ignorar(clave: str = Body(..., embed=True)):
        c = clave.strip().lower()
        if len(c) < 1:
            return {"ok": False}
        with db() as con:
            _init(con)
            con.execute("INSERT OR IGNORE INTO revisado(clave) VALUES(?)", (c,))
            con.commit()
        return {"ok": True}
