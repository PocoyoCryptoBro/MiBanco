import base64
import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from fastapi import Body, HTTPException
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

try:
    from . import acceso
except ImportError:
    import acceso

_cache = {"tok": None, "exp": 0}


def _b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=")


def _access(sa):
    if _cache["tok"] and time.time() < _cache["exp"]:
        return _cache["tok"]
    now = int(time.time())
    h = _b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    c = _b64(json.dumps({
        "iss": sa["client_email"],
        "scope": "https://www.googleapis.com/auth/firebase.messaging",
        "aud": "https://oauth2.googleapis.com/token",
        "iat": now, "exp": now + 3600,
    }).encode())
    key = serialization.load_pem_private_key(sa["private_key"].encode(), None)
    sig = key.sign(h + b"." + c, padding.PKCS1v15(), hashes.SHA256())
    jwt = (h + b"." + c + b"." + _b64(sig)).decode()
    data = urllib.parse.urlencode({
        "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
        "assertion": jwt,
    }).encode()
    r = urllib.request.urlopen(urllib.request.Request("https://oauth2.googleapis.com/token", data=data), timeout=10)
    _cache["tok"] = json.load(r)["access_token"]
    _cache["exp"] = time.time() + 3000
    return _cache["tok"]


def register(app, db):
    import os
    with db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, creado INTEGER)")
        con.commit()
        ruta = con.execute("PRAGMA database_list").fetchone()[2]
    fcm = os.path.join(os.path.dirname(ruta), "fcm.json")

    def enviar(titulo, cuerpo):
        try:
            sa = json.load(open(fcm))
            acc = _access(sa)
        except Exception as e:
            print("push: sin credenciales", e, flush=True)
            return 0
        with db() as con:
            toks = [r[0] for r in con.execute("SELECT token FROM push_tokens").fetchall()]
        ok = 0
        for t in toks:
            msg = {"message": {"token": t, "notification": {"title": titulo, "body": cuerpo},
                               "data": {"tipo": "login"}, "android": {"priority": "HIGH"}}}
            req = urllib.request.Request(
                "https://fcm.googleapis.com/v1/projects/%s/messages:send" % sa["project_id"],
                data=json.dumps(msg).encode(),
                headers={"Authorization": "Bearer " + acc, "Content-Type": "application/json"})
            try:
                urllib.request.urlopen(req, timeout=10)
                ok += 1
            except urllib.error.HTTPError as e:
                if e.code in (400, 404):
                    with db() as con:
                        con.execute("DELETE FROM push_tokens WHERE token=?", (t,))
                        con.commit()
                print("push: error", e.code, flush=True)
            except Exception as e:
                print("push: error", e, flush=True)
        return ok

    app.state.push_enviar = enviar

    def vigilar():
        vistos = set()
        while True:
            try:
                for rid, r in list(acceso._req.items()):
                    if rid in vistos or not isinstance(r, dict):
                        continue
                    if r.get("state") == "pending" and r.get("visible", True):
                        vistos.add(rid)
                        info = r.get("info") or {}
                        if isinstance(info, dict) and (info.get("dev") or info.get("ip")):
                            cuerpo = "Inicio de sesion desde %s (%s). Toca para aprobar." % (info.get("dev", "un PC"), info.get("ip", ""))
                        else:
                            cuerpo = "Alguien intenta entrar desde un PC. Toca para aprobar."
                        enviar("Aprobar inicio de sesion", cuerpo)
                vistos &= set(acceso._req.keys())
            except Exception as e:
                print("push: vigilar", e, flush=True)
            time.sleep(1.5)

    threading.Thread(target=vigilar, daemon=True).start()

    @app.post("/auth/push/registrar")
    def push_registrar(body: dict = Body(...)):
        t = str((body or {}).get("token", "")).strip()
        if len(t) < 20:
            raise HTTPException(400, "token")
        with db() as con:
            con.execute("INSERT OR REPLACE INTO push_tokens(token, creado) VALUES(?, ?)", (t, int(time.time())))
            con.commit()
        return {"ok": True}

    @app.post("/auth/push/prueba")
    def push_prueba():
        return {"enviados": enviar("Mi banco", "Notificacion de prueba")}
