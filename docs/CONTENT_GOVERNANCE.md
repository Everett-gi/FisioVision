# Governança de conteúdo

## Regras

1. Nada acadêmico entra sem fonte e página. Para nomes anatômicos o banco já impede.
2. Texto gerado por IA não é fonte.
3. Ficha nova, escrita à mão ou extraída do PDF, fica "a conferir" e não aparece para quem estuda.
4. Só o dono do app publica, depois de conferir cada campo com a página da fonte (ADR-0008). Publicar sem fonte e página em todo campo preenchido é recusado.
5. Editar o que está no ar cria versão nova; a anterior fica no ar até a nova ser publicada. Reimportar o catálogo não desfaz nome conferido.
6. Conteúdo de demonstração leva a marca `DEMO — NÃO É CONTEÚDO ACADÊMICO VALIDADO`. Hoje não há nenhum.
7. Arquivo de terceiro não vai para o git nem é servido pelo app sem autorização.
8. Cartão nasce em rascunho de uma ficha publicada e só entra no estudo quando o dono publica. A resposta do cartão é o texto da ficha publicada, com a fonte e a página dela: corrigir a ficha corrige o cartão.
9. Questão só vai ao ar com gabarito e fonte com página. A versão publicada não muda; tentativa já começada é corrigida pela versão que mostrou.
10. PDF de terceiro só abre no app quando o dono libera a leitura e registra o motivo (licença aberta ou autorização). Fechado, o app cita, não distribui.
11. Vídeo só vai ao ar com origem, licença ou autorização e legenda em português (ou a marca de que não tem fala).
12. Mapa e linha do tempo: toda ligação diz o que significa; relação cruzada, nota de conceito e evento só vão ao ar com fonte e página.
13. Caso clínico e protocolo só vão ao ar com a revisão registrada: quem conferiu, quando e com quais páginas. Mudar o rascunho apaga a revisão. O banco recusa a publicação sem ela.
14. Caso é fictício ou tirado de relato publicado e citado. Dado de paciente real não entra, nem sem nome.
15. O que a fonte não diz não se completa: marca-se que ela não diz.

Estados: rascunho, em revisão, aprovado, publicado, arquivado.

## Como os nomes em português foram obtidos

A lista em `tools/anatomia/termos-pt.tsv` propõe a tradução de cada estrutura do modelo. O programa `localizar_termos.py` procura o termo nos PDFs e só aceita se achar, guardando a página em que ele é mais bem tratado. Osso é buscado só no capítulo de ossos do guia, porque "trapézio" também é músculo.

Resultado: 161 conceitos com citação e 562 sem, que mostram o nome em latim.

O programa garante que o termo está na página. Não garante que a correspondência com a malha 3D está certa, e por isso os 161 aguardam revisão humana. Numeração de costelas, vértebras, metacarpos e metatarsos cita a página que descreve o conjunto.

A região de cada músculo segue o agrupamento das aulas. Por isso o trapézio está em tronco, e não em cabeça e pescoço. Quem revisar pode discordar.

## Incluir uma fonte

Em Administração → Fontes: "Nova fonte", preencha os dados e envie o PDF. O arquivo é conferido, lido página a página e guardado cifrado.

Para fonte de aula com músculos descritos em "Origem:", "Inserção:", "Ação:" e "Inervação:", use "Extrair rascunhos de ficha". Cada rascunho cita a página de onde saiu. Página com dois músculos vira rascunho vazio, para preencher à mão.

`content/fontes.json` é só a carga inicial: depois dela, o que vale é o que foi editado na tela. Ela registra o hash dos PDFs do acervo sem guardar o arquivo; enviar o mesmo PDF pela tela completa esse registro, e as citações continuam valendo.

## Cartões

Publicar uma ficha cria, em Administração → Cartões, um rascunho para cada campo preenchido (origem, inserção, ação, inervação). A observação não vira cartão. Fichas publicadas antes disso ganham os seus com "Gerar cartões das fichas publicadas".

Na aba "A conferir", marque os cartões e publique. Cartão cuja ficha saiu do ar, ou perdeu o campo, some do estudo sozinho e aparece com aviso.

Ao publicar uma versão nova de ficha, há a opção "Esta edição muda o que se estuda". Deixe desmarcada para correção de digitação: cada aluno mantém o progresso. Marque quando o conteúdo mudou de fato: os cartões dos campos alterados voltam a ser novos para todos, e o histórico antigo fica guardado.

## Questões

Em Administração → Questões há dois caminhos:

- Escrever: escolha o tipo (escolha única, múltipla seleção, verdadeiro ou falso, ordenação, associação, resposta curta), escreva o enunciado, marque o gabarito e cite fonte e página. A explicação de cada alternativa é opcional e aparece na correção.
- Gerar das fichas: publicar uma ficha cria rascunhos de questão de escolha única, um por campo citado. A alternativa certa é o campo da estrutura; as erradas são o mesmo campo de outras estruturas, de preferência da mesma região, e cada uma cita a ficha de onde veio. Texto parecido demais com a certa não entra como errada. Mesmo assim, confira: duas fichas podem dizer a mesma coisa com palavras diferentes, e aí a questão teria duas certas.

Quando uma ficha usada por questão gerada é publicada de novo com texto diferente, a questão ganha um rascunho com o texto novo. A versão no ar continua até você conferir. Editar o texto de uma questão gerada a desliga da ficha.

Resposta curta só serve quando há resposta objetiva: o app compara sem acento, maiúscula e pontuação, e mais nada. Pergunta aberta, que pede avaliação, não entra.

Simulado (Administração → Simulados) é uma lista fixa de questões publicadas, com tempo opcional. Quem estuda faz em modo prova e vê a correção ao finalizar.

## Leitura de PDF

Em Administração → Fontes, abra a fonte e use "Leitura no app". Liberar pede o motivo: a licença (por exemplo, CC BY 4.0) ou a autorização por escrito de quem tem o direito, com data. O motivo aparece no acervo para quem lê. Fechar a leitura tira o PDF do app na hora; as marcações das pessoas ficam guardadas.

Hoje nenhuma fonte do acervo tem licença aberta. As aulas 4 a 7 dependem da autorização do docente.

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

Escalas de avaliação (como a amplitude de movimento por goniometria e a escala de força de Daniels) ainda não têm cartão: precisam de página citada numa fonte do acervo, e de um tipo de cartão de pergunta livre, que não existe ainda. Questão sobre escala segue a mesma regra: sem página citada, não entra.
