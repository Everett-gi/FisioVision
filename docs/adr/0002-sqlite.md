# ADR-0002: SQLite com um escritor, jOOQ e Flyway

Aceita em 14/12/2026

## Contexto

SQLite é requisito. Ele aceita muitos leitores e um escritor por vez. Erros comuns: pool de conexões disputando a trava, transação que lê e depois falha ao escrever, e arquivo compartilhado entre réplicas.

## Decisão

- WAL, `synchronous=FULL`, chaves estrangeiras ligadas e tabelas `STRICT`.
- Dois pools: 1 conexão de escrita e 4 de leitura. `@Transactional(readOnly = true)` escolhe o de leitura, que o próprio SQLite impede de escrever (`query_only`).
- Escrita abre com `BEGIN IMMEDIATE`; leitura com `DEFERRED`.
- Flyway para migrations, em conexão própria.
- jOOQ para consultas, com classes geradas do schema real durante o build.

JPA com Hibernate foi descartado: o dialeto SQLite é mantido pela comunidade, e cache de sessão e carregamento tardio brigam com transações curtas. SQL em texto com `JdbcClient` seria mais simples hoje, mas 45 tabelas sem verificação de compilação custam caro depois.

## Evidência

`DatabaseTest` roda 16 threads lendo e escrevendo sem erro de banco ocupado. O teste pegou um defeito real: a conexão de leitura pedia a trava de escrita ao abrir transação.

## Limites

- Uma instância da API por arquivo. Nada de duas réplicas nem de volume em rede (NFS).
- Escritas entram em fila. Transação de escrita precisa ser curta e nunca esperar rede.
- Transação de escrita dentro de outra (`REQUIRES_NEW`) trava por 10 segundos e falha: só há uma conexão.

Migrar para PostgreSQL quando for preciso mais de uma instância, ou quando a espera por escrita passar de 100 ms no percentil 95. O jOOQ muda de dialeto; `STRICT`, gatilhos e `strftime` precisam ser reescritos nas migrations.
