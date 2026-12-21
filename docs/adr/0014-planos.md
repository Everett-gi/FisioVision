# ADR-0014: Plano grátis e plano pago

21/12/2026 · aceita

## Contexto

O dono quer um plano pago, que serve para "antecipar os outros dias de estudo".

O que segura o estudo por dia é a revisão espaçada (ADR-0005): cada dia tem um limite de cartões novos, e a revisão só aparece no dia em que vence. Até aqui, cada pessoa escolhia até 200 cartões novos por dia, então não havia o que adiantar.

## Decisão

1. **Dois planos, o mesmo conteúdo.** Fichas, cartões, questões, casos, protocolos, PDFs, vídeos, mapas e laboratório são iguais nos dois. Muda só o ritmo.
2. **Grátis.** Até 20 cartões novos por dia, que já era o padrão, e as revisões do dia. Quem tinha salvo um limite maior estuda 20 enquanto estiver no grátis; o valor salvo volta a valer no pago.
3. **Pago.** Limite de novos até 200, como antes, e **adiantar** de 1 a 7 dias: entram as revisões que venceriam até o fim do último dia adiantado e os cartões novos desses dias. O que se estuda adiantado conta para hoje, e no dia seguinte o limite volta. O FSRS trata a revisão antes do vencimento, e os vetores de referência já têm respostas antes da hora (ADR-0005).
4. **Validade.** A tabela `user_plan` guarda o plano pago e `paid_until`. Passada a data, a conta volta ao grátis sozinha, sem tarefa agendada. Conta sem linha é grátis.
5. **Quem dá o plano.** Por enquanto, a administração (`PUT /api/v1/admin/users/{id}/plan`), com validade e registro na auditoria (`PLANO_ALTERADO`). Ainda não há pagamento pelo app.
6. **Onde aparece.** `GET /api/v1/me`, a lista de contas da administração e a exportação de dados. Sai junto com a conta.

## Consequências

- Com cobrança, o app passa a ter fim comercial. Fonte com licença CC BY-NC deixa de servir ([ADR-0013](0013-so-fontes-abertas.md)).
- O limite do grátis está em `StudyService.FREE_NEW_PER_DAY` e o máximo de dias, em `MAX_AHEAD_DAYS`.
- Falta no frontend: mostrar o plano, o botão de adiantar e a mensagem quando o grátis atinge o limite. Entra junto com o app móvel.

## Antes de cobrar

Decisões do dono, a conferir com contador e advogado: meio de pagamento, preço, nota fiscal e impostos (hoje ele é pessoa física), termos de uso, aviso de privacidade com os dados do pagamento e as regras de compra pela internet do Código de Defesa do Consumidor.
