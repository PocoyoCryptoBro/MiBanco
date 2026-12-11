import asyncio, logging, os, threading, time, uuid
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Optional

import httpx
import jwt
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

log = logging.getLogger("eb")
API = "https://api.enablebanking.com"
APP_ID = os.environ.get("EB_APP_ID", "")
KEY_PATH = os.environ.get("EB_KEY_PATH", "/secrets/enablebanking.pem")
REDIRECT_URL = os.environ.get("EB_REDIRECT_URL", "")
SYNC_EVERY = 8 * 3600
PREF = ["ITBD", "CLBD", "ITAV", "CLAV", "XPCD", "OPBD"]
ctx = SimpleNamespace(db=None, insert=None, TxIn=None, ready=False)
_token = {"v": None, "exp": 0}
_last_manual = {"t": 0.0}

SCHEMA = """
CREATE TABLE IF NOT EXISTS eb_states (state TEXT PRIMARY KEY, bank TEXT NOT NULL, country TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS eb_sessions (session_id TEXT PRIMARY KEY, bank TEXT NOT NULL, country TEXT NOT NULL,
  valid_until TEXT NOT NULL, last_sync TEXT, last_error TEXT);
CREATE TABLE IF NOT EXISTS eb_accounts (uid TEXT PRIMARY KEY, session_id TEXT NOT NULL, account_id INTEGER NOT NULL);
"""


def _ensure():
    if not ctx.ready:
        with ctx.db() as con:
            con.executescript(SCHEMA)
        ctx.ready = True


def _need_config():
    if not APP_ID or not REDIRECT_URL or not os.path.exists(KEY_PATH):
        raise HTTPException(503, "Enable Banking no está configurado")


def _jwt():
    now = int(time.time())
    if _token["v"] and _token["exp"] - 60 > now:
        return _token["v"]
    with open(KEY_PATH, "rb") as f:
        key = f.read()
    exp = now + 3600
    tok = jwt.encode({"iss": "enablebanking.com", "aud": "api.enablebanking.com", "iat": now, "exp": exp},
                     key, algorithm="RS256", headers={"kid": APP_ID, "typ": "JWT"})
    _token["v"], _token["exp"] = tok, exp
    return tok


def _req(method, path, **kw):
    r = httpx.request(method, API + path, headers={"Authorization": "Bearer " + _jwt()}, timeout=40, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"Enable Banking {r.status_code}: {r.text[:200]}")
    return r.json()


def list_aspsps(country):
    return _req("GET", "/aspsps", params={"country": country, "psu_type": "personal"}).get("aspsps", [])


def start_auth(name, country):
    asp = next((a for a in list_aspsps(country) if a["name"] == name), None)
    if not asp:
        raise HTTPException(404, "Banco no encontrado")
    secs = min(asp.get("maximum_consent_validity") or 90 * 86400, 180 * 86400) - 3600
    valid_until = (datetime.now(timezone.utc) + timedelta(seconds=secs)).replace(microsecond=0).isoformat()
    state = uuid.uuid4().hex
    with ctx.db() as con:
        con.execute("DELETE FROM eb_states WHERE created < ?", (time.time() - 900,))
        con.execute("INSERT INTO eb_states(state,bank,country,created) VALUES(?,?,?,?)",
                    (state, name, country, time.time()))
    data = _req("POST", "/auth", json={"access": {"valid_until": valid_until},
                                       "aspsp": {"name": name, "country": country}, "state": state,
                                       "redirect_url": REDIRECT_URL, "psu_type": "personal"})
    return data["url"]


def _resolve(con, bank, a, total):
    uid = a["uid"]
    ih = a.get("identification_hash") or ""
    cur = a.get("currency") or "EUR"
    label = a.get("name") or a.get("product") or cur
    name = bank if total == 1 else f"{bank} · {label}"
    row = con.execute("SELECT account_id FROM account_external_ids WHERE external_id=?", (uid,)).fetchone()
    if row:
        return row["account_id"]
    acc = con.execute("SELECT id FROM accounts WHERE identification_hash=?", (ih,)).fetchone() if ih else None
    if acc:
        aid = acc["id"]
    else:
        aid = con.execute("INSERT INTO accounts(name,bank,kind,currency,balance,identification_hash) VALUES(?,?,?,?,0,?)",
                          (name, bank, "cuenta", cur, ih or None)).lastrowid
    con.execute("INSERT INTO account_external_ids(account_id,external_id) VALUES(?,?)", (aid, uid))
    return aid


