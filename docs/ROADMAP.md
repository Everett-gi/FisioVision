# Roadmap

Cada fase entrega algo que funciona de ponta a ponta. Uma fase só começa quando a anterior cumpre os critérios.

| Fase | Entrega | Estado |
|---|---|---|
| 0 | Análise, decisões, provas técnicas | pronta, menos OAuth e PDF |
| 1 | Fundação, design, laboratório 3D, acervo | pronta, menos o teste em Docker |
| 2 | Contas, papéis, auditoria, privacidade | pronta, menos Apple |
| 3 | Edição e revisão de conteúdo e fontes | próxima |
| 4 | Flashcards com repetição espaçada | |
| 5 | Questionários e simulados | |
| 6 | PDFs com marcações, vídeos | |
| 7 | Mapas mentais e linha do tempo | |
| 8 | Casos clínicos e protocolos | |
| 9 | Auditoria final e lançamento | |

Mudei uma coisa em relação ao plano: o laboratório 3D saiu da fase 7 para a 1. Era o maior risco técnico, e o conceito anatômico que ele trouxe é a base dos cartões e questões.

Primeira versão para alunos: fim da fase 4. Login, conteúdo revisado e revisão espaçada já formam um produto que se usa todo dia.

## Critérios de aceite

Valem para toda fase: regra no backend, acesso negado testado, estados de carregando/vazio/erro, celular e computador, axe sem violação, documentação em dia, CI verde.

**Fase 2.** Cadastro, login local e Google; Apple quando houver conta. Refresh token roubado e reutilizado derruba a família inteira. Aluno não lê dado de outro aluno em nenhum endpoint. Exportar e excluir conta funcionam. Troca da chave do banco documentada e testada.

**Fase 3.** Professor cadastra fonte, cria rascunho e manda revisar sem tocar em código. Publicar sem fonte é impossível. Editar publicado cria versão nova. Upload recusa tipo falso e arquivo grande demais.

**Fase 4.** Critérios 3.7 do plano. O agendador dá o mesmo resultado que a implementação de referência do FSRS. A mesma resposta enviada duas vezes conta uma. Cerca de 64 músculos viram cartões de origem, inserção, ação e inervação, como rascunho. O laboratório abre a partir do cartão.

**Fase 5.** A tentativa guarda a versão das questões. A correção usa o gabarito dessa versão. Finalizar duas vezes não muda a nota. Prova interrompida pode ser retomada.

**Fase 6.** Marcação volta no mesmo trecho após recarregar e em outra largura de tela. PDF privado não abre por link direto. PDF sem texto avisa que não dá para buscar.

**Fase 7.** Mapa e linha do tempo têm versão em lista. Toda ligação diz o que significa.

**Fase 8.** Caso e protocolo mostram o aviso educacional e só publicam com revisão registrada.

**Fase 9.** Verificação pelo OWASP ASVS nível 2, restauração ensaiada em servidor, teste de carga com o número de alunos esperado, aviso de privacidade com revisão jurídica.

## Registro

### 14/12/2026, fase 2

Feito: cadastro com confirmação por e-mail (a confirmação pede a senha), login com senha e com Google, refresh rotativo com detecção de cópia, aparelhos conectados, troca de senha e de e-mail, papéis e permissões no banco, bloqueio, auditoria imutável, aviso de privacidade versionado, exportação e exclusão, troca da chave do banco.

Verificado: 43 testes de backend (entre eles a varredura de todos os endpoints, sem login e como aluno) e 46 de navegador, com cadastro de ponta a ponta lendo o e-mail gerado.

Não verificado: login Google contra o Google de verdade (o fluxo foi testado até o serviço que decide o que fazer com a identidade; falta credencial), envio por SMTP real, login Apple (não implementado).

Mudança de rumo: o JWT não usa segredo configurado. A chave nasce na memória a cada início (ADR-0003).

### 14/12/2026, fases 0 e 1

Verificado nesta data, em Windows:

- 22 testes de backend sobre SQLite real e cifrado: cifra, WAL, 16 threads concorrentes, backup e restauração, limites entre módulos, API, contrato.
- 7 testes de unidade e 30 de navegador no frontend (computador e celular emulados, temas claro e escuro, axe WCAG 2.2 AA).
- Jar de produção rodando: recusa subir sem chave ou com a chave de desenvolvimento, faz backup agendado, mantém só os últimos, não escreve a chave no log.

Não verificado:

- Imagens Docker, Compose e Caddy. Não há Docker nesta máquina. O job `docker` do CI sobe a pilha inteira e testa HTTPS; só vale depois do primeiro push.
- Desempenho do 3D em celular de verdade.
- Leitor de tela com uma pessoa usando.
- Provas técnicas de OAuth (depende de credencial) e de PDF (começo da fase 6).
