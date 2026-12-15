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

Escalas de avaliação (como a amplitude de movimento por goniometria e a escala de força de Daniels) ainda não têm cartão: precisam de página citada numa fonte do acervo, e de um tipo de cartão de pergunta livre, que não existe ainda.
