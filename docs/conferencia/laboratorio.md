# Laboratório 3D: o que foi conferido

O dono pediu, em 25/12/2026, a conferência de todos os nomes que diziam "Aguarda revisão" e os acidentes ósseos que faltavam. Quem conferiu foi o Claude, comparando com as fontes. Nenhum anatomista revisou.

## Nomes das estruturas

1.819 nomes, um por um, contra a linha do mesmo número na [TA2.csv do Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/ba601dcd58059ae2d8502fc712e0743efaaf6c02/TA2.csv). Como cada um foi conferido está em `tools/anatomia/conferidos.tsv`:

| Como | Nomes |
| --- | --- |
| Igual ao português da lista | 1.125 |
| As mesmas palavras, em outra ordem ou grafia | 240 |
| Outro português na lista; o nome é o do Wikidata (CC0) para o mesmo termo em latim | 78 |
| Tradução do latim da lista, lida uma a uma | 376 |

O nome só aparece como "Conferido" se ele e o número forem os da tabela. Se um dos dois mudar, volta para "Aguarda revisão" até alguém conferir de novo.

O que estava errado e mudou:

- **A peça "Ínsula" não é a ínsula.** O arquivo de origem deu esse nome ao giro subcentral, que fica na superfície do cérebro, logo abaixo do giro pré-central. A lista não tem termo para ele, e a tela mostra o nome em inglês. O modelo não tem a ínsula, só o sulco em volta dela.
- **Número do vizinho.** T3 a T12 citavam o termo da T2, e L2 a L5 o da L1. Agora citam o do grupo, e a T7, a 8ª e a 11ª costelas citam o próprio.
- **Outro nervo no nome.** "Ramo comunicante fibular do nervo sural" virou "Ramo comunicante sural do nervo fibular comum", que é o termo citado.
- **Grafia e ordem das palavras:** pterigóideo, esternocleidomastóideo, adeno-hipófise, submentuais, reticulospinal, vestibulospinal, os trígonos do pescoço e 7 brônquios.

Ganharam nome em português 80 estruturas que apareciam em latim ou inglês: falanges, dentes, ossículos da orelha, concha nasal inferior, cartilagens da laringe, do nariz e das costelas, seios, um giro occipital e ramos da artéria cerebral média.

Continuam sem nome em português 11: a lista não tem o termo. São 5 giros e sulcos, 5 ramos de artérias do cérebro e os frênulos da cápsula.

## Acidentes ósseos

Eram 594 em 57 ossos, 96 deles sem ponto no 3D. São 1.166 em 113 ossos, todos com ponto. Os nomes e os números são da mesma lista.

Os pontos que já existiam vieram dos rótulos do modelo. Foram vistos um a um, em desenhos de cada osso por vários lados. Quinze estavam no lugar errado no arquivo de origem:

| Osso | O que estava errado |
| --- | --- |
| Fêmur | linhas supracondilares medial e lateral trocadas |
| Fíbula | fossa maleolar e sulco maleolar trocados; faceta do maléolo alta demais |
| Sacro | hiato marcado na entrada de cima do canal; canal, base e ápice fora do lugar |
| Atlas | sulco da artéria vertebral na ponta do processo transverso |
| C4 | tubérculo posterior no lugar do anterior |
| Osso do quadril | corpo do púbis longe da sínfise; a OpenStax o descreve como a parte medial, alargada |
| 6ª costela | crista do colo fora do colo |
| Occipital e tálus | fossa condilar e processo lateral ao lado do lugar |

O "canal para a artéria vertebral" do atlas saiu da lista: é uma variação que nem todo mundo tem, e este modelo não a mostra.

Os outros 669 pontos foram marcados aqui, na superfície do osso. Estão em `tools/anatomia/pontos.tsv`. Como foram achados:

- **Pela forma do osso**, em desenhos de seis lados ou mais, e no etmoide também em fatias. Foi assim na maxila, no zigomático, no palatino, no vômer, no lacrimal, na mandíbula, no temporal, na patela e nas vértebras C4, T8 e áxis.
- **Pelo vaso ou nervo que passa ali**, no próprio modelo: canal carotídeo, fossa jugular e forame estilomastóideo.
- **Pelo contato entre os ossos:** as facetas das costelas e das vértebras torácicas. No modelo, a 11ª e a 12ª costelas só encostam na vértebra do mesmo número, por isso T10 não tem faceta de baixo, e T11 e T12 têm uma só, sem a do processo transverso.
- **Por encaixe de formas:** da C4, da T8 e da L3 para as outras vértebras. C7 e T1 a T4 foram refeitas à mão.
- **Pelo eixo do osso:** base, corpo e cabeça de metacarpos, metatarsos e falanges.

Todos foram vistos de novo no desenho depois de marcados.

O ponto mostra o lugar, não a medida. Nestes, o modelo não tem relevo que confirme, e o lugar é o esperado pela posição: forames zigomaticofacial e zigomaticotemporal, forame mastóideo, sulco infraorbital, sulco do vômer, tubérculo orbital e processo calcâneo do cuboide.

## Ossos sem acidente

A terminologia não dá nome a acidentes de 10 ossos, e a tela diz isso: capitato, semilunar, piramidal, pisiforme, trapezoide, os três cuneiformes, os sesamoides do pé e o processo xifoide.
