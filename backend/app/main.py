import asyncio, csv, hashlib, hmac, io, random, os, sqlite3
from fastapi import Request as _Rq
try:
    from . import totp
except ImportError:
    import totp
from contextlib import asynccontextmanager, contextmanager
from datetime import date, datetime, timedelta
from typing import Literal, Optional

from fastapi import FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import categorize
from . import eb
from . import security as sec

DB_PATH = os.environ.get("DB_PATH", "/data/banco.db")
MONTH_RE = r"^\d{4}-(0[1-9]|1[0-2])$"
CATS = {"Supermercado", "Restauración", "Transporte", "Suscripciones", "Compras", "Nómina",
        "Bizum", "Gasto", "Ingreso", "Reembolso", "Transferencia", "Sin categoría"}
MAX_CSV_BYTES = 2_000_000
CATS |= categorize.EXTRA_CATS
MAX_ROWS = 5000

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, bank TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'cuenta', currency TEXT NOT NULL DEFAULT 'EUR',
  balance REAL NOT NULL DEFAULT 0, identification_hash TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS account_external_ids (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  external_id TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  booking_date TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'EUR',
  description TEXT NOT NULL DEFAULT '', counterparty TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Sin categoría', dedupe_key TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(booking_date);
CREATE TABLE IF NOT EXISTS category_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT, pattern TEXT NOT NULL, category TEXT NOT NULL
);
"""

DEFAULT_RULES = [
    ("mercadona", "Supermercado"), ("lidl", "Supermercado"), ("carrefour", "Supermercado"),
    ("dia ", "Supermercado"), ("eroski", "Supermercado"),
    ("restaur", "Restauración"), ("mcdonald", "Restauración"), ("burger", "Restauración"),
    ("repsol", "Transporte"), ("cepsa", "Transporte"), ("gasolinera", "Transporte"), ("renfe", "Transporte"),
    ("netflix", "Suscripciones"), ("spotify", "Suscripciones"), ("hbo", "Suscripciones"),
    ("amazon", "Compras"), ("aliexpress", "Compras"),
    ("nomina", "Nómina"), ("nómina", "Nómina"), ("bizum", "Bizum"),
]


@contextmanager
def db():
    con = sqlite3.connect(DB_PATH, timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    con.execute("PRAGMA busy_timeout=30000")
    con.execute("PRAGMA journal_mode=WAL")
    try:
        yield con
        con.commit()
    finally:
        con.close()


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)
        if con.execute("SELECT COUNT(*) FROM category_rules").fetchone()[0] == 0:
            con.executemany("INSERT INTO category_rules(pattern, category) VALUES(?,?)", DEFAULT_RULES)


@asynccontextmanager
async def lifespan(app):
    sec.check_config()
    init_db()
    with db() as con:
        categorize.recategorize(con)
    task = asyncio.create_task(eb.scheduler())
    hist_task = asyncio.create_task(historia.scheduler())
    ibkr_task = asyncio.create_task(ibkr.scheduler())
    yield
    task.cancel()


app = FastAPI(title="Mi banco", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def guard(request: Request, call_next):
    ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "?")
    if not sec.general.allow(ip):
        return JSONResponse({"detail": "Demasiadas peticiones"}, status_code=429)
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-requested-with") != "banco":
        return JSONResponse({"detail": "Petición no válida"}, status_code=403)
    if request.url.path not in sec.PUBLIC and not sec.valid_token(request.cookies.get(sec.COOKIE_NAME)):
        return JSONResponse({"detail": "No autorizado"}, status_code=401)
    return await call_next(request)


@app.exception_handler(Exception)
async def generic_error(request: Request, exc: Exception):
    return JSONResponse({"detail": "Error interno"}, status_code=500)


# ---------- modelos ----------
class LoginIn(BaseModel):
    username: str = Field(max_length=64)
    password: str = Field(max_length=256)


class TxIn(BaseModel):
    booking_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    amount: float = Field(ge=-10_000_000, le=10_000_000)
    description: str = Field("", max_length=300)
    counterparty: str = Field("", max_length=200)
    currency: str = Field("EUR", pattern=r"^[A-Z]{3}$")
    external_id: Optional[str] = Field(None, max_length=200)


class ResolveIn(BaseModel):
    bank: str = Field(min_length=1, max_length=60)
    external_id: str = Field(min_length=1, max_length=200)
    identification: str = Field(min_length=1, max_length=64)
    name: Optional[str] = Field(None, max_length=60)
    kind: Literal["cuenta", "inversion"] = "cuenta"


class AccountIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    bank: str = Field(min_length=1, max_length=60)
    kind: Literal["cuenta", "inversion"] = "cuenta"
    balance: float = Field(0, ge=-1e9, le=1e9)


class AccountPatch(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=60)
    balance: Optional[float] = Field(None, ge=-1e9, le=1e9)


class TxPatch(BaseModel):
    category: str = Field(max_length=40)
    remember: bool = False


# ---------- utilidades ----------
def insert_transactions(con, account_id: int, items: list[TxIn]) -> dict:
    if len(items) > MAX_ROWS:
        raise HTTPException(413, "Demasiados movimientos de una vez")
    rules = [(r["pattern"], r["category"])
             for r in con.execute("SELECT pattern, category FROM category_rules ORDER BY id DESC")]
    seen: dict[str, int] = {}
    new = skipped = 0
    for it in items:
        base = it.external_id or hashlib.sha1(
            f"{account_id}|{it.booking_date}|{it.amount:.2f}|{it.description}|{it.counterparty}".encode()
        ).hexdigest()
        n = seen.get(base, 0)
        seen[base] = n + 1
        key = f"{account_id}:{base}:{n}"
        text = f"{it.counterparty} {it.description}".lower()
        cat = categorize.auto_category(con, rules, text, it.amount, it.counterparty)
        cur = con.execute(
            "INSERT OR IGNORE INTO transactions(account_id,booking_date,amount,currency,description,counterparty,category,dedupe_key)"
            " VALUES(?,?,?,?,?,?,?,?)",
            (account_id, it.booking_date, it.amount, it.currency, it.description, it.counterparty, cat, key))
        if cur.rowcount:
            new += 1
        else:
            skipped += 1
    categorize.mark_transfers(con)
    return {"nuevas": new, "duplicadas": skipped}


def parse_amount(s: str) -> float:
    s = s.strip().replace("€", "").replace(" ", "")
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    return float(s)


def parse_date(s: str) -> str:
    s = s.strip().split(" ")[0].split("T")[0]
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    raise ValueError("fecha no reconocida")


DATE_COLS = ["fecha", "date", "started date", "completed date", "fecha operación", "fecha operacion", "booking_date"]
AMOUNT_COLS = ["importe", "amount", "monto"]
DESC_COLS = ["concepto", "descripción", "descripcion", "description", "detalle"]


def pick(row: dict, names: list[str]) -> str:
    low = {k.strip().lower(): v for k, v in row.items() if k and v is not None}
    for n in names:
        if low.get(n):
            return low[n]
    return ""


def month_shift(month: str, delta: int) -> str:
    idx = int(month[:4]) * 12 + (int(month[5:7]) - 1) + delta
    return f"{idx // 12:04d}-{idx % 12 + 1:02d}"


# ---------- auth ----------
@app.get("/health")
def health():
    return {"ok": True}


@app.get("/auth/me")
def me():
    return {"ok": True}


@app.post("/auth/login")
def login(b: LoginIn, response: Response, request: _Rq):
    if not sec.login_limiter.allow("login"):
        raise HTTPException(429, "Demasiados intentos, espera unos minutos")
    user_ok = hmac.compare_digest(b.username.encode(), sec.APP_USER.encode())
    pass_ok = sec.verify_password(b.password, sec.PASSWORD_HASH)
    if not (user_ok and pass_ok):
        raise HTTPException(401, "Credenciales incorrectas")
    if not totp.verify(request.headers.get("x-code")):
        raise HTTPException(401, "Código incorrecto")
    response.set_cookie(sec.COOKIE_NAME, sec.make_token(), max_age=sec.SESSION_SECONDS,
                        httponly=True, secure=sec.COOKIE_SECURE, samesite="strict", path="/")
    return {"ok": True}


@app.get("/auth/2fa")
def auth_2fa():
    return {"required": totp.enabled()}


@app.post("/auth/logout")
def logout(response: Response):
    response.delete_cookie(sec.COOKIE_NAME, path="/")
    return {"ok": True}


# ---------- cuentas ----------
@app.get("/accounts")
def list_accounts():
    with db() as con:
        _t = (con.execute("SELECT usd FROM fx ORDER BY day DESC LIMIT 1").fetchone() or [1.0])[0] or 1.0
        filas = [dict(r) for r in con.execute(
            "SELECT id,name,bank,kind,currency,balance FROM accounts ORDER BY kind,name")]
        for f in filas:
            if f["kind"] == "inversion":
                f["balance"] = round(f["balance"] / _t, 2)
        return filas


@app.post("/accounts")
def create_account(a: AccountIn):
    with db() as con:
        cur = con.execute("INSERT INTO accounts(name,bank,kind,balance) VALUES(?,?,?,?)",
                          (a.name, a.bank, a.kind, a.balance))
        return {"id": cur.lastrowid}


@app.patch("/accounts/{account_id}")
def patch_account(account_id: int, p: AccountPatch):
    with db() as con:
        if p.name is not None:
            con.execute("UPDATE accounts SET name=? WHERE id=?", (p.name, account_id))
        if p.balance is not None:
            con.execute("UPDATE accounts SET balance=? WHERE id=?", (p.balance, account_id))
    return {"ok": True}


@app.post("/accounts/resolve")
def resolve_account(b: ResolveIn):
    h = hashlib.sha256(f"{b.bank.lower()}|{b.identification.strip().upper()}".encode()).hexdigest()
    with db() as con:
        row = con.execute("SELECT account_id FROM account_external_ids WHERE external_id=?",
                          (b.external_id,)).fetchone()
        if row:
            return {"account_id": row["account_id"], "created": False}
        acc = con.execute("SELECT id FROM accounts WHERE identification_hash=?", (h,)).fetchone()
        created = False
        if acc:
            aid = acc["id"]
        else:
            cur = con.execute("INSERT INTO accounts(name,bank,kind,identification_hash) VALUES(?,?,?,?)",
                              (b.name or b.bank, b.bank, b.kind, h))
            aid, created = cur.lastrowid, True
        con.execute("INSERT INTO account_external_ids(account_id,external_id) VALUES(?,?)", (aid, b.external_id))
        return {"account_id": aid, "created": created}


# ---------- transacciones ----------
@app.post("/accounts/{account_id}/transactions")
def ingest(account_id: int, items: list[TxIn]):
    with db() as con:
        if not con.execute("SELECT 1 FROM accounts WHERE id=?", (account_id,)).fetchone():
            raise HTTPException(404, "Cuenta no existe")
        return insert_transactions(con, account_id, items)


@app.post("/accounts/{account_id}/import-csv")
async def import_csv(account_id: int, file: UploadFile = File(...)):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(400, "Solo se admite .csv")
    data = await file.read(MAX_CSV_BYTES + 1)
    if len(data) > MAX_CSV_BYTES:
        raise HTTPException(413, "CSV demasiado grande (máx. 2 MB)")
    text = data.decode("utf-8-sig", errors="replace")
    first = text.split("\n", 1)[0]
    delim = ";" if first.count(";") > first.count(",") else ","
    items = []
    for i, row in enumerate(csv.DictReader(io.StringIO(text), delimiter=delim)):
        if i >= MAX_ROWS:
            raise HTTPException(413, "Demasiadas filas (máx. 5000)")
        try:
            items.append(TxIn(booking_date=parse_date(pick(row, DATE_COLS)),
                              amount=parse_amount(pick(row, AMOUNT_COLS)),
                              description=pick(row, DESC_COLS)[:300]))
        except (ValueError, KeyError):
            continue
    with db() as con:
        if not con.execute("SELECT 1 FROM accounts WHERE id=?", (account_id,)).fetchone():
            raise HTTPException(404, "Cuenta no existe")
        return insert_transactions(con, account_id, items)


@app.get("/transactions")
def list_transactions(month: Optional[str] = Query(None, pattern=MONTH_RE),
                      account_id: Optional[int] = None, limit: int = Query(500, ge=1, le=1000)):
    q = ("SELECT t.id,t.booking_date,t.amount,t.description,t.counterparty,t.category,"
         "a.name AS account FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE 1=1")
    args: list = []
    if month:
        q += " AND substr(t.booking_date,1,7)=?"
        args.append(month)
    if account_id:
        q += " AND t.account_id=?"
        args.append(account_id)
    q += " ORDER BY t.booking_date DESC, t.id DESC LIMIT ?"
    args.append(limit)
    with db() as con:
        return [dict(r) for r in con.execute(q, args)]


@app.patch("/transactions/{tx_id}")
def patch_transaction(tx_id: int, p: TxPatch):
    if p.category not in CATS:
        raise HTTPException(400, "Categoría no válida")
    with db() as con:
        row = con.execute("SELECT description,counterparty FROM transactions WHERE id=?", (tx_id,)).fetchone()
        if not row:
            raise HTTPException(404, "No existe")
        con.execute("UPDATE transactions SET category=? WHERE id=?", (p.category, tx_id))
        pattern = (row["counterparty"] or row["description"]).strip().lower()[:40]
        if p.remember and len(pattern) >= 3:
            con.execute("INSERT INTO category_rules(pattern,category) VALUES(?,?)", (pattern, p.category))
            con.execute("UPDATE transactions SET category=? WHERE category='Sin categoría' "
                        "AND instr(lower(counterparty||' '||description), ?) > 0", (p.category, pattern))
    return {"ok": True}


# ---------- resumen ----------
@app.get("/summary")
def summary(month: Optional[str] = Query(None, pattern=MONTH_RE), months_n: int = Query(6, ge=2, le=24)):
    month = month or date.today().strftime("%Y-%m")
    months = [month_shift(month, d) for d in range(-(months_n - 1), 1)]
    ph = ",".join("?" * len(months))
    with db() as con:
        rows = con.execute(
            "SELECT booking_date,amount,category FROM transactions "
            "WHERE substr(booking_date,1,7)=? AND category!='Transferencia'", (month,)).fetchall()
        ser = {r["m"]: (r["i"], r["g"]) for r in con.execute(
            "SELECT substr(booking_date,1,7) AS m,"
            " SUM(CASE WHEN amount>0 AND category!='Familia y amigos' THEN amount ELSE 0 END) AS i,"
            " SUM(CASE WHEN amount<0 THEN -amount WHEN category='Familia y amigos' THEN -amount ELSE 0 END) AS g"
            f" FROM transactions WHERE category!='Transferencia' AND substr(booking_date,1,7) IN ({ph})"
            " GROUP BY m", months)}
        accs = con.execute("SELECT kind,balance FROM accounts").fetchall()
        _t = (con.execute("SELECT usd FROM fx ORDER BY day DESC LIMIT 1").fetchone() or [1.0])[0] or 1.0
    serie = [{"month": m, "ingresos": round(ser.get(m, (0, 0))[0], 2),
              "gastos": round(ser.get(m, (0, 0))[1], 2)} for m in months]
    by_cat: dict[str, float] = {}
    by_day: dict[str, float] = {}
    for r in rows:
        if r["amount"] < 0:
            by_cat[r["category"]] = by_cat.get(r["category"], 0) - r["amount"]
            by_day[r["booking_date"]] = by_day.get(r["booking_date"], 0) - r["amount"]
        elif r["category"] == "Familia y amigos":
            by_cat["Familia y amigos"] = by_cat.get("Familia y amigos", 0) - r["amount"]
    return {
        "month": month,
        "ingresos": serie[-1]["ingresos"], "gastos": serie[-1]["gastos"],
        "ingresos_prev": serie[-2]["ingresos"], "gastos_prev": serie[-2]["gastos"],
        "patrimonio": round(sum(a["balance"] / _t if a["kind"] == "inversion" else a["balance"] for a in accs), 2),
        "invertido": round(sum(a["balance"] / _t for a in accs if a["kind"] == "inversion"), 2),
        "serie": serie,
        "por_categoria": {k: round(v, 2) for k, v in sorted(by_cat.items(), key=lambda x: -x[1]) if v > 0},
        "por_dia": {k: round(v, 2) for k, v in by_day.items()},
    }


# ---------- datos de ejemplo ----------
@app.post("/demo")
def demo():
    rnd = random.Random(7)
    with db() as con:
        if con.execute("SELECT COUNT(*) FROM accounts").fetchone()[0]:
            return {"ok": False}
        specs = [("Openbank", "cuenta", 2350.40), ("Revolut", "cuenta", 410.15),
                 ("Laboral Kutxa", "cuenta", 1280.00), ("IBKR", "inversion", 8600.00)]
        ids = {b: con.execute("INSERT INTO accounts(name,bank,kind,balance) VALUES(?,?,?,?)",
                              (b, b, k, bal)).lastrowid for b, k, bal in specs}
        gastos = [("Mercadona", "Compra", 8, 60), ("Lidl", "Compra", 5, 40), ("Repsol", "Gasolina", 20, 55),
                  ("Netflix", "Suscripción", 12, 12), ("Amazon", "Pedido", 10, 80),
                  ("Restaurante La Rioja", "Cena", 15, 45), ("Bizum", "Bizum", 3, 25)]
        today = date.today()
        for bank in ("Openbank", "Revolut", "Laboral Kutxa"):
            items = []
            for d in range(180):
                if rnd.random() < 0.45:
                    cp, desc, lo, hi = rnd.choice(gastos)
                    items.append(TxIn(booking_date=(today - timedelta(days=d)).isoformat(),
                                      amount=-round(rnd.uniform(lo, hi), 2), description=desc, counterparty=cp))
            if bank == "Openbank":
                for m in range(6):
                    first = (today.replace(day=1) - timedelta(days=30 * m)).replace(day=1).isoformat()
                    items.append(TxIn(booking_date=first, amount=1250.0, description="Nómina", counterparty="Empresa SL"))
            insert_transactions(con, ids[bank], items)
    return {"ok": True}


@app.post("/recategorize")
def recategorize_all():
    with db() as con:
        categorize.recategorize(con, only_pending=False)
    return {"ok": True}


try:
    from . import ibkr
except ImportError:
    import ibkr
eb.register(app, db, insert_transactions, TxIn)
try:
    from . import historia
except ImportError:
    import historia
historia.register(app, db)
try:
    from . import extras
except ImportError:
    import extras
extras.register(app, db)
try:
    from . import adminpanel
except ImportError:
    import adminpanel
adminpanel.register(app, db)
try:
    from . import pendientes
except ImportError:
    import pendientes
pendientes.register(app, db)
try:
    from . import alertas
except ImportError:
    import alertas
alertas.register(app, db)
try:
    from . import analisis
except ImportError:
    import analisis
analisis.register(app, db)
try:
    from . import panel
except ImportError:
    import panel
panel.register(app, db)
ibkr.register(app, db)
try:
    from . import rendimiento
except ImportError:
    import rendimiento
rendimiento.register(app, db)
try:
    from . import passkey
except ImportError:
    import passkey
passkey.register(app, db)
try:
    from . import acceso
except ImportError:
    import acceso
acceso.register(app, db)
try:
    from . import dispositivo
except ImportError:
    import dispositivo
dispositivo.register(app, db)
try:
    from . import push
except ImportError:
    import push
push.register(app, db)
try:
    from . import avisos
    avisos.register(app, db)
except Exception as _e:
    print("avisos:", _e, flush=True)
try:
    from . import ia
except ImportError:
    import ia
ia.register(app, db)
