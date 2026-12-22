# ADR-0006: three.js com os modelos do Anatomed

Aceita em 14/12/2026. A escolha das peças, os modelos fora do git e a lista de sistemas foram substituídos pela [ADR-0015](0015-laboratorio-completo.md).

## Contexto

Foi pedido incluir o projeto `pitfa19/anatomed-mcp`. Ele é um servidor MCP: entrega um visualizador 3D dentro de uma conversa com IA. O app não tem conversa, e o visualizador busca um recorte por pergunta, sem seleção por toque nem camadas.

Código, modelos e catálogo são CC BY-SA 4.0, que obriga adaptações a manter a licença.

## Decisão

- Usar os modelos e o catálogo, que são a parte valiosa: 3.911 peças derivadas do Z-Anatomy. Entram agora ossos, músculos e articulações (1.377 malhas, 723 conceitos).
- Escrever o visualizador do zero, com three.js e React Three Fiber. O código do app fica livre da cláusula de compartilhamento; modelos e catálogo seguem CC BY-SA, com crédito na tela.
- Modelos fora do git, baixados por script que confere o SHA-256 e servidos pelo nosso backend. O navegador do aluno não fala com o servidor de terceiros.
- Identificador próprio por estrutura. O nome do nó no arquivo é só um atributo.

Babylon.js faria o mesmo, com pacote maior e integração menos natural com React.

## Resultado da prova

| Critério | Resultado |
|---|---|
| Renderizar em computador e celular | sim, no Chromium, com tela de celular emulada |
| Escolher por toque e pela lista | sim, com teste automático |
| Ocultar, isolar, ligar camadas | sim |
| Ligar malha a conceito, fonte e página | sim |
| Download | ossos 2,0 MB, articulações 1,1 MB, músculos 6,6 MB; cada camada só quando ligada |
| Triângulos | 217 mil, 178 mil e 928 mil |
| Sem WebGL, sem arquivo ou com falha de rede | figura 2D, aviso e lista completa |
| Desempenho em aparelho real | não medido |

Se a camada de músculos pesar no celular, o caminho é gerar uma versão simplificada dos modelos.

## Detalhes que custaram tempo

- O modelo traz traços de rótulo como malhas ("Anatomical neck of humerus-line"). Eles são filtrados. As posições desses rótulos são acidentes ósseos, e servem para a fase 4.
- A câmera vai sozinha para as costas quando a estrutura é posterior.
