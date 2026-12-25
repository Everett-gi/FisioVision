# Governança de conteúdo

## Regras

1. Nada acadêmico entra sem fonte e página. Para nomes anatômicos o banco já impede. A fonte tem licença CC0, domínio público, CC BY ou CC BY-SA, e o cadastro diz onde a permissão está: na obra, na página dela, no registro oficial ou na lei ([ADR-0013](adr/0013-so-fontes-abertas.md)).
2. Texto gerado por IA não é fonte.
3. Ficha nova, escrita na tela ou vinda com o app, fica "a conferir" e não aparece para quem estuda.
4. Só o dono do app publica, depois de conferir cada campo com a página da fonte (ADR-0008). Publicar sem fonte e página em todo campo preenchido é recusado.
5. Editar o que está no ar cria versão nova; a anterior fica no ar até a nova ser publicada. Reimportar o catálogo não desfaz nome conferido.
6. Conteúdo de demonstração leva a marca `DEMO — NÃO É CONTEÚDO ACADÊMICO VALIDADO`. Hoje não há nenhum.
7. Arquivo de terceiro não vai para o git nem é servido pelo app sem autorização.
8. Cartão nasce em rascunho de uma ficha publicada e só entra no estudo quando o dono publica. A resposta do cartão é o texto da ficha publicada, com a fonte e a página dela: corrigir a ficha corrige o cartão.
9. Questão só vai ao ar com gabarito e fonte com página. A versão publicada não muda; tentativa já começada é corrigida pela versão que mostrou.
10. PDF de terceiro só abre no app quando o dono libera a leitura e registra o motivo (licença aberta ou autorização). Fechado, o app cita, não distribui. Livro de licença aberta com figura "usada com permissão" fica fechado: a licença não cobre a figura.
11. Vídeo só vai ao ar com origem, licença ou autorização e legenda em português (ou a marca de que não tem fala).
12. Mapa e linha do tempo: toda ligação diz o que significa; relação cruzada, nota de conceito e evento só vão ao ar com fonte e página.
13. Caso clínico e protocolo só vão ao ar com a revisão registrada: quem conferiu (uma pessoa ou a IA), quando e com quais páginas. Mudar o rascunho apaga a revisão. O banco recusa a publicação sem ela.
14. Caso é fictício ou tirado de relato publicado e citado. Dado de paciente real não entra, nem sem nome.
15. O que a fonte não diz não se completa: marca-se que ela não diz.

Estados: rascunho, em revisão, aprovado, publicado, arquivado.

## Como os nomes em português foram obtidos

As listas `tools/anatomia/*-pt.tsv` trazem a tradução do projeto para cada estrutura e cada acidente ósseo, e o número do termo na Terminologia Anatomica (TA2). O número foi conferido na lista aberta do Z-Anatomy, que traz o termo em latim, inglês e português. No app, a citação aparece como "item 2464", não como página.

Resultado: 1.819 conceitos com citação e 11 sem, que mostram o nome em latim ou inglês. Os 1.166 acidentes ósseos têm ponto no modelo: 482 vêm dos rótulos do Z-Anatomy, e 684 foram marcados pelo projeto (`tools/anatomia/pontos.tsv`).

A citação garante qual é a estrutura. A grafia é do projeto e às vezes difere da lista, que deixa parte dos nomes em latim ("Adutor brevis") ou usa outra forma ("Músculo grande dorsal" para o latíssimo do dorso). Costela, vértebra, metacarpo, metatarso, falange, dente e cartilagem costal sem termo próprio na TA2 citam o termo do grupo.

Em 25/12/2026, a pedido do dono, o Claude comparou os nomes com a lista, um por um, e viu cada ponto no desenho do osso. O que mudou, e onde o lugar é aproximado, está em [conferencia/laboratorio.md](conferencia/laboratorio.md). "Conferido", no laboratório, quer dizer isso: o nome bate com o termo citado. Só aparece no nome que está em `tools/anatomia/conferidos.tsv` com o mesmo número; nome novo ou mudado mostra "Aguarda revisão".

A região de cada músculo é agrupamento do projeto, para estudo. Por isso o trapézio está em tronco, e não em cabeça e pescoço. Quem revisar pode discordar.

## Incluir uma fonte

Em Administração → Fontes: "Nova fonte", preencha os dados e envie o PDF. O arquivo é conferido, lido página a página e guardado cifrado.

`content/fontes.json` é só a carga inicial: depois dela, o que vale é o que foi editado na tela. Um teste recusa fonte sem licença que sirva nesse arquivo.

## Conteúdo que vem com o app