def finish_auth(code, state):
    with ctx.db() as con:
        row = con.execute("SELECT bank,country,created FROM eb_states WHERE state=?", (state,)).fetchone()
        if row:
            con.execute("DELETE FROM eb_states WHERE state=?", (state,))
    if not row or time.time() - row["created"] > 900:
        raise ValueError("estado inválido o caducado")
    bank, country = row["bank"], row["country"]
    sess = _req("POST", "/sessions", json={"code": code})
    sid = sess["session_id"]
    accs = sess.get("accounts", [])
    valid_until = (sess.get("access") or {}).get("valid_until") or ""
    with ctx.db() as con:
        con.execute("DELETE FROM eb_sessions WHERE bank=? AND country=?", (bank, country))
        con.execute("INSERT INTO eb_sessions(session_id,bank,country,valid_until) VALUES(?,?,?,?)",
                    (sid, bank, country, valid_until))
        con.execute("DELETE FROM eb_accounts WHERE session_id NOT IN (SELECT session_id FROM eb_sessions)")
        for a in accs:
            aid = _resolve(con, bank, a, len(accs))
            con.execute("INSERT OR REPLACE INTO eb_accounts(uid,session_id,account_id) VALUES(?,?,?)",
                        (a["uid"], sid, aid))
    threading.Thread(target=sync_session, args=(sid,), daemon=True).start()


def _pick_balance(bals):
    by = {b.get("balance_type"): b for b in bals}
    for k in PREF:
        if k in by:
            return float(by[k]["balance_amount"]["amount"])
    return float(bals[0]["balance_amount"]["amount"]) if bals else None


def _norm(t):
    d = t.get("booking_date") or t.get("value_date") or t.get("transaction_date")
    if not d:
        return None
    debit = t.get("credit_debit_indicator") == "DBIT"
    v = abs(float(t["transaction_amount"]["amount"]))
    party = (t.get("creditor") if debit else t.get("debtor")) or {}
    desc = " ".join(t.get("remittance_information") or [])
    return ctx.TxIn(booking_date=d[:10], amount=-v if debit else v, description=desc[:300],
                    counterparty=(party.get("name") or "")[:200],
                    currency=(t["transaction_amount"].get("currency") or "EUR")[:3])


def _fetch_txs(uid, since):
    def run(d0):
        txs, ck = [], None
        while True:
            params = {"date_from": d0.isoformat(), "transaction_status": "BOOK"}
            if ck:
                params["continuation_key"] = ck
            data = _req("GET", f"/accounts/{uid}/transactions", params=params)
            txs += data.get("transactions", [])
            ck = data.get("continuation_key")
            if not ck or len(txs) >= 4000:
                return txs
    try:
        return run(since)
    except Exception:
        if (date.today() - since).days > 90:
            log.warning("histórico largo rechazado, reintento con 90 días")
            return run(date.today() - timedelta(days=90))
        raise


def sync_session(sid):
    with ctx.db() as con:
        s = con.execute("SELECT * FROM eb_sessions WHERE session_id=?", (sid,)).fetchone()
        accs = con.execute("SELECT uid, account_id FROM eb_accounts WHERE session_id=?", (sid,)).fetchall()
    if not s:
        return 0
    since = (date.today() - timedelta(days=int(os.getenv("EB_HISTORY_DAYS", "730")))) if not s["last_sync"] else \
        (datetime.fromisoformat(s["last_sync"]).date() - timedelta(days=10))
    errors, new = [], 0
    for a in accs:
        try:
            bal = _pick_balance(_req("GET", f"/accounts/{a['uid']}/balances").get("balances", []))
            txs = _fetch_txs(a["uid"], since)
            items = [x for x in (_norm(t) for t in txs) if x]
            with ctx.db() as con:
                if bal is not None:
                    con.execute("UPDATE accounts SET balance=? WHERE id=?", (bal, a["account_id"]))
                new += ctx.insert(con, a["account_id"], items)["nuevas"]
        except Exception as e:
            log.exception("sync")
            errors.append(str(e)[:200])
    now = datetime.now().isoformat(timespec="seconds")
    with ctx.db() as con:
        con.execute("UPDATE eb_sessions SET last_sync=COALESCE(?, last_sync), last_error=? WHERE session_id=?",
                    (None if errors else now, "; ".join(errors) or None, sid))
    return new


