# Arquitetura

Monólito modular em Kotlin com Spring Boot, um arquivo SQLite cifrado e um frontend separado que só conversa pela API.

```mermaid
flowchart LR
  navegador -->|HTTPS, TLS 1.3| caddy[Caddy: site e proxy]
  caddy -->|/api| api[Spring Boot]
  api --> db[(SQLite cifrado)]
  api --> midia[/PDFs e vídeos cifrados/]
  api -->|todo dia, 3h UTC| backup[/backups cifrados/]
  content[content: textos, catálogo e modelos 3D] -->|ao iniciar| api
```

## Módulos do backend

Cada pacote direto de `br.com.fisiovision` é um módulo. O teste `ModularityTest` (Spring Modulith) quebra o build se um módulo entrar no interior do outro ou se surgir ciclo.

| Módulo | Cuida de | Estado |
|---|---|---|
| `platform` | Banco, backup, segurança HTTP, erros. Aberto aos demais | pronto |
| `content` | Fontes, PDFs cifrados, fichas e suas versões, cartões, banco de questões, simulados, vídeos, mapas e linhas do tempo, casos clínicos e protocolos com a revisão registrada | pronto |
| `anatomy` | Modelos, conceitos e estruturas 3D | pronto |
| `identity` | Contas, sessões, papéis, login Google, LGPD | pronto |
| `audit` | Trilha de auditoria | pronto |
| `study` | Progresso de cada pessoa, agendamento (FSRS), respostas, estatísticas | pronto |
| `assessment` | Tentativas de questionário, correção, desempenho | pronto |
| `library` | Leitura de PDF, destaques e marcadores, vídeos, progresso e notas | pronto |
| `clinical` | Percurso de cada pessoa nos casos clínicos e fases de protocolo estudadas | pronto |

Dentro do módulo, um controller fino chama uma classe de consulta ou caso de uso, que usa jOOQ direto. Regra com lógica de verdade (agendamento, correção de prova) vai para classe Kotlin pura, sem Spring. Não há camada de repositório só por cerimônia.

## Dados

- `taxonomy_node`: árvore de assuntos. As quatro regiões são fixas por gatilho no banco; o que vem abaixo é editável.
- `source` e `source_file`: a obra e cada versão do arquivo, identificada por SHA-256.
- `anatomy_concept`: o que se estuda ("Deltoide"). É nele que cartões, questões e casos vão se apoiar.
- `anatomy_other_name`, `anatomy_concept_area`: outros nomes, para a busca, e as oito áreas do laboratório em que a estrutura aparece.
- `anatomy_landmark`: acidente ósseo, com o ponto no modelo quando ele marca.
- `anatomy_attachment`: ponto em que um músculo se prende num osso.
- `anatomy_structure`: cada malha de um conceito no modelo, com lado. O nome do nó no arquivo é o id dela.
- `anatomy_model`: o arquivo GLB e a versão leve, com hash e fonte.
- `user_account`, `user_role`, `role_permission`: conta e permissões. Hoje há dois papéis, Aluno e Admin (ADR-0008); papel novo é só linha no banco.
- `source_page`: texto de cada página dos PDFs enviados, para conferir as fichas. O PDF fica fora do banco, cifrado em `media/fontes/` com a chave guardada em `app_secret`.
- `content_item`, `content_version`, `content_reference`: a ficha, cada versão dela e a fonte e página de cada campo. Gatilhos impedem mudar o texto de versão que já saiu de rascunho.
- `user_session` e `refresh_token`: uma sessão por aparelho; o token guarda só o hash.
- `audit_event`: sem chave estrangeira, para sobreviver à exclusão da conta sem apontar para ninguém.
- `flashcard`: um cartão por campo de ficha (origem, inserção, ação, inervação). Não guarda texto: a pergunta é um modelo no código e a resposta é o campo da ficha publicada. `content_revision` sobe quando o dono marca uma edição como mudança de conteúdo.
- `card_review`: uma linha por resposta, imutável (gatilho). Guarda o sorteio, a configuração usada e o estado depois, para o progresso poder ser recalculado.
- `card_progress`: estado atual de cada cartão para cada pessoa; é resumo do histórico.
- `srs_parameters`: configuração do agendador. Linha usada não muda; parâmetro novo é linha nova.
- `study_settings`: limites diários de cada pessoa.
- `question`, `question_version`, `question_reference`: a questão, cada versão (texto e gabarito em JSON) e a fonte e página. Versão fora de rascunho não muda (gatilho). Questão gerada de ficha guarda a estrutura e o campo de onde veio.
- `quiz`, `quiz_question`: simulado do dono, lista fixa de questões.
- `source.reading`: leitura do PDF no app, fechada por padrão; liberar exige o motivo (gatilho).
- `pdf_mark`: destaque (citação, contexto e posição no texto da página) ou marcador de página, de uma pessoa, num arquivo.
- `video`, `video_track`, `video_chapter`: o vídeo do dono, as legendas em WebVTT e os capítulos. O arquivo fica cifrado no cofre.
- `diagram`, `diagram_version`: mapa mental ou linha do tempo, com versões; nós, ligações (com o significado) e eventos ficam no JSON da versão, com fonte e página. O mapa gerado das fichas guarda a chave da região.
- `clinical_item`, `clinical_version`: caso clínico ou protocolo, com versões; etapas, decisões, fases, exercícios e a citação de cada afirmação ficam no JSON da versão.
- `clinical_review`: quem conferiu a versão, quando e com quais páginas. Gatilhos: mudar o rascunho apaga a revisão, publicar sem ela é recusado, e a de versão publicada não muda.
- `case_run`, `case_answer`: percurso de uma pessoa num caso, preso à versão, e a decisão de cada etapa (imutável, por gatilho).
- `protocol_progress`: fases de protocolo que a pessoa marcou como estudadas, e em que versão.
- `video_progress`, `video_note`: onde cada pessoa parou, favoritos e notas por momento.
- `quiz_attempt`, `attempt_question`: a tentativa de uma pessoa. Cada questão aponta para a versão mostrada e guarda a ordem das alternativas. Finalizada, nada muda (gatilho): finalizar de novo não mexe na nota.

