# ADR-0015: Laboratório com todos os sistemas

22/12/2026 · aceita · substitui em parte a [ADR-0006](0006-laboratorio-3d.md) e a [ADR-0001](0001-frontend.md)

## Contexto

Quem estuda reclamou do laboratório: articulação só aparecia no corpo todo, e a peça transparente em volta da escolhida confundia osso, músculo e articulação. O dono conheceu o [Atlas Anatômico Humano](https://sacimia.github.io/anatomia/) e pediu o nosso igual a ele, com todos os sistemas e as mesmas tecnologias.

O repositório do atlas não tem licença para o código, nem para os textos das fichas e das questões. Só os modelos 3D têm: CC BY-SA 2.1 Japão.

## Decisão

1. **Comportamento igual, código nosso.** O laboratório foi escrito do zero, com o atlas como referência do que fazer. Nenhum trecho de código, ficha ou questão veio de lá.
2. **Tecnologias pedidas pelo dono:** React, three.js com `@react-three/fiber` e `@react-three/drei`, zustand, React Router e Vite. O React Router entra no lugar do TanStack Router no app todo. `src/nav.tsx` mantém rota, parâmetro e busca com tipo. O TanStack Query continua cuidando do que vem da API.
3. **Base no Z-Anatomy**, pelos arquivos do Anatomed, com todos os sistemas. Ele tem nervo, vaso e ligamento de verdade, e número na Terminologia Anatomica.
4. **Do atlas, só o que falta na base:** 52 estruturas, como o corpo feminino, os segmentos do pulmão, os bronquíolos, o ceco e o reto. Os dois modelos descendem do BodyParts3D, então basta escala e posição para encaixar. Erro medido no encaixe: 0,8 mm na mediana e 3,6 mm no pior ponto. A tela avisa que a peça é de outra fonte e pode ser esquemática.
5. **Modelos no git**, em `content/anatomia/modelos`: 17 arquivos, cada um com versão leve, 28 MB no total. Antes eram baixados de terceiros quando o servidor subia. Agora o catálogo e o modelo mudam juntos, e o app não depende de ninguém no ar.
6. **Nome em português só com número na TA2.** Estrutura sem número mostra o latim.
7. **Origem e inserção vêm da ficha publicada.** O modelo diz onde o músculo se prende, mas não qual ponta é a origem. Sem ficha que diga, a tela escreve "fixação".
8. **Cor no lugar da transparência.** Cada tecido tem a sua cor, a escolhida fica em destaque e as outras continuam sólidas. Transparência é escolha de quem usa: opacidade de cada sistema e raio X.

## Consequências

- O laboratório ganhou papel e vinho, com EB Garamond nos títulos. As fontes valem no app todo; as cores das outras telas não mudaram.
- Quem usa o celular baixa a versão leve, com cerca de um terço dos polígonos.
- O endereço guarda sistemas, opacidade, região, estrutura, lado, acidente e corpo. Os endereços antigos continuam abrindo.
- `npm run gerar`, em `tools/anatomia`, refaz modelos e catálogo. A soma de cada arquivo baixado fica em `fontes.sha256`: se o de fora mudar, a geração para.
- Modelo e catálogo são CC BY-SA 4.0. Quem redistribuir segue a [licença](../../content/anatomia/LICENCA.md).

## O que o atlas tem e aqui não entrou

Os textos das fichas e as questões de lá, por falta de licença. Aqui aparecem as fichas e questões do próprio app, com fonte e página, conforme o dono publica.
