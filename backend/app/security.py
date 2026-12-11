import base64, hashlib, hmac, os, sys, time
from collections import defaultdict, deque

SECRET = os.environ.get("SECRET_KEY", "")
APP_USER = os.environ.get("APP_USER", "")
PASSWORD_HASH = os.environ.get("APP_PASSWORD_HASH", "")
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "true").lower() != "false"
COOKIE_NAME = "banco_session"
SESSION_SECONDS = 12 * 3600
PUBLIC = {"/health", "/auth/login", "/auth/2fa", "/callback"}


def check_config():
    if len(SECRET) < 32 or not APP_USER or not PASSWORD_HASH:
        sys.exit("Faltan SECRET_KEY, APP_USER o APP_PASSWORD_HASH: no arranco sin autenticación")


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s.encode())


def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt:{_b64(salt)}:{_b64(dk)}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt, dk = stored.split(":")
        calc = hashlib.scrypt(pw.encode(), salt=_unb64(salt), n=2**14, r=8, p=1, dklen=32)
        return hmac.compare_digest(calc, _unb64(dk))
    except Exception:
        return False


def make_token() -> str:
    exp = str(int(time.time()) + SESSION_SECONDS)
    sig = hmac.new(SECRET.encode(), exp.encode(), hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def valid_token(token) -> bool:
    if not token or "." not in token:
        return False
    exp, sig = token.split(".", 1)
    good = hmac.new(SECRET.encode(), exp.encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, good) and exp.isdigit() and int(exp) > time.time()


class Limiter:
    def __init__(self, limit: int, window: int):
        self.limit, self.window = limit, window
        self.hits: dict[str, deque] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.time()
        q = self.hits[key]
        while q and q[0] < now - self.window:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(now)
        return True


general = Limiter(300, 60)        # peticiones/minuto por IP
login_limiter = Limiter(8, 900)   # intentos de login / 15 min (global: es un solo usuario)
