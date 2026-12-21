#!/usr/bin/env bash
# Põe o FisioVision no ar num Ubuntu 24.04 novo, em Intel/AMD ou ARM. O passo a passo está em docs/INSTALACAO.md.
#
#   git clone https://github.com/Everett-gi/FisioVision.git
#   cd FisioVision && bash deploy/instalar.sh
#
# Pode rodar de novo: só pergunta o que falta no .env e reconstrói com o código atual. Não apaga nada.
set -euo pipefail
cd "$(dirname "$0")/.."

aviso() { printf '\n== %s\n' "$*"; }

memoria=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo)

aviso "Docker"
if ! docker compose version > /dev/null 2>&1; then
  sudo apt-get update --quiet
  sudo apt-get install --yes --quiet docker.io docker-buildx docker-compose-v2
fi
sudo docker compose version

# Máquina pequena trava sem memória de reserva, principalmente ao construir.
if [ "$memoria" -lt 6000 ] && [ -z "$(swapon --noheadings --show)" ]; then
  aviso "Memória de reserva em disco (2 GB)"
  sudo fallocate --length 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile > /dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab > /dev/null
fi

# O Ubuntu da Oracle vem com uma regra que recusa tudo, menos o SSH. A lista de acesso da nuvem é outra, no painel.
if sudo iptables -C INPUT -j REJECT --reject-with icmp-host-prohibited 2> /dev/null; then
  aviso "Portas 80 e 443 no firewall do servidor"
  for regra in "tcp 80" "tcp 443" "udp 443"; do
    read -r protocolo porta <<< "$regra"
    sudo iptables -C INPUT -p "$protocolo" --dport "$porta" -j ACCEPT 2> /dev/null ||
      sudo iptables -I INPUT -p "$protocolo" --dport "$porta" -j ACCEPT
  done
  if command -v netfilter-persistent > /dev/null; then sudo netfilter-persistent save; fi
fi

aviso "Configuração (.env)"
umask 077
if [ ! -f .env ]; then
  sed 's/^FISIOVISION_SITE=.*/FISIOVISION_SITE=/' .env.example > .env
fi
chmod 600 .env

valor() { sed -n "s/^$1=//p" .env | tail -n 1; }

grava() {
  case $2 in *\'*) echo "Não use aspa simples neste campo."; return 1 ;; esac
  { grep -v "^$1=" .env || true; printf "%s='%s'\n" "$1" "$2"; } > .env.novo
  mv .env.novo .env
}

# pergunta NOME "texto" [segredo]
pergunta() {
  [ -z "$(valor "$1")" ] || return 0
  local resposta=""
  if [ "${3:-}" = segredo ]; then
    read -rsp "$2: " resposta || true
    echo
  else
    read -rp "$2: " resposta || true
  fi
  [ -z "$resposta" ] || grava "$1" "$resposta" || pergunta "$@"
}

echo "Enter sozinho pula a pergunta. Rode este programa de novo para responder depois."
pergunta FISIOVISION_SITE "Endereço do site, sem https (ex.: seudominio.com.br)"
pergunta FISIOVISION_ADMIN_EMAIL "E-mail da sua conta de administração"
pergunta FISIOVISION_PRIVACY_CONTROLLER "Nome de quem responde pelos dados (aparece no aviso de privacidade)"
pergunta FISIOVISION_PRIVACY_CONTACT "E-mail de contato sobre privacidade (aparece no aviso)"
pergunta FISIOVISION_SMTP_HOST "Servidor de e-mail (Brevo: smtp-relay.brevo.com)"
if [ -n "$(valor FISIOVISION_SMTP_HOST)" ]; then
  pergunta FISIOVISION_SMTP_USER "Login SMTP"
  pergunta FISIOVISION_SMTP_PASSWORD "Chave SMTP (não aparece enquanto você cola)" segredo
  pergunta FISIOVISION_MAIL_FROM "Remetente (ex.: nao-responda@seudominio.com.br)"
fi
pergunta FISIOVISION_GOOGLE_CLIENT_ID "ID do cliente Google"
if [ -n "$(valor FISIOVISION_GOOGLE_CLIENT_ID)" ]; then
  pergunta FISIOVISION_GOOGLE_CLIENT_SECRET "Chave secreta do cliente Google (não aparece)" segredo
fi
[ -n "$(valor FISIOVISION_SITE)" ] || grava FISIOVISION_SITE localhost

if [ -z "$(valor FISIOVISION_DB_KEY)" ]; then
  grava FISIOVISION_DB_KEY "$(openssl rand -hex 32)"
  aviso "GUARDE ESTA CHAVE num gerenciador de senhas. Sem ela, ninguém abre o banco nem os backups:"
  valor FISIOVISION_DB_KEY | tr -d "'"
  read -rp "Guardou? Aperte Enter para seguir. " _ || true
fi

if [ "$memoria" -lt 2000 ] && [ -z "$(valor FISIOVISION_JAVA_OPCOES)" ]; then
  grava FISIOVISION_JAVA_OPCOES "-Xmx256m -XX:+UseSerialGC"
fi

if [ -n "$(valor FISIOVISION_VERSION)" ]; then
  aviso "Baixando a versão $(valor FISIOVISION_VERSION) pronta"
  sudo docker compose pull
  sudo docker compose up --no-build --detach --wait --wait-timeout 600
elif [ "$memoria" -lt 2000 ]; then
  echo "Esta máquina tem pouca memória para construir o app. Ponha FISIOVISION_VERSION no .env, com uma versão"
  echo "publicada, e rode de novo (docs/INSTALACAO.md, \"Máquina de 1 GB\")."
  exit 1
else
  aviso "Construindo e subindo. Na primeira vez leva de 5 a 20 minutos"
  sudo docker compose up --build --detach --wait --wait-timeout 600
fi

aviso "No ar: https://$(valor FISIOVISION_SITE | tr -d "'")"
