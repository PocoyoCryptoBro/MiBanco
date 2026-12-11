import hashlib, hmac, secrets, time
from fastapi import Body, HTTPException, Request, Response
try:
    from . import security as sec
except ImportError:
    import security as sec
try:
    import segno
except ImportError:
    segno = None

TTL = 120
_req = {}       # rid -> petición de acceso pendiente
_fallos = []    # intentos fallidos de número + código


def _hash(valor, salt=None):
    salt = salt or secrets.token_hex(8)
    h = hashlib.pbkdf2_hmac("sha256", valor.encode(), bytes.fromhex(salt), 200_000).hex()
    return salt + "$" + h


def _check(valor, almacenado):
    try:
        salt, h = almacenado.split("$")
    except Exception:
        return False
    return hmac.compare_digest(_hash(valor, salt).split("$")[1], h)


def _num(v):
    return "".join(c for c in str(v) if c.isdigit())[-9:]


def _limpia():
    ahora = time.time()
    for k in [k for k, v in _req.items() if v["t"] < ahora - TTL]:
        _req.pop(k, None)
    _fallos[:] = [t for t in _fallos if t > ahora - 900]


def _nuevo(via, info=None):
    if len([r for r in _req.values() if r["state"] == "pending"]) >= 8:
        raise HTTPException(429, "Demasiadas solicitudes, espera un momento")
    rid = secrets.token_urlsafe(8)
    _req[rid] = {"poll": secrets.token_urlsafe(24), "code": str(secrets.randbelow(90) + 10),
                 "state": "pending", "t": time.time(), "via": via, "visible": via != "qr", "info": info or {}}
    return rid, _req[rid]["poll"], _req[rid]["code"]


def _info(request):
    ua = request.headers.get("user-agent", "")
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "") or "").split(",")[0].strip()
    nav = "Navegador"
    for k, n in (("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox", "Firefox"), ("Chrome", "Chrome"), ("Safari", "Safari")):
        if k in ua:
            nav = n
            break
    so = ""
    for k, n in (("Windows", "Windows"), ("Android", "Android"), ("iPhone", "iOS"), ("Mac OS", "macOS"), ("Linux", "Linux")):
        if k in ua:
            so = n
            break
    return {"ip": ip, "dev": nav + (" · " + so if so else "")}


def _movil(request):
    ua = request.headers.get("user-agent", "")
    return any(m in ua for m in ("Android", "iPhone", "iPad", "iPod"))


