# Licença e crédito do catálogo 3D

`catalogo.json`, os modelos em `modelos/` e as imagens do corpo em `frontend/public/corpo/` são licenciados sob [Creative Commons BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br).

Origem, em ordem:

1. BodyParts3D, © The Database Center for Life Science (DBCLS), CC BY-SA 2.1 Japão
2. Z-Anatomy, Gauthier Kervyn e Marcin Zielinski, CC BY-SA 4.0
3. Anatomed, © 2026 Fabijan Pitlović, CC BY-SA 4.0, https://github.com/pitfa19/anatomed-mcp
4. Atlas Anatômico Humano, de Sacimia, com modelos derivados do BodyParts3D, CC BY-SA 2.1 Japão, https://github.com/Sacimia/anatomia. Só as 52 estruturas marcadas com `modelSource` no catálogo

O que mudou aqui:

- os arquivos foram refeitos: malhas separadas por sistema, simplificadas, com as faces viradas para fora, e comprimidas; cada modelo ganhou uma versão leve;
- traços e textos de rótulo saíram; os pontos deles viraram a posição de 482 acidentes ósseos, e os outros 684 foram marcados pelo projeto na superfície do osso (15 deles corrigem o rótulo de origem);
- as peças do Atlas Anatômico foram escaladas e movidas para caber no corpo do Z-Anatomy;
- cada vaso e nervo ganhou a distância até o coração ou a medula, calculada aqui, para a animação;
- partes de um mesmo músculo viraram um conceito só, e cada estrutura recebeu a região;
- 1.819 conceitos e os acidentes ósseos ganharam nome em português, tradução do projeto, com o número do termo na lista do Z-Anatomy (`TA2.csv`, versão de 13/05/2026, CC BY-SA 4.0; tradução para o português de Ana Teresa Bigio).

As imagens são renderizações dos modelos de ossos, cartilagens e músculos, feitas por `frontend/scripts/render-corpo.mjs`. Nenhuma peça do Atlas Anatômico aparece nelas. Quem gera o resto é `tools/anatomia/gerar-catalogo.mjs`.

A CC BY-SA 2.1 Japão deixa licenciar a adaptação por uma versão posterior com os mesmos termos, e é por isso que o conjunto fica em CC BY-SA 4.0.

O Z-Anatomy avisa que o que publicar a partir de 2027 será CC BY-NC-SA. As versões usadas aqui são anteriores e continuam CC BY-SA. Não atualize para versão de 2027 em diante.

Quem redistribuir uma adaptação precisa dar esse crédito, indicar as mudanças e manter a licença.
