import json, os, urllib.request

OLLAMA_URL = os.environ.get("OLLAMA_URL", "").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen2.5:3b")
EXTRA_CATS = {"Ocio", "Salud", "Hogar", "Viajes", "Educación", "Comisiones", "Impuestos", "Trading", "Familia y amigos", "Efectivo"}
AI_CATS = ["Supermercado", "Restauración", "Transporte", "Suscripciones", "Compras", "Ocio", "Salud",
           "Hogar", "Viajes", "Educación", "Comisiones", "Impuestos"]

KEYWORDS = [
    ("Nómina", ["nomina", "nómina", "salario", "payroll"]),
    ("Supermercado", ["mercadona", "lidl", "carrefour", "eroski", "aldi", "alcampo", "consum", "caprabo",
                      "hipercor", "supercor", "dia ", "bm super", "family cash", "coviran", "covirán"]),
    ("Restauración", ["restaur", "mcdonald", "burger", "kfc", "telepizza", "domino", "glovo", "uber eats",
                      "just eat", "starbucks", "cafeter", "cafe ", "bar ", "pizz", "kebab", "taberna",
                      "sidreria", "sidrería", "bodega"]),
    ("Transporte", ["repsol", "cepsa", "galp", "shell", "gasolinera", "renfe", "alsa", "uber", "cabify", "bolt",
                    "blablacar", "parking", "peaje", "autobus", "autobús", "jimenez movilidad",
                    "jiménez movilidad", "metro", "emt "]),
    ("Suscripciones", ["netflix", "spotify", "hbo", "disney", "prime video", "youtube premium", "apple.com/bill",
                       "icloud", "google one", "openai", "anthropic", "chatgpt", "patreon", "twitch"]),
    ("Compras", ["amazon", "aliexpress", "zara", "pull&bear", "h&m", "decathlon", "ikea", "pccomponentes",
                 "mediamarkt", "el corte ingles", "el corte inglés", "shein", "temu", "wallapop"]),
    ("Ocio", ["cine", "steam", "playstation", "nintendo", "xbox", "epic games", "ticketmaster", "entradas",
              "gimnasio", "gym"]),
    ("Salud", ["farmacia", "clinica", "clínica", "dentista", "hospital", "optica", "óptica"]),
    ("Hogar", ["iberdrola", "endesa", "naturgy", "aquona", "vodafone", "movistar", "orange", "digi", "yoigo",
               "masmovil", "más móvil", "leroy merlin", "bricomart", "alquiler"]),
    ("Viajes", ["booking", "airbnb", "ryanair", "vueling", "iberia", "hotel", "trainline"]),
    ("Educación", ["matricula", "matrícula", "universidad", "udemy", "coursera", "libreria", "librería"]),
    ("Comisiones", ["comision", "comisión", "mantenimiento cuenta", "interes", "interés"]),
    ("Impuestos", ["agencia tributaria", "hacienda", "dgt", "ayuntamiento"]),
]
TRANSFER_HINTS = ["transfer", "traspaso", "trf", "recarga", "top-up", "topup", "top up", "a tu cuenta", "own account"]


PRIORITY = [
    # traspasos entre tus propias cuentas (no son ingreso ni gasto)
    ("instant access savings", "Transferencia"),
    ("google pay top-up", "Transferencia"),
    ("compra en revolut", "Transferencia"),
    ("palacios marcos", "Transferencia"),
    ("eric palacios", "Transferencia"),
    ("exchanged to", "Transferencia"),
    ("descarga tarjeta prepago", "Transferencia"),
    ("recarga tarjeta prepago", "Transferencia"),
    # trading
    ("apex trader", "Trading"),
    ("apextrader", "Trading"),
    ("trading room", "Trading"),
    # comercios
    ("madrid theme park", "Ocio"),
    ("club atletico", "Ocio"),
    ("app crtm", "Transporte"),
    ("electraworks", "Transporte"),
    ("abbas shah", "Familia y amigos"),
    ("radoslav pavlov", "Familia y amigos"),
    ("to eur", "Transferencia"),
    ("to usd", "Transferencia"),
    ("from eur", "Transferencia"),
    ("from usd", "Transferencia"),
    ("plan fee", "Suscripciones"),
    ("supercell", "Ocio"),
    ("g2a", "Ocio"),
    ("eneba", "Ocio"),
    ("cash at", "Efectivo"),
    ("hugo b", "Familia y amigos"),
    ("raul perez", "Familia y amigos"),
    ("lydia bachiller", "Familia y amigos"),
    ("alejandra salas", "Familia y amigos"),
    ("bizum payment from: rau", "Familia y amigos"),
    ("media markt", "Compras"),
    ("mediamarkt", "Compras"),
    ("traspaso", "Transferencia"),
    ("ninjatrad", "Transferencia"),
    ("interactive brokers", "Transferencia"),
    # personas (Bizum y transferencias)
    ("maria rosa marcos", "Familia y amigos"),
    ("denis i", "Familia y amigos"),
    ("wisniewski", "Familia y amigos"),
    ("alba pastor", "Familia y amigos"),
]


