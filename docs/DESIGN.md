# Design

## Direção

O mundo visual é a bandagem elástica (kinesio tape): quem estuda fisioterapia reconhece na hora, e nenhum outro app de estudo usa. Ela empresta paleta, densidade e um gesto. Navegação e controles são os comuns, que todo mundo já sabe usar.

O gesto é a fita. O item selecionado ganha uma tira magenta, com a onda do adesivo, que se estica a partir da ponta em 280 ms. Só seleção usa fita com onda. Botão de ação usa a mesma cor, lisa.

Evitar: verde-água de clínica, fundo creme, cartões iguais em grade, porcentagem sem dado real por trás.

## Tipografia

Duas famílias, pedidas pelo dono e servidas pelo próprio app, com licença SIL Open Font: EB Garamond nos títulos e nomes de estrutura, Source Sans 3 em todo o resto. Texto corrido, rótulo e controle nunca usam a Garamond, que é fina demais em corpo pequeno.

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

O menu é escuro nos dois temas, menos no laboratório.

Cor nunca informa sozinha: seleção também muda `aria-pressed`, e estado editorial tem texto.

## Laboratório

O laboratório é uma prancha de atlas: papel creme, tinta marrom e vinho, com par escuro. Os tokens `--atlas-*` valem só ali, e o menu vira uma faixa no alto, com a mesma cor. O fundo creme, evitado no resto do app, foi escolha do dono para esta tela ([ADR-0015](adr/0015-laboratorio-completo.md)).

Cada tecido tem a sua cor, e a peça escolhida fica em destaque sem apagar as outras. Transparência só quando a pessoa pede, no raio X ou na opacidade de cada sistema. Quando a escolhida está atrás de outra peça, ela aparece de leve através dela.

No celular, os painéis abrem de baixo e a ficha divide a tela com o palco.

## Componentes e estados

Toda tela trata carregando, erro com "Tentar de novo", vazio e sucesso. Alvo de toque mínimo de 44 px. Movimento some com `prefers-reduced-motion`.

O 3D nunca é o único caminho. A busca e o índice chegam a toda estrutura, por teclado e em texto. O canvas fica fora da árvore de acessibilidade.

## Texto

Frase curta, verbo direto, sem jargão de sistema. Erro diz o que houve e o que fazer. O app diz o que ainda não tem.
