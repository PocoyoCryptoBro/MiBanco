import json, os, secrets, time
from fastapi import Body, HTTPException, Request, Response
try:
    from . import security as sec
except ImportError:
    import security as sec
from webauthn import (generate_registration_options, verify_registration_response,
                      generate_authentication_options, verify_authentication_response, options_to_json)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, UserVerificationRequirement,
                                      ResidentKeyRequirement, PublicKeyCredentialDescriptor,
                                      AuthenticatorAttachment, AuthenticatorTransport)

RP_NAME = "Mi banco"
_chal = {}      # cid -> (tipo, challenge, caduca)
_fallos = []    # instantes de verificaciones fallidas


def _limpia():
    ahora = time.time()
    for k in [k for k, v in _chal.items() if v[2] < ahora]:
        _chal.pop(k, None)
    _fallos[:] = [t for t in _fallos if t > ahora - 900]


def _rp(request):
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    rp_id = os.environ.get("PASSKEY_RP_ID") or host.split(":")[0]
    origin = os.environ.get("PASSKEY_ORIGIN") or ("https://" + host)
    return rp_id, origin


def register(app, db):
    with db() as con:
        con.execute("CREATE TABLE IF NOT EXISTS passkeys("
                    "id INTEGER PRIMARY KEY AUTOINCREMENT, cred_id TEXT UNIQUE NOT NULL, "
                    "public_key TEXT NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, "
                    "name TEXT, created TEXT DEFAULT (datetime('now')))")
    sec.PUBLIC.update({"/auth/passkey/status", "/auth/passkey/login/options", "/auth/passkey/login/verify"})

    def _todas():
        with db() as con:
            return [dict(r) for r in con.execute("SELECT id,cred_id,public_key,sign_count,name,created FROM passkeys")]

    @app.get("/auth/passkey/status")
    def pk_status():
        return {"available": len(_todas()) > 0}

    @app.get("/auth/passkey/list")
    def pk_list():
        return [{"id": r["id"], "name": r["name"], "created": r["created"]} for r in _todas()]

    @app.delete("/auth/passkey/{pid}")
    def pk_delete(pid: int):
        with db() as con:
            con.execute("DELETE FROM passkeys WHERE id=?", (pid,))
        return {"ok": True}

    @app.post("/auth/passkey/register/options")
    def reg_options(request: Request):
        _limpia()
        ua = request.headers.get("user-agent", "")
        if not any(m in ua for m in ("Android", "iPhone", "iPad", "iPod")):
            raise HTTPException(403, "La huella solo se añade desde el móvil")
        rp_id, _ = _rp(request)
        opts = generate_registration_options(
            rp_id=rp_id, rp_name=RP_NAME, user_id=b"eric", user_name="eric", user_display_name="Eric",
            exclude_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(r["cred_id"])) for r in _todas()],
            authenticator_selection=AuthenticatorSelectionCriteria(
                authenticator_attachment=AuthenticatorAttachment.PLATFORM,
                resident_key=ResidentKeyRequirement.PREFERRED,
                user_verification=UserVerificationRequirement.REQUIRED))
        cid = secrets.token_urlsafe(16)
        _chal[cid] = ("reg", opts.challenge, time.time() + 300)
        return {"cid": cid, "options": json.loads(options_to_json(opts))}

    @app.post("/auth/passkey/register/verify")
    def reg_verify(request: Request, body: dict = Body(...)):
        _limpia()
        ent = _chal.pop(body.get("cid"), None)
        if not ent or ent[0] != "reg":
            raise HTTPException(400, "Desafío caducado")
        rp_id, origin = _rp(request)
        try:
            v = verify_registration_response(credential=body.get("credential"), expected_challenge=ent[1],
                                             expected_rp_id=rp_id, expected_origin=origin,
                                             require_user_verification=True)
        except Exception as e:
            print("passkey registro:", repr(e))
            raise HTTPException(400, "No se pudo verificar el dispositivo")
        nombre = (body.get("name") or "Dispositivo")[:40]
        with db() as con:
            con.execute("INSERT OR REPLACE INTO passkeys(cred_id,public_key,sign_count,name) VALUES(?,?,?,?)",
                        (bytes_to_base64url(v.credential_id), bytes_to_base64url(v.credential_public_key),
                         v.sign_count, nombre))
        return {"ok": True}

    @app.post("/auth/passkey/login/options")
    def login_options(request: Request):
        _limpia()
        filas = _todas()
        if not filas:
            raise HTTPException(404, "Sin huellas registradas")
        rp_id, _ = _rp(request)
        opts = generate_authentication_options(
            rp_id=rp_id,
            allow_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(r["cred_id"]),
                                                             transports=[AuthenticatorTransport.INTERNAL, AuthenticatorTransport.HYBRID]) for r in filas],
            user_verification=UserVerificationRequirement.REQUIRED)
        cid = secrets.token_urlsafe(16)
        _chal[cid] = ("login", opts.challenge, time.time() + 300)
        return {"cid": cid, "options": json.loads(options_to_json(opts))}

    @app.post("/auth/passkey/login/verify")
    def login_verify(request: Request, response: Response, body: dict = Body(...)):
        _limpia()
        if len(_fallos) >= 10:
            raise HTTPException(429, "Demasiados intentos, espera unos minutos")
        ent = _chal.pop(body.get("cid"), None)
        cred = body.get("credential") or {}
        fila = next((r for r in _todas() if r["cred_id"] == cred.get("id")), None)
        if not ent or ent[0] != "login" or not fila:
            _fallos.append(time.time())
            raise HTTPException(401, "No autorizado")
        rp_id, origin = _rp(request)
        try:
            v = verify_authentication_response(
                credential=cred, expected_challenge=ent[1], expected_rp_id=rp_id, expected_origin=origin,
                credential_public_key=base64url_to_bytes(fila["public_key"]),
                credential_current_sign_count=fila["sign_count"], require_user_verification=True)
        except Exception as e:
            print("passkey login:", repr(e))
            _fallos.append(time.time())
            raise HTTPException(401, "No autorizado")
        with db() as con:
            con.execute("UPDATE passkeys SET sign_count=? WHERE id=?", (v.new_sign_count, fila["id"]))
        response.set_cookie(sec.COOKIE_NAME, sec.make_token(), max_age=sec.SESSION_SECONDS,
                            httponly=True, secure=sec.COOKIE_SECURE, samesite="strict", path="/")
        print("passkey login: OK", fila["name"])
        return {"ok": True}
