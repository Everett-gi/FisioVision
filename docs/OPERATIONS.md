# Operação

## O que é cifrado

| Dado | Onde | Como |
|---|---|---|
| Banco, WAL e backups | disco | AES-256, formato SQLCipher 4, chave de 256 bits |
| Tráfego público | rede | TLS 1.3, sem versões anteriores |
| Modelos 3D | dentro da imagem da API | em claro. São públicos |
| Tráfego entre Caddy e API | rede interna do Docker | em claro, no mesmo host |
| Senhas | banco | Argon2id, sem volta |
| Tokens de sessão e links de e-mail | banco | só o hash SHA-256 |

## A chave

`FISIOVISION_DB_KEY` abre o banco e todos os backups. Guarde uma cópia em cofre de senhas, longe do servidor. Sem ela os dados estão perdidos, inclusive os backups.

### Trocar a chave

1. Gere a nova: `openssl rand -hex 32`.
2. No `.env`, ponha a atual em `FISIOVISION_DB_PREVIOUS_KEY` e a nova em `FISIOVISION_DB_KEY`.
3. `docker compose up --detach --wait api`. Ao iniciar, a API guarda uma cópia com a chave antiga em `/data/backups/antes-da-troca-de-chave-*.db` e troca a chave.
4. Confira o log ("Chave do banco trocada") e apague `FISIOVISION_DB_PREVIOUS_KEY`.

Os backups antigos continuam com a chave antiga. Guarde-a até eles vencerem (14 dias).

## Primeira configuração

| Variável | Para quê | Sem ela |
|---|---|---|
| `FISIOVISION_ADMIN_EMAIL` | Quem confirmar este e-mail vira administrador | Ninguém administra |
| `FISIOVISION_PRIVACY_CONTROLLER` e `_CONTACT` | Aviso de privacidade | Cadastro fechado |
| `FISIOVISION_SMTP_*` e `FISIOVISION_MAIL_FROM` | Confirmação de e-mail e senha esquecida | Cadastro com senha fechado |
| `FISIOVISION_GOOGLE_CLIENT_ID` e `_SECRET` | Entrar com Google | Botão do Google some |

O Google pede o endereço de retorno `https://seu.dominio/api/v1/auth/oauth2/callback/google`.

## Subir em servidor

1. Aponte o domínio para o servidor e libere as portas 80 e 443.
2. Preencha `.env` com a chave e `FISIOVISION_SITE=seu.dominio`.
3. `docker compose up --build --detach --wait`

O Caddy emite e renova o certificado.

Nunca suba duas réplicas da API no mesmo volume ([ADR-0002](adr/0002-sqlite.md)).

## Backup

Todo dia às 3h UTC a API grava `/data/backups/fisiovision-<data>.db` sem parar o serviço, abre a cópia, confere integridade e chaves estrangeiras, e só então dá o nome final. Guarda os 14 mais novos.

O backup do banco **não leva os PDFs e vídeos**: eles são arquivos à parte, em `/data/media/fontes`. A chave que os abre está dentro do banco, então um não serve sem o outro. Copie os dois, nesta ordem, para outro computador ou serviço. Se o disco morrer, tudo que está no volume morre junto.

```powershell
docker compose cp api:/data/backups ./copia/backups
```

```powershell
docker compose cp api:/data/media/fontes ./copia/fontes
```

O banco sai cifrado com `FISIOVISION_DB_KEY` e os arquivos, com a chave que está no banco: a cópia pode ficar em lugar menos protegido, desde que a chave não vá junto.

`FISIOVISION_BACKUP_CRON` muda o horário (formato do Spring, com segundos). Metas assumidas, a confirmar: perder no máximo 24 horas de dados e voltar em até 1 hora.

## Restaurar

De uma cópia guardada fora do servidor (troque `ARQUIVO`):

```bash
docker compose stop api
docker compose run --rm --no-deps --entrypoint bash api -c 'rm -rf /data/db/* /data/media/fontes'
docker compose cp ./copia/backups/ARQUIVO.db api:/data/db/fisiovision.db
docker compose cp ./copia/fontes api:/data/media/fontes
docker compose up --detach --wait
```

Só o banco, de um backup que ainda está no volume:

