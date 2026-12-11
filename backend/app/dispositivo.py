import hashlib
import secrets
import time
from fastapi import Body, HTTPException, Request

try:
    from . import security as sec
    from . import acceso
except ImportError:
    import security as sec
    import acceso


def register(app, db):
    with db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS dispositivos(id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT UNIQUE, nombre TEXT, creado REAL)")
    sec.PUBLIC.update({"/auth/dispositivo/entrar"})
    fallos = []

    @app.post("/auth/dispositivo/registrar")
    def registrar(request: Request, body: dict = Body(default={})):
        if not acceso._movil(request):
            raise HTTPException(403, "Solo desde el móvil")
        tok = secrets.token_urlsafe(32)
        h = hashlib.sha256(tok.encode()).hexdigest()
        with db() as con:
            con.execute("INSERT INTO dispositivos(hash,nombre,creado) VALUES(?,?,?)",
                        (h, str(body.get("nombre") or "Móvil")[:40], time.time()))
        return {"token": tok}

    @app.post("/auth/dispositivo/entrar")
    def entrar(request: Request, body: dict = Body(...)):
        now = time.time()
        fallos[:] = [t for t in fallos if t > now - 900]
        if len(fallos) >= 10:
            raise HTTPException(429, "Demasiados intentos")
        h = hashlib.sha256(str(body.get("token", "")).encode()).hexdigest()
        with db() as con:
            r = con.execute("SELECT id FROM dispositivos WHERE hash=?", (h,)).fetchone()
        if not r:
            fallos.append(now)
            raise HTTPException(401, "Dispositivo no reconocido")
        rid, poll, code = acceso._nuevo("codigo", acceso._info(request))
        acceso._req[rid]["state"] = "approved"
        return {"rid": rid, "poll": poll}
