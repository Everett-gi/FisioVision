# Governança de conteúdo

## Regras

1. Nada acadêmico entra sem fonte e página. Para nomes anatômicos o banco já impede.
2. Texto gerado por IA não é fonte.
3. Conteúdo novo entra como "Aguarda revisão" e aparece assim para o aluno.
4. Só uma pessoa muda o estado para aprovado. Reimportar conteúdo não desfaz aprovação.
5. Conteúdo de demonstração leva a marca `DEMO — NÃO É CONTEÚDO ACADÊMICO VALIDADO`. Hoje não há nenhum.
6. Arquivo de terceiro não vai para o git nem é servido pelo app sem autorização.

Estados: rascunho, em revisão, aprovado, publicado, arquivado.

## Como os nomes em português foram obtidos

A lista em `tools/anatomia/termos-pt.tsv` propõe a tradução de cada estrutura do modelo. O programa `localizar_termos.py` procura o termo nos PDFs e só aceita se achar, guardando a página em que ele é mais bem tratado. Osso é buscado só no capítulo de ossos do guia, porque "trapézio" também é músculo.

Resultado: 161 conceitos com citação e 562 sem, que mostram o nome em latim.

O programa garante que o termo está na página. Não garante que a correspondência com a malha 3D está certa, e por isso os 161 aguardam revisão humana. Numeração de costelas, vértebras, metacarpos e metatarsos cita a página que descreve o conjunto.

A região de cada músculo segue o agrupamento das aulas. Por isso o trapézio está em tronco, e não em cabeça e pescoço. Quem revisar pode discordar.

## Incluir uma fonte

1. Ponha o arquivo em `Fontes/`.
2. Acrescente a entrada em `content/fontes.json` com hash, páginas e direitos.
3. Reinicie o backend.

A tela para isso chega na fase 3.
