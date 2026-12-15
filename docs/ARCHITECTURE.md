# Arquitetura

Monólito modular em Kotlin com Spring Boot, um arquivo SQLite cifrado e um frontend separado que só conversa pela API.

```mermaid
flowchart LR
  navegador -->|HTTPS, TLS 1.3| caddy[Caddy: site e proxy]
  caddy -->|/api| api[Spring Boot]
  api --> db[(SQLite cifrado)]
  api --> midia[/modelos 3D em disco/]
  api -->|todo dia, 3h UTC| backup[/backups cifrados/]
  content[content/*.json] -->|ao iniciar| api
```

## Módulos do backend

Cada pacote direto de `br.com.fisiovision` é um módulo. O teste `ModularityTest` (Spring Modulith) quebra o build se um módulo entrar no interior do outro ou se surgir ciclo.

| Módulo | Cuida de | Estado |
|---|---|---|
| `platform` | Banco, backup, segurança HTTP, erros. Aberto aos demais | pronto |
| `content` | Fontes, PDFs cifrados, fichas e suas versões | pronto |
| `anatomy` | Modelos, conceitos e estruturas 3D | pronto |
| `identity` | Contas, sessões, papéis, login Google, LGPD | pronto |
| `audit` | Trilha de auditoria | pronto |
| `study` | Cartões, agendamento, sessões | fase 4 |
| `assessment` | Questões, provas, tentativas | fase 5 |
| `library` | PDFs, anotações, vídeos | fase 6 |
| `maps`, `cases`, `protocols` | Mapas e linhas do tempo, casos, protocolos | fases 7 e 8 |

Dentro do módulo, um controller fino chama uma classe de consulta ou caso de uso, que usa jOOQ direto. Regra com lógica de verdade (agendamento, correção de prova) vai para classe Kotlin pura, sem Spring. Não há camada de repositório só por cerimônia.

## Dados

- `taxonomy_node`: árvore de assuntos. As quatro regiões são fixas por gatilho no banco; o que vem abaixo é editável.
- `source` e `source_file`: a obra e cada versão do arquivo, identificada por SHA-256.
- `anatomy_concept`: o que se estuda ("Deltoide"). É nele que cartões, questões e casos vão se apoiar.
- `anatomy_structure`: cada malha de um conceito no modelo, com lado.
- `anatomy_model`: o arquivo GLB, com hash e fonte.
- `user_account`, `user_role`, `role_permission`: conta e permissões. Hoje há dois papéis, Aluno e Admin (ADR-0008); papel novo é só linha no banco.
- `source_page`: texto de cada página dos PDFs enviados, para conferir as fichas. O PDF fica fora do banco, cifrado em `media/fontes/` com a chave guardada em `app_secret`.
- `content_item`, `content_version`, `content_reference`: a ficha, cada versão dela e a fonte e página de cada campo. Gatilhos impedem mudar o texto de versão que já saiu de rascunho.
- `user_session` e `refresh_token`: uma sessão por aparelho; o token guarda só o hash.
- `audit_event`: sem chave estrangeira, para sobreviver à exclusão da conta sem apontar para ninguém.

Toda tabela com dado de uma pessoa referencia `user_account` com `ON DELETE CASCADE` e é exportada por um `PersonalData` do módulo dono. Um teste confere as duas coisas.

Nome em português sem fonte, página e estado editorial é recusado por `CHECK` no banco. Nenhum código consegue burlar.

O schema só muda por migration em `backend/src/main/resources/db/migration`. O build aplica as migrations num SQLite temporário e gera as classes jOOQ dele, então consulta que não bate com o schema não compila.

## API

REST em `/api/v1`, JSON. O contrato fica em `frontend/openapi.json`, e um teste o compara com o que o servidor entrega.

- Erros em `application/problem+json` com um `code` estável, sem detalhe interno.
- Tudo exige login por padrão. Endpoint público precisa entrar na lista de `SecurityConfig`; administrativo exige permissão no filtro e no método. `AuthorizationTest` varre todos os endpoints.
- Quem pede vem do token: o endpoint declara um parâmetro `CurrentUser`.
- Paginação entra junto com a primeira lista que cresce sem limite (cartões, fase 4).

## Frontend

React com Vite, rotas tipadas e estado remoto no TanStack Query. O que o aluno escolhe no laboratório fica na URL, para poder salvar e mandar o link. O three.js só baixa para quem abre o laboratório.

Dependências e motivos: [adr/0001-frontend.md](adr/0001-frontend.md). Regras visuais: [DESIGN.md](DESIGN.md).
