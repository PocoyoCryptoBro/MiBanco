import asyncio, logging, os, threading, time
import xml.etree.ElementTree as ET
import httpx
from fastapi import APIRouter

log = logging.getLogger("ibkr")
logging.getLogger("httpx").setLevel(logging.WARNING)  # la URL lleva el token

BASE = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService"
ENV_PATH = os.getenv("IBKR_ENV_PATH", "/secrets/ibkr.env")
KIND = "inversion"
EVERY = 6 * 3600
EXT_ID = "ibkr:main"


class ctx:
    db = None


STATUS = {"ok": None, "when": None, "error": None, "total": None}
_lock = threading.Lock()
_last_manual = 0.0
router = APIRouter()


def load_cfg():
    cfg = {}
    try:
        with open(ENV_PATH, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if "=" in line and not line.startswith("#"):
                    k, v = line.split("=", 1)
                    cfg[k.strip()] = v.strip()
    except OSError:
        pass
    return cfg


def _f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def fetch(token, qid):
    with httpx.Client(timeout=30) as c:
        r = c.get(f"{BASE}/SendRequest", params={"t": token, "q": qid, "v": "3"})
        root = ET.fromstring(r.text)
        if (root.findtext("Status") or "") != "Success":
            raise RuntimeError(f"SendRequest {root.findtext('ErrorCode')}: {root.findtext('ErrorMessage')}")
        ref = root.findtext("ReferenceCode")
        for _ in range(10):
            time.sleep(6)
            r = c.get(f"{BASE}/GetStatement", params={"t": token, "q": ref, "v": "3"})
            root = ET.fromstring(r.text)
            if root.tag == "FlexStatementResponse":
                if root.findtext("ErrorCode") == "1019":
                    continue  # aún generándose
                raise RuntimeError(f"GetStatement {root.findtext('ErrorCode')}: {root.findtext('ErrorMessage')}")
            return root
    raise RuntimeError("IBKR tardó demasiado en generar el informe")


def parse(root):
    pos, total = [], 0.0
    for p in root.iter("OpenPosition"):
        if p.get("levelOfDetail") not in (None, "", "SUMMARY"):
            continue
        fx = _f(p.get("fxRateToBase")) or 1.0
        value = _f(p.get("positionValue")) * fx
        total += value
        pos.append((p.get("symbol"), p.get("description"), p.get("assetCategory") or p.get("assetClass"),
                    p.get("currency"), _f(p.get("position")), _f(p.get("markPrice")), round(value, 2)))
    cash = 0.0
    for c in root.iter("CashReportCurrency"):
        if c.get("currency") == "BASE_SUMMARY":
            cash = _f(c.get("endingCash"))
    return round(total + cash, 2), pos


def eur_rate(base):
    for url in ("https://api.frankfurter.dev/v1/latest", "https://api.frankfurter.app/latest"):
        try:
            r = httpx.get(url, params={"base": base, "symbols": "EUR"}, timeout=15)
            return float(r.json()["rates"]["EUR"])
        except Exception:
            continue
    raise RuntimeError("no pude obtener el tipo de cambio a EUR")


def save(total, pos, cur):
    with ctx.db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS ibkr_positions(symbol TEXT, description TEXT, "
                    "asset_class TEXT, currency TEXT, qty REAL, price REAL, value REAL)")
        row = con.execute("SELECT account_id FROM account_external_ids WHERE external_id=?", (EXT_ID,)).fetchone()
        if row:
            con.execute("UPDATE accounts SET balance=? WHERE id=?", (total, row["account_id"]))
        else:
            aid = con.execute("INSERT INTO accounts(name,bank,kind,currency,balance,identification_hash) "
                              "VALUES(?,?,?,?,?,NULL)", ("IBKR", "IBKR", KIND, cur, total)).lastrowid
            con.execute("INSERT INTO account_external_ids(account_id,external_id) VALUES(?,?)", (aid, EXT_ID))
        con.execute("DELETE FROM ibkr_positions")
        con.executemany("INSERT INTO ibkr_positions VALUES(?,?,?,?,?,?,?)", pos)


def sync():
    if not _lock.acquire(blocking=False):
        return
    tok = ""
    try:
        cfg = load_cfg()
        tok, qid = cfg.get("IBKR_TOKEN", ""), cfg.get("IBKR_QUERY_ID", "")
        if not tok or not qid:
            STATUS.update(ok=False, error="Falta /secrets/ibkr.env")
            return
        try:
            root = fetch(tok, qid)
            total, pos = parse(root)
            base = cfg.get("IBKR_CURRENCY", "USD").upper()
            rate = 1.0 if base == "EUR" else eur_rate(base)
            pos = [p[:6] + (round(p[6] * rate, 2),) for p in pos]
            total = round(total * rate, 2)
            save(total, pos, "EUR")
            STATUS.update(ok=True, when=time.strftime("%Y-%m-%d %H:%M:%S"), error=None,
                          total=total, base=base, rate=rate)
            log.info("IBKR sincronizado: %s posiciones, %.2f", len(pos), total)
        except Exception as e:
            msg = str(e).replace(tok, "***")[:200]
            STATUS.update(ok=False, error=msg)
            log.warning("IBKR: %s", msg)
    finally:
        _lock.release()


async def scheduler():
    await asyncio.sleep(45)
    while True:
        try:
            await asyncio.to_thread(sync)
        except Exception:
            log.exception("IBKR scheduler")
        await asyncio.sleep(EVERY)


@router.get("/bank/ibkr")
def ibkr_status():
    with ctx.db() as con:
        try:
            rows = [dict(r) for r in con.execute("SELECT * FROM ibkr_positions ORDER BY value DESC")]
        except Exception:
            rows = []
    return {**STATUS, "configurado": bool(load_cfg().get("IBKR_TOKEN")), "posiciones": rows}


@router.post("/bank/ibkr/sync")
def ibkr_sync():
    global _last_manual
    if time.time() - _last_manual < 60:
        return {"ok": False, "error": "espera un minuto"}
    _last_manual = time.time()
    threading.Thread(target=sync, daemon=True).start()
    return {"ok": True}


def register(app, db):
    ctx.db = db
    app.include_router(router)
