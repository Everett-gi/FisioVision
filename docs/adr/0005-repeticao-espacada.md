# ADR-0005: FSRS como agendador

Aceita em 14/12/2026. Implementada na fase 4, em 15/12/2026, com porta própria do algoritmo.

## Opções

| | FSRS | SM-2 | Leitner |
|---|---|---|---|
| Modelo | estabilidade e dificuldade, ajustável com histórico | fator de facilidade fixo | caixas |
| Meta de retenção | configurável | não tem | não tem |
| Uso | padrão recomendado no Anki | Anki antigo | didático |

## Decisão

FSRS-6, atrás de uma interface própria (`Fsrs.review(estado, resposta, instante, sorteio) → novo estado`), sem Spring e sem banco: `backend/src/main/kotlin/br/com/fisiovision/study/fsrs/Fsrs.kt`.

A biblioteca Java oficial (`io.github.open-spaced-repetition:fsrs` 1.0.0) era a candidata. Lida linha a linha contra a referência em Python (py-fsrs 6.3.4), ela diverge:

- os 21 parâmetros padrão são de uma versão anterior, então nenhum intervalo bate com os da referência atual;
- a faixa de espalhamento (fuzz) usa `min(dias, fim − início)` onde a referência usa `min(dias, fim) − início`, e arredonda em vez de truncar;
- no reaprendizado, "Difícil" no primeiro passo usa os passos de aprendizado no lugar dos de reaprendizado;
- a dificuldade-alvo da reversão à média é cortada em 1, e a da referência não;
- o sorteio do fuzz é um `Random` compartilhado pela instância, então o resultado depende da ordem das chamadas e o histórico não pode ser recalculado;
- traz Jackson 2 para dentro de uma aplicação que usa Jackson 3.

Por isso o algoritmo foi portado, como previa esta ADR. São cerca de 200 linhas.

## Evidência

`tools/fsrs/gerar_vetores.py` roda a referência oficial (py-fsrs 6.3.4, MIT) e grava `backend/src/test/resources/fsrs/vetores.json`: 300 sequências, 5.085 revisões, em cinco configurações (padrão, passos longos, um passo, sem passos, parâmetros próprios), com respostas antes, na hora e muito depois do vencimento, mais 1.130 casos de espalhamento com sorteio fixo.

`FsrsReferenceTest` compara cada revisão: fase, passo e data de volta iguais ao milissegundo; estabilidade e dificuldade iguais até a 9ª casa relativa. Passou de primeira. O CI não precisa de Python; trocar a versão da referência é mudar um número no script e gerar de novo.

Detalhes que contam: o arredondamento do Python leva o meio para o par (`Math.rint`), e as contas usam `StrictMath`, que dá o mesmo resultado em qualquer máquina.

## Regras do domínio, como ficaram

- Cada resposta é guardada com a configuração usada (`srs_parameters`, linha imutável), o sorteio, a revisão do conteúdo e o estado depois dela. O sorteio sai de um hash da pessoa, do cartão e da posição da resposta. `StudyFlowTest` recalcula o estado a partir do histórico e compara com o guardado.
- A resposta leva um identificador criado no navegador quando o cartão aparece. Reenviar o mesmo devolve o resultado gravado, sem contar de novo. Duas abas respondendo o mesmo cartão: a posição da resposta (`ordinal`) é única no banco, e a segunda recebe 409.
- O dia de estudo vira às 4h no fuso da conta, com horário de verão tratado (`StudyDays`).
- Corrigir o texto de uma ficha mantém o progresso. Quem publica pode marcar "esta edição muda o que se estuda": os cartões dos campos alterados voltam a ser novos para todos, e o histórico antigo fica.
- Limites por pessoa: cartões novos por dia (padrão 20) e revisões por dia (padrão 200).
- Ordem da fila: aprendizado vencido, revisões do dia (das mais atrasadas), novos. Sem mais nada, o cartão em aprendizado que volta em até 20 minutos já pode vir, como no Anki.

## O que ficou de fora

- Otimizar os parâmetros com o histórico de cada pessoa. A referência tem um otimizador (precisa de PyTorch e de centenas de revisões por pessoa). A tabela `srs_parameters` já permite parâmetros novos; falta decidir quando vale a pena.
- Reagendar tudo ao trocar parâmetros. O histórico guarda o necessário; o comando de reprocessamento entra quando houver a primeira troca.