Toda tabela com dado de uma pessoa referencia `user_account` com `ON DELETE CASCADE` e é exportada por um `PersonalData` do módulo dono. Um teste confere as duas coisas.

Nome em português sem fonte, página e estado editorial é recusado por `CHECK` no banco. Nenhum código consegue burlar.

O schema só muda por migration em `backend/src/main/resources/db/migration`. O build aplica as migrations num SQLite temporário e gera as classes jOOQ dele, então consulta que não bate com o schema não compila.

O módulo `study` lê os cartões pela interface `StudyCards`, na raiz de `content`: só entra cartão publicado de ficha publicada, com o campo preenchido e citado. O fuso de cada pessoa vem de `UserZones`, na raiz de `identity`.

O módulo `assessment` lê as questões pela interface `QuestionBank`, também na raiz de `content`: tentativa nova só recebe versão publicada, e a versão que uma tentativa usou continua legível para mostrar e corrigir. A correção (`Grader`) é Kotlin puro, sem Spring nem banco (ADR-0009).

O módulo `library` lê o acervo pela interface `Shelf` e os vídeos pela `VideoShelf`, ambas na raiz de `content`. Arquivo só sai decifrado pela API, com sessão e com suporte a pedaços (`Range`), nunca por endereço público (ADR-0010).

O módulo `clinical` lê casos e protocolos pela interface `ClinicalShelf`, também na raiz de `content`: só sai versão publicada, e toda versão publicada tem revisão. As etapas que a pessoa ainda não alcançou, e a avaliação das opções que ela ainda não escolheu, não saem do servidor. O aviso educacional vai em toda resposta de caso, percurso e protocolo (ADR-0012).

## API

REST em `/api/v1`, JSON. O contrato fica em `frontend/openapi.json`, e um teste o compara com o que o servidor entrega.

- Erros em `application/problem+json` com um `code` estável, sem detalhe interno.
- Tudo exige login por padrão. Endpoint público precisa entrar na lista de `SecurityConfig`; administrativo exige permissão no filtro e no método. `AuthorizationTest` varre todos os endpoints.
- Quem pede vem do token: o endpoint declara um parâmetro `CurrentUser`.
- Nenhuma resposta devolve lista que cresce sem limite: a sessão pede um cartão por vez, as estatísticas somam os últimos 90 dias, e a lista de cartões da administração é limitada pelo número de fichas (algumas centenas). A exportação da LGPD devolve tudo, de propósito. Paginação entra quando uma lista passar de mil itens.

## Frontend

React com Vite, rotas tipadas e estado remoto no TanStack Query. O que o aluno escolhe no laboratório fica na URL, para poder salvar e mandar o link. O three.js só baixa para quem abre o laboratório.

Dependências e motivos: [adr/0001-frontend.md](adr/0001-frontend.md). Regras visuais: [DESIGN.md](DESIGN.md).
