# Operação

## O que é cifrado

| Dado | Onde | Como |
|---|---|---|
| Banco, WAL e backups | disco | AES-256, formato SQLCipher 4, chave de 256 bits |
| Tráfego público | rede | TLS 1.3, sem versões anteriores |
| Modelos 3D | disco | em claro. São públicos |
| Tráfego entre Caddy e API | rede interna do Docker | em claro, no mesmo host |

## A chave

`FISIOVISION_DB_KEY` abre o banco e todos os backups. Guarde uma cópia em cofre de senhas, longe do servidor. Sem ela os dados estão perdidos, inclusive os backups. Troca de chave ainda não tem procedimento pronto; entra na fase 2, antes de existir dado pessoal.

## Subir em servidor

1. Aponte o domínio para o servidor e libere as portas 80 e 443.
2. Preencha `.env` com a chave e `FISIOVISION_SITE=seu.dominio`.
3. `docker compose up --build --detach --wait`

O Caddy emite e renova o certificado.

Nunca suba duas réplicas da API no mesmo volume ([ADR-0002](adr/0002-sqlite.md)).

## Backup

Todo dia às 3h UTC a API grava `/data/backups/fisiovision-<data>.db` sem parar o serviço, abre a cópia, confere integridade e chaves estrangeiras, e só então dá o nome final. Guarda os 14 mais novos.

Os backups ficam no mesmo volume do banco. Se o disco morrer, morrem juntos. Copie a pasta para outro lugar:

```powershell
docker compose cp api:/data/backups ./backups
```

Metas assumidas, a confirmar: perder no máximo 24 horas de dados e voltar em até 1 hora.

## Restaurar

```bash
docker compose stop api
docker compose run --rm --no-deps --entrypoint bash api -c \
  'rm -f /data/db/*-wal /data/db/*-shm && cp /data/backups/ARQUIVO.db /data/db/fisiovision.db'
docker compose up --detach --wait api
```

Apagar `-wal` e `-shm` é obrigatório: eles pertencem ao banco antigo e corrompem o restaurado.

## Voltar versão

Imagens publicadas têm tag. Ponha a anterior em `FISIOVISION_VERSION` e rode `docker compose up --detach --no-build --wait`. Se a versão nova aplicou migration, restaure também o backup de antes dela.

## Saúde e logs

- `/actuator/health/liveness` e `/readiness`, só dentro da rede do Docker.
- Logs em JSON (ECS) na saída padrão.
