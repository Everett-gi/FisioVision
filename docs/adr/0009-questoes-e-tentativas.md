# ADR-0009: Questões, simulados e tentativas

15/12/2026 · aceita

## Contexto

A fase 5 pede banco de questões, prática e simulados (plano mestre, seção 4) com quatro garantias: a tentativa guarda a versão das questões, a correção usa o gabarito dessa versão, finalizar duas vezes não muda a nota e prova interrompida pode ser retomada. A regra de conteúdo continua: nada vai ao ar sem fonte e página, e só o dono publica (ADR-0008).

As fontes do acervo não trazem questões prontas. Elas trazem, nas fichas publicadas, origem, inserção, ação e inervação de cada músculo, com a página.

## Decisão

1. **Questão é conteúdo versionado**, como a ficha: `question` e `question_version`, com o texto e o gabarito num JSON por versão, e `question_reference` com fonte e página. Versão que sai de rascunho não muda (gatilho no banco). Publicar exige gabarito completo e pelo menos uma fonte; o servidor diz o que falta.
2. **Seis tipos**: escolha única, múltipla seleção, verdadeiro ou falso, ordenação, associação e resposta curta. Resposta curta só compara texto normalizado (sem acento, caixa e pontuação) com a lista de respostas aceitas; nada de correção por IA. Identificação em imagem fica para quando houver imagem autorizada.
3. **Sem nota parcial**: a questão está certa ou errada inteira. Múltipla seleção só vale com todas as certas e nenhuma errada. Regra simples de explicar e de conferir.
4. **Questões geradas das fichas** nascem em rascunho, de escolha única: a certa é o campo publicado da estrutura, as erradas são o mesmo campo de outras estruturas (primeiro da mesma região), cada uma citando a ficha de onde veio. Texto parecido demais com a certa é descartado como alternativa (comparação por palavras). O dono confere antes de publicar, porque duas fichas podem dizer a mesma coisa com palavras diferentes. Quando a ficha muda, a questão ganha rascunho novo; a publicada fica no ar até a conferência.
5. **A tentativa prende a versão.** `attempt_question` guarda questão, número da versão e a ordem das alternativas mostrada (`layout`). A correção lê o gabarito dessa versão. Chave estrangeira impede apagar versão usada.
6. **Idempotência.** O identificador da tentativa vem do navegador: repetir o início devolve a mesma. Responder é `PUT` da questão inteira. Finalizar corrige e fecha numa transação; tentativa fechada não muda (gatilho), e uma segunda chamada devolve a mesma nota.
7. **Modo estudo e modo prova.** No estudo, a resposta fica gravada ao conferir e a correção aparece na hora. Na prova, dá para trocar até finalizar e a correção só aparece no fim. Simulado é sempre prova. O gabarito nunca sai do servidor antes disso.
8. **Tempo pelo servidor.** O prazo é gravado ao começar. Resposta depois do prazo (com 5 s de folga) é recusada e a tentativa fecha na hora do prazo, com o que estava respondido. A página mostra o relógio a partir da hora do servidor.
9. **Módulos.** Autoria de questões e simulados fica em `content` (é conteúdo, com a mesma auditoria). Tentativas, correção e desempenho ficam no módulo novo `assessment`, que lê só o que a interface `QuestionBank` expõe.

## Consequências

- A primeira leva de questões sai das fichas que o dono já conferiu, sem texto novo. Questões de raciocínio dependem do dono escrever, com fonte.
- O banco cresce uma linha por questão por tentativa. Com milhares de alunos, o histórico pode pedir paginação; hoje a lista de tentativas mostra as 100 últimas.
- Mudar a regra de correção depois exige recalcular tentativas antigas com cuidado: a nota gravada é a da regra da época.

## Alternativas descartadas

- **Copiar o gabarito para a tentativa.** Duplicaria texto acadêmico por pessoa. A versão imutável já garante o mesmo resultado.
- **Nota parcial na múltipla seleção.** Há várias fórmulas, todas discutíveis. Pode entrar depois como opção do simulado.
- **Corrigir resposta aberta com modelo de linguagem.** O plano proíbe IA como única autoridade, e não há rubrica nas fontes.
