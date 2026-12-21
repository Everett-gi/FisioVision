# FisioVision

Plataforma de estudos de Fisioterapia em que cada informação mostra a fonte e a página de onde saiu.

Fases 0 a 8 do [roadmap](docs/ROADMAP.md) prontas; a 9, auditoria e lançamento, começou. O que depende do dono está em [docs/LANCAMENTO.md](docs/LANCAMENTO.md). Funcionam hoje:

- laboratório 3D com ossos, músculos e articulações: 723 estruturas, 161 com nome em português citado;
- navegação pelas quatro regiões do corpo;
- acervo com as 21 fontes cadastradas e seus direitos de uso;
- banco SQLite cifrado, com backup automático conferido;
- contas: cadastro com confirmação por e-mail, login Google, aparelhos conectados, papéis, auditoria;
- privacidade: aviso versionado, exportação e exclusão de dados;
- conteúdo: você cadastra as fontes, envia os PDFs (guardados cifrados), o app extrai rascunhos de ficha com a página citada, e você confere e publica. Só o que foi publicado aparece para quem estuda;
- cartões: cada ficha publicada vira cartões de origem, inserção, ação e inervação, que você confere antes de irem ao ar. O aluno estuda com repetição espaçada (FSRS), vê a fonte de cada resposta e abre a estrutura no laboratório 3D;
- questões: você escreve questões de seis tipos ou gera rascunhos a partir das fichas, e monta simulados. O aluno faz prática rápida (correção na hora ou no fim, com tempo opcional), simulados, refaz as que errou e acompanha o desempenho. A prova interrompida continua de onde parou;
- leitura de PDF no app, para as fontes que você liberar com o motivo: busca, índice, destaques em quatro cores, marcadores e notas, que voltam no mesmo trecho em qualquer tela;
- vídeos com legenda, transcrição pesquisável, capítulos, velocidade, retomada de onde parou, favoritos e notas por momento;
- mapas mentais e linhas do tempo, em desenho e em lista, com o significado de cada ligação e a fonte de cada afirmação; mapa de inervação por região gerado das fichas;
- casos clínicos: a história aparece por etapas, quem estuda decide, e cada opção é comentada com a fonte e a página;
- protocolos de exercícios: fases, dose, progressão, critério para avançar e contraindicações, cada um com a página da diretriz, e alerta quando a evidência é limitada;
- revisão registrada: caso e protocolo só vão ao ar depois que você confere cada página citada. Fica guardado quem conferiu, quando e com quais páginas.

As telas de casos e protocolos estão prontas, mas vazias: o conteúdo depende dos PDFs das diretrizes e de relatos de caso publicados.

O FisioVision é material de estudo. Não serve para diagnosticar nem para prescrever exercício a uma pessoa real.

## Rodar no computador

Precisa de JDK 25 e Node 24. O Gradle baixa sozinho.

```powershell
node tools/anatomia/baixar-modelos.mjs
```

```powershell
cd backend; .\gradlew.bat bootRun --args=--spring.profiles.active=dev
```

Em outro terminal:

```powershell
cd frontend; npm install; npm run dev
```

Abra http://localhost:5173. O perfil `dev` usa uma chave de banco pública, que o perfil `prod` recusa.

No perfil `dev` existem `aluno@exemplo.test` e `admin@exemplo.test`, com a senha que está em `backend/src/main/resources/application.yml`. E-mails não saem da máquina: viram arquivos em `data/correio/`.

## Rodar com Docker

```powershell
Copy-Item .env.example .env
```

Gere a chave com `openssl rand -hex 32`, ponha em `FISIOVISION_DB_KEY` no `.env` e suba:

```powershell
docker compose up --build --wait
```

Abra https://localhost. O certificado local é do próprio Caddy, então o navegador avisa. Para abrir cadastro, configurar e-mail, Google e o primeiro administrador: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Testar

```powershell
cd backend; .\gradlew.bat check
```

```powershell
cd frontend; npm run lint; npm test; npm run build
```

```powershell
cd frontend; npx playwright install chromium; npm run e2e
```

Os testes de navegador usam banco, arquivos e portas próprios (`data/e2e/`, 8081 e 4174): não mexem no conteúdo do perfil `dev`.

Ensaio de operação com o servidor de verdade: leva um banco de teste do computador para produção, perde tudo, restaura e mede a resposta com alunos simulados. Precisa do JDK 25 (`JAVA` aponta para ele, se não for o padrão):

```powershell
cd backend; .\gradlew.bat bootJar; cd ..; node tools/ensaio/ensaio.mjs --alunos 50,200
```

Mudou a API? `.\gradlew.bat test -DupdateContract=true` regrava `frontend/openapi.json`, e `npm run api` regrava os tipos. O CI falha se um dos dois ficar para trás.

Com os PDFs em `Fontes/`, dá para conferir a extração e os cartões com os arquivos reais, num banco temporário (nada vai para o repositório):

```powershell
cd backend; .\gradlew.bat test --tests '*RealSourcesCheck' -Dfontes=../Fontes
```

O agendador é comparado com a implementação de referência do FSRS. Para gerar a bateria de novo (precisa de `uv`):

```powershell
uv run --no-project --with fsrs==6.3.4 python tools/fsrs/gerar_vetores.py
```

## Pastas

| Pasta | O que tem |
|---|---|
| `backend/` | Kotlin, Spring Boot, jOOQ, Flyway |
| `frontend/` | React, Vite, three.js |
| `content/` | Taxonomia, fontes e catálogo 3D. É dado: muda sem mexer em código |
| `tools/anatomia/` | Monta o catálogo 3D e procura os termos nas fontes |
| `deploy/` | Caddy, instalador do servidor e cópia de segurança |
| `tools/ensaio/` | Ensaio de mudança de servidor, restauração e carga |
| `tools/senhas/` | Gera a lista de senhas vazadas que o cadastro recusa |
| `tools/asvs/` | Monta o relatório de segurança a partir da norma da OWASP |
| `tools/fsrs/` | Gera a bateria que compara o agendador com a referência do FSRS |
| `deploy/` | Caddy: HTTPS, cabeçalhos de segurança, arquivos do site |
| `docs/` | Análise, arquitetura, design, segurança, LGPD, governança, operação e decisões (`adr/`) |
| `Fontes/` | Material de estudo. Fica só na sua máquina, fora do git |

## Licenças de terceiros

Os modelos 3D vêm do [Anatomed](https://github.com/pitfa19/anatomed-mcp), derivado de Z-Anatomy e BodyParts3D, sob CC BY-SA 4.0. O catálogo derivado deles segue a mesma licença: [content/anatomia/LICENCA.md](content/anatomia/LICENCA.md). O código deste repositório ainda não tem licença definida.
