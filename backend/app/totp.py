import base64, hashlib, hmac, struct, time

PATH = "/secrets/totp.env"
_last = {"c": 0}


def _load():
    cfg = {}
    try:
        with open(PATH) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    cfg[k.strip()] = v.strip()
    except OSError:
        return None
    return cfg if cfg.get("TOTP_SECRET") else None


def enabled():
    return _load() is not None


def _code(secret, counter):
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = h[-1] & 15
    return "%06d" % ((struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 10 ** 6)


def _verify(code):
    cfg = _load()
    if cfg is None:
        return True  # sin archivo = segundo factor desactivado
    code = (code or "").strip().replace(" ", "").replace("-", "")
    if code.isdigit() and len(code) == 6:
        now = int(time.time() // 30)
        for d in (-1, 0, 1):
            c = now + d
            if hmac.compare_digest(_code(cfg["TOTP_SECRET"], c), code) and c > _last["c"]:
                _last["c"] = c  # un código no se puede reutilizar
                return True
        return False
    rec = cfg.get("RECOVERY_HASH")
    if rec and code:
        return hmac.compare_digest(hashlib.sha256(code.lower().encode()).hexdigest(), rec)
    return False


def verify(code):
    ok = _verify(code)
    c = (code or "").strip()
    print("2FA verify:", "sin codigo" if not c else "codigo de %d caracteres" % len(c), "->", "OK" if ok else "RECHAZADO", flush=True)
    return ok
