"""Gera a lista de senhas vazadas que o cadastro recusa.

Origem: "100k-most-used-passwords-NCSC.txt", as 100 mil senhas mais usadas em vazamentos, publicada pelo
centro de segurança digital do Reino Unido (NCSC) a partir do Have I Been Pwned e guardada no SecLists (MIT):
https://github.com/danielmiessler/SecLists/tree/master/Passwords/Common-Credentials

Só entram as que passam na regra de tamanho do app. Guarda os 8 primeiros bytes do SHA-256 de cada uma, em
minúsculas: a lista tem palavrão, e o app só precisa saber se a senha está nela.

Uso: python tools/senhas/gerar_vazadas.py CAMINHO/100k-most-used-passwords-NCSC.txt
"""

import hashlib
import sys
from pathlib import Path

MIN_LENGTH = 10  # igual a Passwords.MIN_LENGTH
TARGET = Path(__file__).parents[2] / "backend/src/main/resources/senhas-vazadas.txt"

lines = Path(sys.argv[1]).read_text(encoding="utf-8", errors="replace").splitlines()
words = {line.lower() for line in lines if len(line) >= MIN_LENGTH}
hashes = sorted(hashlib.sha256(word.encode()).hexdigest()[:16] for word in words)
header = [
    "# Senhas mais usadas em vazamentos (NCSC / Have I Been Pwned, via SecLists, licença MIT).",
    "# Cada linha: 8 primeiros bytes do SHA-256 da senha em minúsculas. Gerado por tools/senhas/gerar_vazadas.py.",
]
TARGET.write_text("\n".join(header + hashes) + "\n", encoding="utf-8", newline="\n")
print(f"{len(hashes)} senhas em {TARGET}")