`content/fichas`, `content/questoes`, `content/mapas`, `content/linhas-do-tempo`, `content/simulados`, `content/protocolos` e `content/casos` entram como rascunho quando o app sobe. Cada item entra uma vez: depois disso, vale o que você editou, e o que você descartou não volta. Se você já tem ficha de uma estrutura, a que vem com o app não entra por cima.

Corrigir um arquivo em `content/` não muda o que já entrou: a correção se faz na tela. A exceção são as fichas, os casos e os protocolos em rascunho em que você ainda não mexeu: eles acompanham o arquivo ([ADR-0017](adr/0017-conferencia-clinica-por-ia.md) e [ADR-0019](adr/0019-fichas-por-tipo.md)). Item novo no arquivo entra na próxima vez que o app subir.

## Fichas

Cada estrutura tem um tipo, e cada tipo tem os seus campos ([ADR-0019](adr/0019-fichas-por-tipo.md)). Regras de quem escreve:

- frases curtas, no máximo três por campo, e primeiro o que serve para a fisioterapia
- campo sem fonte fica vazio e vai para a lista do lote, em `docs/conferencia`
- quando a fonte só fala do grupo, a ficha diz de que grupo ela fala
- livro antigo, em domínio público, só entra junto com uma fonte atual que diga o mesmo

Ficha conferida por IA mostra o selo: "Conferido com base nas fontes presentes no acervo." ([ADR-0020](adr/0020-frase-do-selo.md)) Vale para o arquivo que ela leu: quem mudar um arquivo de `content/fichas` compara de novo com as fontes e roda `node tools/conferencia/assinar.mjs AAAA-MM-DD arquivo.json`. Texto que você editar na tela perde o selo.

## Tirar fonte sem licença

Administração → Fontes mostra, no alto, "Fontes que não servem": as que não têm licença que deixe adaptar e vender. Cada uma diz o que ainda a segura. O botão apaga só as que nada segura, com o PDF guardado no servidor, os destaques de quem estudou nele e o rascunho de caso que veio com o app e ninguém editou. O banco é copiado antes.

O que você publicou ou escreveu nunca é apagado: troque a fonte ali, ou descarte o rascunho, e volte. Uma versão antiga de conteúdo já publicado também segura a fonte.

## Cartões

Publicar uma ficha cria, em Administração → Cartões, um rascunho para cada campo que tem pergunta curta: origem, inserção, ação e inervação, no músculo; de onde sai, o que move, o que sente e a lesão, no nervo; e assim por diante. Observação, "na fisioterapia", ramos, partes e trajeto não viram cartão. A ficha que o arquivo marca com `"cards": false` é só para ler: cartão é das estruturas principais ([ADR-0019](adr/0019-fichas-por-tipo.md)). Fichas publicadas antes disso ganham os seus com "Gerar cartões das fichas publicadas".

Na aba "A conferir", marque os cartões e publique. Cartão cuja ficha saiu do ar, ou perdeu o campo, some do estudo sozinho e aparece com aviso.

Ao publicar uma versão nova de ficha, há a opção "Esta edição muda o que se estuda". Deixe desmarcada para correção de digitação: cada aluno mantém o progresso. Marque quando o conteúdo mudou de fato: os cartões dos campos alterados voltam a ser novos para todos, e o histórico antigo fica guardado.

## Questões

Em Administração → Questões há dois caminhos:

- Escrever: escolha o tipo (escolha única, múltipla seleção, verdadeiro ou falso, ordenação, associação, resposta curta), escreva o enunciado, marque o gabarito e cite fonte e página. A explicação de cada alternativa é opcional e aparece na correção.
- Gerar das fichas: publicar uma ficha de músculo cria rascunhos de questão de escolha única, um por campo citado. A alternativa certa é o campo da estrutura; as erradas são o mesmo campo de outras estruturas, de preferência da mesma região, e cada uma cita a ficha de onde veio. Texto parecido demais com a certa não entra como errada. Mesmo assim, confira: duas fichas podem dizer a mesma coisa com palavras diferentes, e aí a questão teria duas certas.

Quando uma ficha usada por questão gerada é publicada de novo com texto diferente, a questão ganha um rascunho com o texto novo. A versão no ar continua até você conferir. Editar o texto de uma questão gerada a desliga da ficha.

Resposta curta só serve quando há resposta objetiva: o app compara sem acento, maiúscula e pontuação, e mais nada. Pergunta aberta, que pede avaliação, não entra.

Simulado (Administração → Simulados) é uma lista fixa de questões publicadas, com tempo opcional. Quem estuda faz em modo prova e vê a correção ao finalizar. Descartar uma questão que nunca foi ao ar também a tira dos simulados.

