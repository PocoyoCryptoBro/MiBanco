def register(app, db):
    @app.get("/inversion/rendimiento")
    def rendimiento():
        with db() as con:
            ap = con.execute(
                "SELECT COALESCE(-SUM(amount),0) FROM transactions "
                "WHERE lower(description) LIKE '%ibkr%' "
                "OR lower(description) LIKE '%interactive brokers%' "
                "OR lower(coalesce(counterparty,'')) LIKE '%ibkr%'"
            ).fetchone()[0] or 0
            usd = con.execute(
                "SELECT COALESCE(SUM(balance),0) FROM accounts WHERE kind='inversion'"
            ).fetchone()[0] or 0
            f = con.execute("SELECT usd FROM fx ORDER BY day DESC LIMIT 1").fetchone()
            tasa = f[0] if f else 1.0
        valor = usd / tasa
        gan = valor - ap
        return {
            "aportado": round(ap, 2),
            "valor": round(valor, 2),
            "valor_usd": round(usd, 2),
            "ganancia": round(gan, 2),
            "pct": round(gan / ap * 100, 2) if ap else 0,
            "tasa": tasa,
        }
