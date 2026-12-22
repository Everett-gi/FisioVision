# ADR-0011: Mapas mentais e linhas do tempo

15/12/2026 · aceita

## Contexto

A fase 7 pede mapas mentais e linhas do tempo (plano mestre, seção 7). Critérios: os dois têm versão em lista, e toda ligação diz o que significa. O plano também avisa para não confundir proximidade visual com causalidade: relação entre conceitos precisa de significado documentado e, quando necessário, fonte.

O acervo não traz linha do tempo. Traz, nas fichas publicadas, a inervação de cada músculo com a página.

## Decisão

1. **Um tipo de conteúdo, duas formas**: `diagram` (mapa ou linha do tempo) com versões em `diagram_version`, como a questão. Rascunho até o dono publicar; versão publicada não muda (gatilho); versão nova não tira a anterior do ar.
2. **Ligação com significado.** Toda ligação do mapa tem rótulo ("inerva", "é parte de") e não vai ao ar sem ele. A ligação marcada como hierarquia (pai e filho) organiza o mapa e pode vir sem fonte. A relação cruzada é afirmação: precisa de fonte e página. Nota de conceito também. Evento da linha do tempo, sempre.
3. **Hierarquia verificada.** Cada nó tem no máximo um pai, o nó central não tem pai, e todo nó se liga ao central. Sem isso não publica, porque a versão em lista não teria onde pôr o nó.
4. **Versão em lista é a leitura principal.** O mapa abre em desenho (SVG, pai à esquerda, filhos à direita, relações cruzadas tracejadas), mas a mesma árvore sai em lista aninhada com botões de abrir e recolher, a ligação escrita antes de cada filho ("inerva → Músculo"), as relações e as fontes. Busca, ramos abertos e recolhidos valem para as duas. O desenho é complemento visual (escondido do leitor de tela); a lista é a alternativa textual que o plano pede.
5. **Cores com nome.** Cada nó tem um grupo (conceito, estrutura, nervo, função, avaliação, técnica, outro) com cor de fundo clara, borda escura e texto escuro, e a legenda escreve o nome do grupo. Na lista, o grupo aparece em texto ao lado do nome.
6. **Linha do tempo em lista ordenada**, que já é a forma acessível: ano de início (e de fim, se for período), a data como a fonte escreve, marco destacado, filtro por assunto e por período, detalhes abrindo com a fonte.
7. **Mapa de inervação gerado das fichas**, em rascunho, um por região: cada nervo é o texto publicado da ficha (agrupado só quando é o mesmo texto, sem acento e sem caixa), ligado aos músculos com a página da ficha. Gerar de novo atualiza o rascunho, ou cria um novo, só se o conteúdo mudou. O dono confere antes de publicar, porque textos diferentes podem nomear o mesmo nervo.
8. **Unidade da linha do tempo** (acrescentado em 22/12/2026). A linha conta em anos do calendário, que é o padrão, ou em meses, semanas ou dias, para as fases da reabilitação. Fora do calendário, ela precisa dizer a partir de quando conta ("dia da cirurgia"), e não vai ao ar sem isso: "semana 6" sem ponto de partida leva a erro na clínica. A tela mostra a frase antes dos eventos.
9. **Leitura aberta**, como a ficha: mapa e linha do tempo publicados não pedem login. Edição só pelo dono.

## Consequências

- Linha do tempo só existe quando o dono trouxer fonte com datas; o app não inventa história da Fisioterapia.
- O mapa gerado separa "n. axilar" e "nervo axilar (C5–C6)" em dois nós: unir é decisão de conteúdo do dono, que pode editar o rascunho.
- Anotações privadas do aluno no mapa (opcionais no plano) ficaram de fora.

## Alternativas descartadas

- **Biblioteca de grafos pronta** (React Flow, Cytoscape): pesada para árvores pequenas, e o desenho precisaria de alternativa em lista de qualquer jeito.
- **Ligações sem rótulo para a hierarquia**: contraria o critério da fase.