## Leitura de PDF

Em Administração → Fontes, abra a fonte e use "Leitura no app". Liberar pede o motivo: a licença (por exemplo, CC BY 4.0) ou a autorização por escrito de quem tem o direito, com data. O motivo aparece no acervo para quem lê. Fechar a leitura tira o PDF do app na hora; as marcações das pessoas ficam guardadas.

## Vídeos

Em Administração → Vídeos: crie, envie o arquivo (MP4 ou WebM, até 100 MB), cole ou envie a legenda em WebVTT, diga a origem e a licença ou autorização, marque os capítulos e publique. Cuidados ou contraindicações só entram na descrição com fonte citada.

## Mapas e linhas do tempo

Em Administração → Mapas: crie um mapa ou uma linha do tempo. No mapa, cada ligação tem o que ela significa ("inerva", "é parte de"); marque "Na hierarquia" para as ligações de pai e filho, que organizam o mapa. Ligação fora da hierarquia é relação cruzada e precisa de fonte e página, como a nota de um conceito. Na linha do tempo, cada evento tem ano, título e fonte com página; o rótulo da data pode seguir a fonte ("década de 1950").

"Gerar mapas de inervação" cria, em rascunho, um mapa por região a partir das fichas publicadas. Cada nervo é o texto da ficha; textos diferentes para o mesmo nervo ficam separados até você unir no rascunho.

## Casos clínicos

Em Administração → Casos: crie, diga de onde vem a história e monte as etapas.

- **Fictício**: os dados da história ("pessoa de 30 anos") são marcados como inventados e aparecem assim para quem estuda. Tudo que não for dado inventado é afirmação e precisa de fonte e página.
- **Relato publicado**: cite o relato, com a página. Toda informação cita a página dela; não há dado inventado.

Cada etapa pode ter uma decisão. A rubrica é fixa e aparece para quem estuda:

| Avaliação | Quando usar |
|---|---|
| Adequada | A fonte citada apoia esta escolha neste ponto do caso |
| Parcialmente adequada | Faz sentido, mas é incompleta ou vem fora de hora, segundo a fonte |
| Inadequada | A fonte não apoia esta escolha neste ponto do caso, ou a contraindica |

Toda opção explica a avaliação e cita a página, inclusive as inadequadas.

## Protocolos de exercícios

Em Administração → Protocolos: escolha a diretriz, diga para que condição ela descreve o protocolo e a força da evidência, e monte as fases. Em cada exercício, inclua só os parâmetros que a fonte traz, cada um com a página. A tela mostra a quem estuda o que ficou sem registro.

Use "Falta evidência, segundo a fonte" quando os autores apontam a lacuna, como a diretriz de reabilitação de LCA faz com volume, intensidade e critérios de progressão. Escreva a ressalva e cite a página. Não apresente como protocolo fechado o que a fonte apresenta como recomendação.

Escreva com suas palavras. O app resume e cita; cada texto tem limite de 800 letras.

## Revisão registrada

Com o rascunho completo e salvo, a parte "Revisão" lista cada página citada, com tudo que ela sustenta. Abra a página ali mesmo (se o PDF foi enviado) ou no seu exemplar, compare e marque. Em caso clínico, confirme também que nada identifica uma pessoa real. "Registrar revisão" guarda seu nome, a data e as páginas. Só depois aparece "Publicar".

As revisões de todas as versões ficam na página do caso ou do protocolo. Quem estuda vê a data e as páginas conferidas, sem o seu nome.

Os casos e protocolos que vêm com o app já chegam com a conferência feita por IA. O selo diz: "Conferido com base nas fontes presentes no acervo." Dentro dele, a tela explica que foi a IA que comparou. Você pode publicar assim ou clicar em "Conferir eu mesmo"; aí o selo passa a dizer que foi você. O que foi comparado e o que mudou está em [conferencia/clinica.md](conferencia/clinica.md).

A conferência da IA vale para o texto que ela leu. Quem mudar um arquivo de `content/casos` ou `content/protocolos` compara de novo com as fontes e roda `node tools/conferencia/assinar.mjs AAAA-MM-DD id`. Sem isso, o arquivo entra sem revisão e o teste falha. Rascunho que você não editou, não conferiu e não publicou acompanha o arquivo quando o app é atualizado ([ADR-0017](adr/0017-conferencia-clinica-por-ia.md)).

Escalas de avaliação (como a amplitude de movimento por goniometria e a escala de força de Daniels) ainda não têm cartão: precisam de página citada numa fonte do acervo, e de um tipo de cartão de pergunta livre, que não existe ainda. Questão sobre escala segue a mesma regra: sem página citada, não entra.
