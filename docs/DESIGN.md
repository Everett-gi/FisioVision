# Design

## Direção

O mundo visual é a prancha de atlas: papel creme, tinta marrom e vinho, com par escuro. Começou no laboratório e, por decisão do dono em 24/12/2026, vale para o app todo ([ADR-0016](adr/0016-cores-do-laboratorio.md)). O que a prancha empresta é cor, letra e densidade. Navegação e controles são os comuns, que todo mundo já sabe usar.

A marca da casa é a linha de chamada: na entrada, uma linha liga cada parte do corpo ao nome dela, como nas pranchas de anatomia. A figura é metade osso, metade músculo, feita dos modelos do laboratório por `frontend/scripts/render-corpo.mjs`.

Da bandagem elástica, o mundo visual de antes, ficou o gesto: o lugar do menu em que a pessoa está ganha uma fita com a onda do adesivo, que se estica em 280 ms. Só o menu usa a fita.

Evitar: verde-água de clínica, caixas iguais em grade, barra colorida num lado só da caixa, porcentagem sem dado real por trás. Lista de casos, mapas e protocolos é índice, com linha entre os itens, e não caixa.

## Moldura

No computador, uma faixa no alto, a mesma em todas as telas. No celular e no tablet em pé, o menu fica embaixo, perto do polegar. No celular deitado, ele sobe para o cabeçalho, porque a altura é pouca.

Onde sobra largura, a página tem duas colunas: o que fazer agora na larga, as escolhas do lado. No celular vem primeiro o que fazer agora.

## Tipografia

Duas famílias, pedidas pelo dono e servidas pelo próprio app, com licença SIL Open Font: EB Garamond nos títulos, nos nomes de estrutura e nos números grandes, Source Sans 3 em todo o resto. Texto corrido, rótulo e controle nunca usam a Garamond, que é fina demais em corpo pequeno.

Nomes em latim vão em itálico, com `lang="la"` para o leitor de tela.

## Cor

Tokens em `frontend/src/ui/tokens.css`. As cores do atlas têm nome próprio (`--atlas-*`), e o laboratório as usa direto; as outras telas usam o papel de cada uma (`--ground`, `--panel`, `--accent`). Contrastes calculados, claro / escuro:

| Par | Contraste |
|---|---|
| Texto sobre o papel | 12,7 / 14,1 |
| Texto secundário sobre o papel | 5,6 / 7,8 |
| Link e vinho sobre o papel | 7,0 / 6,8 |
| Texto do botão sobre o vinho | 8,2 / 6,8 |
| Pastilha escolhida | 6,3 / 4,8 |
| Aviso | 7,0 / 8,2 |
| Certo | 6,7 / 7,8 |
| Erro sobre o papel | 5,7 / 8,5 |
| Borda de campo | 3,4 / 4,4 |

O botão cheio, em vinho, é a ação principal da tela. Escolha entre opções é pastilha com borda e letra em vinho, igual às camadas do laboratório: assim ela não disputa com o botão.

Cor nunca informa sozinha: seleção também muda `aria-pressed`, e estado editorial tem texto.

As cores dos grupos nos mapas vêm dos tecidos do laboratório: músculo vermelho, nervo amarelo, cartilagem cinza-azulada. As quatro cores de destaque do PDF são as de caneta marca-texto e não mudam com o tema.

## Laboratório

O menu, os painéis e o palco usam a mesma folha. Cada tecido tem a sua cor, e a peça escolhida fica em destaque sem apagar as outras. Transparência só quando a pessoa pede, no raio X ou na opacidade de cada sistema. Quando a escolhida está atrás de outra peça, ela aparece de leve através dela.

No celular em pé, os painéis abrem de baixo e a ficha divide a tela com o palco. Deitado, a ficha vai para o lado. Nome de acidente ósseo nunca fica embaixo de botão: muda de lado, sobe ou desce um pouco e, se não couber, fica só o ponto.

## Componentes e estados

Toda tela trata carregando, erro com "Tentar de novo", vazio e sucesso. Alvo de toque mínimo de 44 px. Movimento some com `prefers-reduced-motion`.

O 3D nunca é o único caminho. A busca e o índice chegam a toda estrutura, por teclado e em texto. O canvas fica fora da árvore de acessibilidade.

## Texto

Frase curta, verbo direto, sem jargão de sistema. Erro diz o que houve e o que fazer. O app diz o que ainda não tem.
