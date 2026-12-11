from fastapi import Body, HTTPException, Query


def register(app, db):
    def q(sql, a=()):
        with db() as con:
            return con.execute(sql, a).fetchall()

    @app.get("/admin/rules")
    def rules():
        return [{"id": r[0], "pattern": r[1], "category": r[2]}
                for r in q("SELECT id, pattern, category FROM category_rules ORDER BY category, pattern")]

    @app.post("/admin/rules")
    def rule_add(body: dict = Body(...)):
        p = str(body.get("pattern", "")).strip().lower()
        c = str(body.get("category", "")).strip()
        if len(p) < 3 or not c:
            raise HTTPException(400, "datos no válidos")
        n = 0
        with db() as con:
            ex = con.execute("SELECT id FROM category_rules WHERE pattern=?", (p,)).fetchone()
            if ex:
                con.execute("UPDATE category_rules SET category=? WHERE id=?", (c, ex[0]))
            else:
                con.execute("INSERT INTO category_rules(pattern, category) VALUES(?,?)", (p, c))
            if body.get("aplicar"):
                n = con.execute(
                    "UPDATE transactions SET category=? WHERE lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE ?",
                    (c, "%" + p + "%")).rowcount
            con.commit()
        return {"ok": True, "aplicados": n}

    @app.delete("/admin/rules/{rid}")
    def rule_del(rid: int):
        with db() as con:
            con.execute("DELETE FROM category_rules WHERE id=?", (rid,))
            con.commit()
        return {"ok": True}

    @app.get("/admin/tx")
    def tx_search(texto: str = Query(""), limit: int = Query(40, ge=1, le=200)):
        like = "%" + texto.strip().lower() + "%"
        rows = q(
            "SELECT t.id, substr(t.booking_date,1,10), t.amount, t.category, coalesce(t.counterparty,''), "
            "substr(coalesce(t.description,''),1,90), a.name FROM transactions t JOIN accounts a ON a.id=t.account_id "
            "WHERE lower(coalesce(t.counterparty,'')||' '||coalesce(t.description,'')||' '||t.category) LIKE ? "
            "ORDER BY t.booking_date DESC, t.id DESC LIMIT ?", (like, limit))
        return [{"id": r[0], "date": r[1], "amount": r[2], "category": r[3],
                 "counterparty": r[4], "description": r[5], "account": r[6]} for r in rows]

    @app.put("/admin/tx/{tid}")
    def tx_cat(tid: int, body: dict = Body(...)):
        c = str(body.get("category", "")).strip()
        if not c:
            raise HTTPException(400, "categoría vacía")
        with db() as con:
            n = con.execute("UPDATE transactions SET category=? WHERE id=?", (c, tid)).rowcount
            con.commit()
        if not n:
            raise HTTPException(404, "no existe")
        return {"ok": True}

    @app.get("/admin/estado")
    def estado():
        ses = [{"bank": r[0], "valid_until": r[1], "last_sync": r[2], "error": r[3]}
               for r in q("SELECT bank, valid_until, last_sync, last_error FROM eb_sessions")]
        cu = [{"name": r[0], "n": r[1], "desde": r[2], "hasta": r[3]}
              for r in q("SELECT a.name, count(t.id), min(t.booking_date), max(t.booking_date) "
                         "FROM accounts a LEFT JOIN transactions t ON t.account_id=a.id GROUP BY a.id ORDER BY a.id")]
        return {"sesiones": ses, "cuentas": cu}