```bash
docker compose stop api
docker compose run --rm --no-deps --entrypoint bash api -c \
  'rm -f /data/db/*-wal /data/db/*-shm && cp /data/backups/ARQUIVO.db /data/db/fisiovision.db'
docker compose up --detach --wait api
```

Apagar `-wal` e `-shm` é obrigatório: eles pertencem ao banco antigo e corrompem o restaurado. O último comando também acerta o dono dos arquivos copiados.

O CI faz o primeiro caminho a cada mudança. `tools/ensaio/ensaio.mjs` faz o mesmo com conta, conteúdo e PDF de teste, e confere que tudo voltou:

```powershell
cd backend; .\gradlew.bat bootJar; cd ..; node tools/ensaio/ensaio.mjs
```

Ele precisa do JDK 25: se o `java` do computador for outro, aponte a variável `JAVA` para o certo.

## Levar o conteúdo do computador para o servidor

Dá para escrever e conferir o conteúdo no seu computador (perfil `dev`) e levar tudo para o servidor: fontes, PDFs, fichas, cartões, questões, casos e protocolos, com as revisões registradas. Os testes automáticos usam outro banco (`data/e2e/`), então não sujam o seu.

1. Pare o servidor do computador.
2. No servidor, preencha o `.env` com a chave nova em `FISIOVISION_DB_KEY` e suba uma vez, vazio: `docker compose up --build --detach --wait`.
3. Ponha a chave pública do perfil `dev` (está em `application.yml`) em `FISIOVISION_DB_PREVIOUS_KEY` e troque o banco vazio pelo seu. São os três arquivos do banco, se os três existirem:

```bash
docker compose stop api
docker compose run --rm --no-deps --entrypoint bash api -c 'rm -rf /data/db/* /data/media/fontes'
docker compose cp data/db/dev.db api:/data/db/fisiovision.db
docker compose cp data/db/dev.db-wal api:/data/db/fisiovision.db-wal
docker compose cp data/db/dev.db-shm api:/data/db/fisiovision.db-shm
docker compose cp data/media/fontes api:/data/media/fontes
docker compose up --detach --wait
```

4. Confira no log "Chave do banco trocada" e "Conta de teste do ambiente de desenvolvimento bloqueada". Apague `FISIOVISION_DB_PREVIOUS_KEY` do `.env`.
5. Crie sua conta com o e-mail de `FISIOVISION_ADMIN_EMAIL`. As contas `admin@exemplo.test` e `aluno@exemplo.test` ficam bloqueadas: a senha delas é pública.
6. Apague a cópia em `/data/backups/antes-da-troca-de-chave-*.db`: ela ainda abre com a chave pública.

## Quanto servidor precisa

Medido em 21/12/2026 com `tools/ensaio/ensaio.mjs`, num notebook, com o servidor preso a 2 núcleos e 512 MB para o Java, sem o Caddy na frente. Cada aluno simulado pede um cartão, pensa de 2 a 5 segundos, responde, e de vez em quando abre o painel. 240 cartões publicados.

| Alunos ao mesmo tempo | Pedidos por segundo | Próximo cartão, 95% até | Responder, 95% até | Painel, 95% até | Erros |
|---|---|---|---|---|---|
| 200 | 129 | 66 ms | 63 ms | 102 ms | nenhum |
| 500 | 230 | 2,2 s | 1,9 s | 2,4 s | nenhum |

Com 200 pessoas estudando no mesmo instante, sobra folga. Com 500, o processador chega ao limite: tudo funciona, devagar. "Ao mesmo tempo" é bem menos que o total de alunos: uma turma inteira raramente estuda no mesmo minuto.

O processo ocupou cerca de 500 MB. O envio de um PDF ou vídeo de 100 MB usa memória temporária, até 512 MB. Por isso, 2 núcleos e 4 GB. Servidor alugado costuma ter núcleo mais lento que o do notebook: repita o ensaio nele antes de abrir.

Se um dia precisar de mais, o primeiro ganho é guardar em memória a lista de cartões publicados, que hoje é montada a cada pedido.

## Voltar versão

Imagens publicadas têm tag. Ponha a anterior em `FISIOVISION_VERSION` e rode `docker compose up --detach --no-build --wait`. Se a versão nova aplicou migration, restaure também o backup de antes dela.

## Saúde e logs

- `/actuator/health/liveness` e `/readiness`, só dentro da rede do Docker.
- Logs em JSON (ECS) na saída padrão.
