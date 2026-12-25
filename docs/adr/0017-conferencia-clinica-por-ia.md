# ADR-0017: Conferência clínica feita por IA, dita no selo

25/12/2026 · aceita. Muda os itens 2 e 12 da [ADR-0012](0012-casos-e-protocolos.md). A [ADR-0020](0020-frase-do-selo.md) troca a frase do item 2.

## Contexto

Caso e protocolo só vão ao ar com a revisão registrada, e quem estuda lia "O responsável pelo app abriu e conferiu estas páginas". O dono não abriu as 132 páginas citadas nos 11 casos e 12 protocolos, e o projeto não tem professor nem revisor. Publicar com aquela frase seria mentir para quem estuda, no conteúdo mais arriscado do app.

O dono pediu que a IA conferisse tudo e aceitou trocar a frase.

## Decisão

1. **A revisão diz quem fez.** `clinical_review.method` é `PESSOA` ou `IA`. A revisão feita na tela é sempre `PESSOA`.
2. **O selo diz a verdade, sem precisar abrir.** Com IA: "Conferido por inteligência artificial com as fontes em (dia), versão (n). Nenhum profissional de saúde revisou." Dentro: as páginas, e que a IA pode errar.
3. **A conferência vale para um texto.** `content/conferencia-clinica.json` guarda o dia e o SHA-256 de cada arquivo que a IA leu. Arquivo mudado depois entra sem revisão, e o teste `ShippedDraftsTest` falha até alguém conferir de novo e rodar `tools/conferencia/assinar.mjs`.
4. **Publicar continua com o dono.** A conferência da IA entra com o rascunho e não põe nada no ar.
5. **O dono pode conferir ele mesmo.** "Conferir eu mesmo" abre a lista de páginas; a revisão dele toma o lugar da revisão da IA, e o selo muda.
6. **Rascunho intocado acompanha o arquivo.** Antes, item de `content/casos` e `content/protocolos` entrava uma vez, e correção no arquivo não chegava a quem já tinha o rascunho. Agora o app troca o rascunho que veio com ele, se ninguém editou, conferiu ou publicou. O que o dono mexeu fica como está.

## Consequências

- Dá para publicar os 23 sem frase falsa.
- Conferir com IA é menos do que revisão de um profissional: ela compara o texto com a página, e pode errar na leitura e no julgamento. Por isso a frase aparece fechada mesmo, e o aviso educacional continua no alto.
- Mudar uma vírgula de um arquivo derruba a conferência dele. É de propósito.

## Alternativas descartadas

- **Trocar a frase para todo mundo.** Apagaria a diferença entre a conferência de uma pessoa e a da IA.
- **Registrar a revisão no nome do dono.** Ele não leu as páginas.
- **Data dentro do próprio arquivo, sem SHA-256.** Alguém mudaria o texto e a data continuaria valendo.