def _expired(valid_until):
    try:
        return datetime.fromisoformat(valid_until.replace("Z", "+00:00")) < datetime.now(timezone.utc)
    except Exception:
        return False


def _due(last_sync):
    if not last_sync:
        return True
    try:
        return (datetime.now() - datetime.fromisoformat(last_sync)).total_seconds() >= SYNC_EVERY - 600
    except Exception:
        return True


def sync_all(force=True, skip429=False):
    _ensure()
    with ctx.db() as con:
        rows = con.execute("SELECT session_id, valid_until, last_sync, last_error FROM eb_sessions").fetchall()
    total = 0
    for r in rows:
        if _expired(r["valid_until"]):
            with ctx.db() as con:
                con.execute("UPDATE eb_sessions SET last_error=? WHERE session_id=?",
                            ("Permiso caducado: vuelve a conectar el banco", r["session_id"]))
            continue
        if skip429 and "429" in (r["last_error"] or ""):
            continue
        if not force and not _due(r["last_sync"]):
            continue
        try:
            total += sync_session(r["session_id"]) or 0
        except Exception:
            log.exception("sync_all")
    return total


async def scheduler():
    await asyncio.sleep(30)
    primera = True
    while True:
        try:
            await asyncio.to_thread(sync_all, False, primera)
        except Exception:
            log.exception("scheduler")
        primera = False
        await asyncio.sleep(SYNC_EVERY)


router = APIRouter(dependencies=[Depends(_ensure)])


class ConnectIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    country: str = Field(pattern=r"^[A-Z]{2}$")


@router.get("/bank/aspsps")
def aspsps(country: str = Query("ES", pattern=r"^[A-Z]{2}$")):
    _need_config()
    return [{"name": a["name"], "country": a["country"]} for a in list_aspsps(country)]


@router.post("/bank/connect")
def connect(b: ConnectIn):
    _need_config()
    try:
        return {"url": start_auth(b.name, b.country)}
    except HTTPException:
        raise
    except Exception:
        log.exception("connect")
        raise HTTPException(502, "Enable Banking no respondió")


@router.get("/callback")
def callback(code: Optional[str] = Query(None, max_length=2000), state: Optional[str] = Query(None, max_length=64),
             error: Optional[str] = Query(None, max_length=200)):
    if error or not code or not state:
        return RedirectResponse("/?error=1")
    try:
        finish_auth(code, state)
    except Exception:
        log.exception("callback")
        return RedirectResponse("/?error=1")
    return RedirectResponse("/?conectado=1")


@router.get("/bank/status")
def status():
    with ctx.db() as con:
        rows = con.execute(
            "SELECT s.bank, s.country, s.valid_until, s.last_sync, s.last_error,"
            " (SELECT COUNT(*) FROM eb_accounts e WHERE e.session_id=s.session_id) AS n"
            " FROM eb_sessions s ORDER BY s.bank").fetchall()
    out = []
    for r in rows:
        d = dict(r)
        try:
            vu = datetime.fromisoformat(r["valid_until"].replace("Z", "+00:00"))
            d["days_left"] = (vu - datetime.now(timezone.utc)).days
        except Exception:
            d["days_left"] = None
        out.append(d)
    return out


@router.post("/bank/sync")
def sync_now():
    _need_config()
    if time.time() - _last_manual["t"] < 60:
        raise HTTPException(429, "Espera un minuto entre sincronizaciones")
    _last_manual["t"] = time.time()
    return {"nuevas": sync_all()}


def register(app, db, insert_transactions, TxIn):
    ctx.db, ctx.TxIn = db, TxIn
    ctx.insert = insert_transactions
    app.include_router(router)
