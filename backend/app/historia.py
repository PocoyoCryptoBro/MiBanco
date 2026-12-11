import asyncio, logging
from datetime import date, timedelta
from fastapi import APIRouter, Query

log = logging.getLogger("historia")
router = APIRouter()


class ctx:
    db = None


def _init(con):
    con.execute("CREATE TABLE IF NOT EXISTS saldo_hist(day TEXT NOT NULL, account_id INTEGER NOT NULL, "
                "balance REAL NOT NULL, PRIMARY KEY(day, account_id))")


def snapshot():
    with ctx.db() as con:
        _init(con)
        con.execute("INSERT OR REPLACE INTO saldo_hist(day,account_id,balance) "
                    "SELECT ?, id, balance FROM accounts", (date.today().isoformat(),))
        try:
            try:
                from . import categorize
            except ImportError:
                import categorize
            categorize.mark_subscriptions(con)
        except Exception:
            log.exception("suscripciones")


async def scheduler():
    await asyncio.sleep(60)
    while True:
        try:
            await asyncio.to_thread(snapshot)
        except Exception:
            log.exception("snapshot")
        await asyncio.sleep(3600)


def serie(dias):
    hoy = date.today()
    with ctx.db() as con:
        _init(con)
        accs = [dict(r) for r in con.execute("SELECT id, balance, currency FROM accounts")]
        ibkr = {r["account_id"] for r in con.execute(
            "SELECT account_id FROM account_external_ids WHERE external_id LIKE 'ibkr:%'")}
        txs = [dict(r) for r in con.execute(
            "SELECT account_id, substr(booking_date,1,10) AS d, amount FROM transactions")]
        snaps = [dict(r) for r in con.execute("SELECT day, account_id, balance FROM saldo_hist ORDER BY day")]

    delta = {}
    for t in txs:
        dl = delta.setdefault(t["account_id"], {})
        dl[t["d"]] = dl.get(t["d"], 0.0) + t["amount"]

    fechas = [t["d"] for t in txs if t["account_id"] not in ibkr] + [s["day"] for s in snaps]
    inicio = hoy - timedelta(days=dias)
    try:
        if fechas:
            inicio = max(inicio, date.fromisoformat(min(fechas)))
    except ValueError:
        pass
    lista = [inicio + timedelta(days=i) for i in range((hoy - inicio).days + 1)]
    total = {d.isoformat(): 0.0 for d in lista}

    with ctx.db() as _con:
        _r = _con.execute("SELECT usd FROM fx ORDER BY day DESC LIMIT 1").fetchone()
    _t = float(_r[0]) if _r and _r[0] else 1.0
    for a in accs:
        if (a["currency"] or "EUR") != "EUR":
            continue
        if a["id"] in ibkr:
            mine = {s["day"]: s["balance"] for s in snaps if s["account_id"] == a["id"]}
            if not mine:
                mine = {hoy.isoformat(): a["balance"]}
            last = mine[sorted(mine)[0]]
            for d in lista:
                k = d.isoformat()
                last = mine.get(k, last)
                total[k] += last / _t
        else:
            bal, dl = a["balance"], delta.get(a["id"], {})
            for d in reversed(lista):
                k = d.isoformat()
                total[k] += bal
                bal -= dl.get(k, 0.0)
    return [{"date": k, "total": round(v, 2)} for k, v in total.items()]


@router.get("/patrimonio")
def patrimonio(dias: int = Query(90, ge=7, le=4000)):
    return {"puntos": serie(dias)}


def register(app, db):
    ctx.db = db
    app.include_router(router)
