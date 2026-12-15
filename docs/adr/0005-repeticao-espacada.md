# ADR-0005: FSRS como agendador

Aceita em 14/12/2026. Implementação na fase 4.

## Opções

| | FSRS | SM-2 | Leitner |
|---|---|---|---|
| Modelo | estabilidade e dificuldade, ajustável com histórico | fator de facilidade fixo | caixas |
| Meta de retenção | configurável | não tem | não tem |
| Uso | padrão recomendado no Anki | Anki antigo | didático |

## Decisão

FSRS, atrás de uma interface própria (`agendar(estado, avaliação, instante) → novo estado`), sem Spring e sem banco.

A biblioteca Java oficial (`io.github.open-spaced-repetition:fsrs` 1.0.0, MIT) é a candidata. Ela é pequena e teve o último commit em julho de 2025. Antes de adotar, comparar com a implementação de referência em Python numa bateria de sequências. Se divergir, portar o algoritmo, que cabe num arquivo.

## Regras do domínio

- Guardar cada avaliação com versão do algoritmo e dos parâmetros. O estado atual pode ser recalculado do histórico.
- A avaliação leva um identificador criado no navegador. Repetir o envio não conta duas vezes.
- O dia de estudo vira às 4h no fuso do aluno.
- Editar o texto de um cartão mantém o progresso. Quem publica pode marcar a edição como mudança de conteúdo, e aí o cartão volta a ser novo.
