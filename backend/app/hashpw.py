import sys
from .security import hash_password

pw = sys.stdin.read().rstrip("\n")
if len(pw) < 10:
    sys.exit("La contraseña debe tener al menos 10 caracteres")
print(hash_password(pw))
