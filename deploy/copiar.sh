#!/usr/bin/env bash
# Junta num arquivo só o backup mais novo do banco e os PDFs e vídeos, para você baixar para o seu computador.
# Um não serve sem o outro: a chave dos arquivos fica dentro do banco. Restaurar: docs/OPERATIONS.md.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
destino="$HOME/copia-fisiovision-$(date +%Y-%m-%d).tar"
# A cópia fica no nome de quem rodou, não do root: é essa conta que baixa por SSH.
# shellcheck disable=SC2024
sudo docker compose exec -T api bash -c '
  cd /data
  banco=$(ls backups/fisiovision-*.db | tail -n 1)
  mkdir -p media/fontes
  tar --create --file - "$banco" media/fontes
' > "$destino"
tar --list --file "$destino" > /dev/null
echo "Cópia pronta: $destino"
