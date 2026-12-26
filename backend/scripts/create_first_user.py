"""Script local para crear el primer usuario administrativo de BAQUIANO.

No contiene credenciales. Solicita email y contraseña de forma interactiva
(usando getpass para no mostrar la contraseña en pantalla ni en logs).
Requiere BAQUIANO_AUTH_ENABLED=true y BAQUIANO_AUTH_SECRET configurados.

Este script solo crea el PRIMER usuario. Si ya existen usuarios, se niega a ejecutarse.

Uso (PowerShell):
    $env:BAQUIANO_DB_PATH = "C:\ruta\a\baquiano.db"
    $env:BAQUIANO_AUTH_ENABLED = "true"
    $env:BAQUIANO_AUTH_SECRET = "secreto-de-almenos-16-caracteres"
    python backend/scripts/create_first_user.py

Uso (bash/sh):
    export BAQUIANO_DB_PATH="/ruta/a/baquiano.db"
    export BAQUIANO_AUTH_ENABLED="true"
    export BAQUIANO_AUTH_SECRET="secreto-de-almenos-16-caracteres"
    python backend/scripts/create_first_user.py
"""

from __future__ import annotations

import getpass
import os
import sys
import uuid
from pathlib import Path

# Asegurar que se puede importar el paquete app desde backend/
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.auth import hash_password, is_auth_enabled, validate_password_strength
from app.repository import ReportRepository


def main() -> int:
    if not is_auth_enabled():
        print("ERROR: BAQUIANO_AUTH_ENABLED no está activado.", file=sys.stderr)
        print("  Define BAQUIANO_AUTH_ENABLED=true antes de ejecutar este script.", file=sys.stderr)
        return 1

    secret = os.environ.get("BAQUIANO_AUTH_SECRET", "").strip()
    if not secret:
        print("ERROR: BAQUIANO_AUTH_SECRET no configurado.", file=sys.stderr)
        print("  Define BAQUIANO_AUTH_SECRET (al menos 16 caracteres, sin valores por defecto).", file=sys.stderr)
        return 1

    db_path = os.environ.get("BAQUIANO_DB_PATH")
    repo = ReportRepository(Path(db_path) if db_path else None)

    count = repo.user_count()
    if count > 0:
        print(f"Ya existen {count} usuario(s) en la base de datos.", file=sys.stderr)
        print("Este script solo crea el primer usuario administrativo.", file=sys.stderr)
        return 1

    email = input("Email del administrador: ").strip()
    if not email:
        print("ERROR: El email es obligatorio.", file=sys.stderr)
        return 1

    password = getpass.getpass("Contraseña del administrador: ")
    if not password:
        print("ERROR: La contraseña es obligatoria.", file=sys.stderr)
        return 1

    errors = validate_password_strength(password)
    if errors:
        print("ERROR: La contraseña no cumple los requisitos:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1

    confirm = getpass.getpass("Confirma la contraseña: ")
    if password != confirm:
        print("ERROR: Las contraseñas no coinciden.", file=sys.stderr)
        return 1

    # La contraseña se descarta de la memoria tras hashear; no se registra ni se almacena en texto plano.
    user_id = str(uuid.uuid4())
    password_hash = hash_password(password)
    password = None  # type: ignore[assignment]

    user = repo.create_user(
        user_id=user_id,
        email=email,
        password_hash=password_hash,
        role="admin",
        is_active=True,
    )

    print()
    print("Usuario administrativo creado correctamente.")
    print(f"  Email: {user.email}")
    print(f"  Rol:   {user.role}")
    print(f"  ID:    {user.id}")
    print()
    print("Para iniciar sesion:")
    print(f"  curl -X POST {os.environ.get('BAQUIANO_API_BASE', 'http://127.0.0.1:8000')}/auth/login \\")
    print(f'    -H "Content-Type: application/json" \\')
    print(f'    -d "{{\"email\": \"{user.email}\", \"password\": \"TU_CONTRASENA\"}}"')
    print()
    print("La contraseña no se almacena en texto plano ni se registra en logs.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