def register(app, db):
    with db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS acceso_cfg(k TEXT PRIMARY KEY, v TEXT)")
    sec.PUBLIC.update({"/auth/acceso/disponible", "/auth/acceso/start", "/auth/acceso/status", "/auth/qr/start", "/auth/acceso/directo"})

    def cfg(k):
        with db() as con:
            r = con.execute("SELECT v FROM acceso_cfg WHERE k=?", (k,)).fetchone()
        return r[0] if r else None

    def setcfg(k, v):
        with db() as con:
            con.execute("INSERT OR REPLACE INTO acceso_cfg(k,v) VALUES(?,?)", (k, v))

    @app.get("/auth/acceso/disponible")
    def disponible():
        return {"pin": bool(cfg("numero_hash") and cfg("pin_hash"))}

    @app.post("/auth/acceso/start")
    def acceso_start(request: Request, body: dict = Body(...)):
        _limpia()
        if len(_fallos) >= 5:
            raise HTTPException(429, "Demasiados intentos, espera unos minutos")
        nh, ph = cfg("numero_hash"), cfg("pin_hash")
        ok_n = bool(nh) and _check(_num(body.get("numero", "")), nh)
        ok_p = bool(ph) and _check(str(body.get("pin", "")), ph)
        if not (ok_n and ok_p):
            _fallos.append(time.time())
            raise HTTPException(401, "Datos incorrectos")
        rid, poll, code = _nuevo("codigo", _info(request))
        return {"rid": rid, "poll": poll, "code": code}

    @app.post("/auth/acceso/directo")
    def acceso_directo(request: Request, body: dict = Body(...)):
        _limpia()
        if not _movil(request):
            raise HTTPException(403, "Solo desde el móvil")
        if len(_fallos) >= 5:
            raise HTTPException(429, "Demasiados intentos, espera unos minutos")
        ph = cfg("pin_hash")
        if not (ph and _check(str(body.get("pin", "")), ph)):
            _fallos.append(time.time())
            raise HTTPException(401, "Código incorrecto")
        rid, poll, code = _nuevo("codigo", _info(request))
        _req[rid]["state"] = "approved"
        return {"rid": rid, "poll": poll, "code": code}

    @app.post("/auth/qr/start")
    def qr_start(request: Request):
        _limpia()
        rid, poll, code = _nuevo("qr", _info(request))
        host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
        svg = ""
        if segno:
            svg = segno.make("https://" + host + "/?aprobar=" + rid, error="m").svg_inline(
                scale=5, border=2, dark="#1a1040", light="#ffffff")
        return {"rid": rid, "poll": poll, "code": code, "svg": svg}

    @app.get("/auth/acceso/status")
    def acceso_status(rid: str, poll: str, response: Response):
        _limpia()
        r = _req.get(rid)
        if not r or not hmac.compare_digest(r["poll"], poll):
            return {"state": "expired"}
        if r["state"] == "approved":
            _req.pop(rid, None)
            response.set_cookie(sec.COOKIE_NAME, sec.make_token(), max_age=sec.SESSION_SECONDS,
                                httponly=True, secure=sec.COOKIE_SECURE, samesite="strict", path="/")
            print("acceso aprobado vía", r["via"])
            return {"state": "approved"}
        if r["state"] == "denied":
            _req.pop(rid, None)
            return {"state": "denied"}
        return {"state": "pending"}

    # ---- a partir de aquí exige sesión (el móvil ya autenticado) ----
    @app.get("/auth/acceso/pendientes")
    def pendientes(request: Request):
        _limpia()
        if not _movil(request):
            return []
        return [{"rid": k, "code": v["code"], "via": v["via"], "segundos": int(time.time() - v["t"]), "restante": max(0, int(TTL - (time.time() - v["t"]))), "dev": v.get("info", {}).get("dev"), "ip": v.get("info", {}).get("ip")}
                for k, v in _req.items() if v["state"] == "pending" and v["visible"]]

    @app.post("/auth/acceso/escanear")
    def escanear(request: Request, body: dict = Body(...)):
        r = _req.get(body.get("rid"))
        if not _movil(request) or not r or r["state"] != "pending":
            raise HTTPException(404, "Solicitud caducada")
        r["visible"] = True
        return {"ok": True}

    @app.post("/auth/acceso/responder")
    def responder(request: Request, body: dict = Body(...)):
        if not _movil(request):
            raise HTTPException(403, "Solo se aprueba desde el móvil")
        r = _req.get(body.get("rid"))
        if not r or r["state"] != "pending":
            raise HTTPException(404, "Solicitud caducada")
        r["state"] = "approved" if body.get("ok") else "denied"
        return {"ok": True}

    @app.get("/auth/acceso/config")
    def get_config():
        return {"configurado": bool(cfg("numero_hash") and cfg("pin_hash"))}

    @app.post("/auth/acceso/config")
    def set_config(request: Request, body: dict = Body(...)):
        if cfg("pin_hash"):
            raise HTTPException(409, "El código ya está creado y no se puede cambiar")
        ua = request.headers.get("user-agent", "")
        if not any(m in ua for m in ("Android", "iPhone", "iPad", "iPod")):
            raise HTTPException(403, "El código solo se crea desde el móvil")
        numero, pin = _num(body.get("numero", "")), str(body.get("pin", ""))
        if len(numero) < 9 or not (pin.isdigit() and len(pin) == 6):
            raise HTTPException(400, "Número de 9 cifras y código de 6 cifras")
        setcfg("numero_hash", _hash(numero))
        setcfg("pin_hash", _hash(pin))
        return {"ok": True}