def ai_category(text, amount):
    if not OLLAMA_URL:
        return None
    prompt = ("Clasifica este movimiento bancario en UNA categoría de esta lista: "
              + ", ".join(AI_CATS) + ". Responde solo con el nombre de la categoría.\n"
              f"Movimiento: {text}\nImporte: {amount}")
    body = json.dumps({"model": OLLAMA_MODEL, "prompt": prompt, "stream": False,
                       "options": {"temperature": 0}}).encode()
    req = urllib.request.Request(OLLAMA_URL + "/api/generate", data=body,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            out = json.loads(r.read())["response"].strip().lower()
    except Exception:
        return None
    return next((c for c in AI_CATS if c.lower() in out), None)


def auto_category(con, rules, text, amount, counterparty=""):
    t = text.lower()
    for p, c in PRIORITY:
        if p in t:
            return c
    cat = next((c for p, c in rules if p in t), None)
    if cat == "Bizum" or "bizum" in t:
        return "Ingreso" if amount > 0 else "Gasto"
    if cat and cat != "Sin categoría":
        return cat
    for c, words in KEYWORDS:
        if any(w in t for w in words):
            if c == "Nómina" and amount < 0:
                continue
            return c
    ai = ai_category(t, amount) if amount < 0 else None
    if ai:
        pat = counterparty.strip().lower()[:40]
        if len(pat) >= 3:
            con.execute("INSERT INTO category_rules(pattern,category) VALUES(?,?)", (pat, ai))
        return ai
    return "Ingreso" if amount > 0 else "Gasto"


def mark_transfers(con):
    cond = " OR ".join("lower(a.description||' '||a.counterparty) LIKE ? OR lower(b.description||' '||b.counterparty) LIKE ?"
                       for _ in TRANSFER_HINTS)
    args = []
    for h in TRANSFER_HINTS:
        args += [f"%{h}%", f"%{h}%"]
    rows = con.execute(
        "SELECT a.id AS x, b.id AS y FROM transactions a JOIN transactions b "
        "ON a.account_id != b.account_id AND a.amount < 0 AND round(a.amount,2) = round(-b.amount,2) "
        "AND abs(julianday(a.booking_date) - julianday(b.booking_date)) <= 2 "
        f"WHERE ({cond}) AND (a.category != 'Transferencia' OR b.category != 'Transferencia')", args).fetchall()
    ids = {r["x"] for r in rows} | {r["y"] for r in rows}
    con.executemany("UPDATE transactions SET category='Transferencia' WHERE id=?", [(i,) for i in ids])


def recategorize(con, only_pending=True):
    rules = [(r["pattern"], r["category"])
             for r in con.execute("SELECT pattern, category FROM category_rules ORDER BY id DESC")]
    q = "SELECT id,amount,description,counterparty FROM transactions"
    if only_pending:
        q += " WHERE category IN ('Sin categoría','Bizum')"
    for r in con.execute(q).fetchall():
        cat = auto_category(con, rules, f"{r['counterparty']} {r['description']}", r["amount"], r["counterparty"])
        con.execute("UPDATE transactions SET category=? WHERE id=?", (cat, r["id"]))
    mark_transfers(con)



NO_SUBS = {"Transferencia", "Nómina", "Familia y amigos", "Impuestos", "Supermercado", "Restauración", "Bizum", "Trading", "Juego"}


def _norm_key(cp, desc):
    import re
    k = (cp or desc or "").lower()
    k = re.sub(r"[^a-záéíóúñü ]+", " ", k)
    return " ".join(k.split())[:28]


GENERIC = {"Gasto", "Ingreso", "Sin categoría"}


def link_own_transfers(con):
    from datetime import date
    rows = con.execute("SELECT id, account_id, booking_date, amount, currency, category, "
                       "lower(description || ' ' || counterparty) FROM transactions "
                       "WHERE category != 'Transferencia'").fetchall()
    buckets = {}
    for r in rows:
        buckets.setdefault((round(abs(r[3]), 2), r[4]), []).append(r)
    usados, ids = set(), []
    for lst in buckets.values():
        pos = [r for r in lst if r[3] > 0]
        neg = [r for r in lst if r[3] < 0]
        for n in neg:
            for p in pos:
                if p[0] in usados or n[0] in usados or p[1] == n[1]:
                    continue
                if "bizum" in p[6] or "bizum" in n[6]:
                    continue
                try:
                    dias = abs((date.fromisoformat(p[2][:10]) - date.fromisoformat(n[2][:10])).days)
                except ValueError:
                    continue
                if dias > 3:
                    continue
                hint = any(h in p[6] or h in n[6] for h in TRANSFER_HINTS)
                if hint or (p[5] in GENERIC and n[5] in GENERIC):
                    usados.update((p[0], n[0]))
                    ids.extend((p[0], n[0]))
                    break
    if ids:
        con.executemany("UPDATE transactions SET category='Transferencia' WHERE id=?", [(i,) for i in ids])


def link_fee_transfers(con):
    from datetime import date
    sal = con.execute("SELECT id, account_id, booking_date, amount, currency FROM transactions "
                      "WHERE amount < 0 AND category IN ('Gasto','Sin categoría') "
                      "AND lower(description) IN ('transferencia','traspaso')").fetchall()
    ent = con.execute("SELECT id, account_id, booking_date, amount, currency FROM transactions "
                      "WHERE amount > 0 AND category = 'Transferencia'").fetchall()
    ids = []
    for n in sal:
        for e in ent:
            d = abs(n[3]) - e[3]
            if e[1] == n[1] or e[4] != n[4] or not (-0.005 <= d <= 5):
                continue
            try:
                dias = abs((date.fromisoformat(n[2][:10]) - date.fromisoformat(e[2][:10])).days)
            except ValueError:
                continue
            if dias <= 4:
                ids.append(n[0])
                break
    if ids:
        con.executemany("UPDATE transactions SET category='Transferencia' WHERE id=?", [(i,) for i in ids])


def link_refunds(con):
    import re
    refunds = con.execute("SELECT id, booking_date, amount, lower(description) FROM transactions "
                          "WHERE amount > 0 AND (lower(description) LIKE 'refund%' "
                          "OR lower(description) LIKE '%reembolso%' OR lower(description) LIKE '%devoluci%')").fetchall()
    compras = con.execute("SELECT id, booking_date, amount, lower(description || ' ' || counterparty) "
                          "FROM transactions WHERE amount < 0").fetchall()
    ids = []
    for r in refunds:
        comercio = re.sub(r"^.*?(refund from|reembolso de|devoluci[oó]n de)\s*", "", r[3]).strip()[:12]
        if len(comercio) < 4:
            continue
        for c in compras:
            if abs(c[2] + r[2]) < 0.005 and c[1][:10] <= r[1][:10] and comercio in c[3]:
                ids.extend((r[0], c[0]))
                break
    if ids:
        con.executemany("UPDATE transactions SET category='Transferencia' WHERE id=?", [(i,) for i in ids])


def apply_aliases(con):
    con.execute("CREATE TABLE IF NOT EXISTS merchant_alias(pattern TEXT NOT NULL, amount REAL, name TEXT NOT NULL)")
    for pattern, amount, name in con.execute("SELECT pattern, amount, name FROM merchant_alias").fetchall():
        q = ("UPDATE transactions SET description=?, counterparty=? "
             "WHERE lower(description || ' ' || counterparty) LIKE ?")
        args = [name, name, "%" + pattern.lower() + "%"]
        if amount is not None:
            q += " AND abs(abs(amount) - ?) < 0.005"
            args.append(abs(amount))
        con.execute(q, args)


def mark_subscriptions(con):
    con.execute("UPDATE transactions SET category='Restauración' WHERE amount<0 AND category NOT IN ('Restauración','Transferencia') AND (lower(coalesce(counterparty,'')) GLOB 'bk[0-9]*' OR lower(coalesce(counterparty,'')) LIKE 'bk %')")
    # TRADINGROOM_SUSC
    con.execute("UPDATE transactions SET category='Suscripciones' WHERE amount<0 AND lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%trading room%'")
    # BIZUM_RECIBIDO
    con.execute("UPDATE transactions SET category='Familia y amigos' WHERE amount>0 AND category IN ('Ingreso','Gasto') AND lower(coalesce(description,'')) LIKE '%bizum%' AND lower(coalesce(description,'')) NOT LIKE '%purchase%' AND lower(coalesce(description,'')) NOT LIKE '%refund%' AND lower(coalesce(counterparty,'')||' '||coalesce(description,'')) NOT LIKE '%maria rosa marcos%' AND lower(coalesce(counterparty,'')||' '||coalesce(description,'')) NOT LIKE '%eugenio marcos%' AND lower(coalesce(counterparty,'')||' '||coalesce(description,'')) NOT LIKE '%palacios mateos javier%' AND lower(coalesce(counterparty,'')||' '||coalesce(description,'')) NOT LIKE '%javier palacios%'")
    con.execute("UPDATE transactions SET category='Ingreso' WHERE amount>0 AND category IN ('Familia y amigos','Gasto','Ingreso') AND (lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%maria rosa marcos%' OR lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%eugenio marcos%' OR lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%palacios mateos javier%' OR lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%javier palacios%')")
    con.execute("UPDATE transactions SET category='Juego' WHERE amount<0 AND (lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%electraworks%' OR lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%bwin%')")
    con.execute("UPDATE transactions SET category='Transferencia' WHERE amount>0 AND (lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%electraworks%' OR lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%bwin%')")
    con.execute("UPDATE transactions SET category='Ocio' WHERE category='Suscripciones' "
                "AND lower(coalesce(counterparty,'')||' '||coalesce(description,'')) LIKE '%twitch%'")
    if not con.execute("SELECT 1 FROM merchant_alias WHERE pattern='premium repricing'").fetchone():
        con.execute("INSERT INTO merchant_alias(pattern, amount, name) VALUES('premium repricing', 9.99, 'Revolut Premium')")
    apply_aliases(con)
    link_own_transfers(con)
    link_fee_transfers(con)
    link_refunds(con)
    from datetime import date
    rows = con.execute("SELECT id, booking_date, amount, category, counterparty, description "
                       "FROM transactions WHERE amount < 0").fetchall()
    grupos = {}
    for r in rows:
        if r[3] in NO_SUBS:
            continue
        k = _norm_key(r[4], r[5])
        if len(k) >= 3:
            grupos.setdefault(k, []).append(r)
    ids = []
    for txs in grupos.values():
        txs.sort(key=lambda r: abs(r[2]))
        clusters, cur = [], [txs[0]]
        for r in txs[1:]:
            a, b = abs(cur[-1][2]), abs(r[2])
            if b - a <= 0.03 * b + 0.01:
                cur.append(r)
            else:
                clusters.append(cur)
                cur = [r]
        clusters.append(cur)
        for c in clusters:
            if abs(c[0][2]) < 1:
                continue
            meses = {}
            for r in c:
                meses.setdefault(r[1][:7], []).append(r)
            if any(len(v) > 2 for v in meses.values()):
                continue
            try:
                idx = sorted({int(m[:4]) * 12 + int(m[5:7]) for m in meses})
                fechas = sorted(date.fromisoformat(r[1][:10]) for r in c)
            except ValueError:
                continue
            ok = False
            if len(idx) >= 3 and all(b - a <= 2 for a, b in zip(idx, idx[1:])):
                ok = True
            elif len(c) == 2 and len(idx) == 2 and idx[1] - idx[0] == 1:
                ok = 26 <= (fechas[-1] - fechas[0]).days <= 35
            if ok:
                ids.extend(r[0] for r in c)
    if ids:
        con.executemany("UPDATE transactions SET category='Suscripciones' WHERE id=?", [(i,) for i in ids])


_recat_original = recategorize


def recategorize(con, only_pending=True):
    res = _recat_original(con, only_pending)
    try:
        mark_subscriptions(con)
    except Exception:
        pass
    return res
