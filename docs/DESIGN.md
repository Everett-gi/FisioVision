# Design

## Direção

O mundo visual é a bandagem elástica (kinesio tape): quem estuda fisioterapia reconhece na hora, e nenhum outro app de estudo usa. Ela empresta paleta, densidade e um gesto. Navegação e controles são os comuns, que todo mundo já sabe usar.

O gesto é a fita. O item selecionado ganha uma tira magenta, com a onda do adesivo, que se estica a partir da ponta em 280 ms. Só seleção usa fita com onda. Botão de ação usa a mesma cor, lisa.

Evitar: verde-água de clínica, fundo creme, cartões iguais em grade, porcentagem sem dado real por trás.

## Tipografia

Atkinson Hyperlegible Next, uma família só, servida pelo próprio app. Foi desenhada pelo Braille Institute para separar caracteres parecidos. Aqui isso evita erro: L1, I1, C1, T12 e "costelas II a VI" aparecem o tempo todo.

Nomes em latim vão em itálico, com `lang="la"` para o leitor de tela.

## Cor

Tokens em `frontend/src/ui/tokens.css`, com par claro e escuro. Contrastes calculados:

| Par | Contraste |
|---|---|
| Texto branco sobre a fita | 5,5 |
| Texto branco sobre a onda da fita | 4,6 |
| Texto secundário sobre o fundo, claro / escuro | 7,1 / 8,9 |
| Link, claro / escuro | 6,2 / 9,6 |
| Selo "Aguarda revisão", claro / escuro | 7,3 / 8,7 |
| Borda de controle, claro / escuro | 3,4 / 4,5 |

O palco 3D e o menu são escuros nos dois temas, porque osso claro precisa de fundo escuro.

Cor nunca informa sozinha: seleção também muda `aria-pressed`, e estado editorial tem texto.

## Componentes e estados

Toda tela trata carregando, erro com "Tentar de novo", vazio e sucesso. Alvo de toque mínimo de 44 px. Movimento some com `prefers-reduced-motion`.

O 3D nunca é o único caminho. A lista ao lado faz tudo que o palco faz, por teclado e em texto. O canvas fica fora da árvore de acessibilidade.

## Texto

Frase curta, verbo direto, sem jargão de sistema. Erro diz o que houve e o que fazer. O app diz o que ainda não tem.
