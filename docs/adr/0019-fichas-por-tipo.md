# ADR-0019: Ficha para todo tipo de estrutura

25/12/2026 · aceita. Muda a ADR-0008 (os campos da ficha) e a ADR-0005 (o que vira cartão). Leva para as fichas o selo da [ADR-0017](0017-conferencia-clinica-por-ia.md).

## Contexto

O laboratório tem 1.830 estruturas e só 157 tinham ficha. A ficha só tinha campos de músculo: origem, inserção, ação, inervação e observação. O dono pediu ficha para todas e aprovou os campos, os lotes, o selo da IA e cartões só das estruturas principais.

## Decisão

1. **Doze tipos, cada um com os seus campos.** Músculo, nervo, cérebro e medula, artéria, veia, órgão, articulação e ligamento, osso, linfonodo, glândula, fáscia com bolsa e bainha, pele e região. O tipo fica na ficha (`content_item.ficha_type`) e a lista de campos, no código (`FichaType`). O servidor recusa campo que não é do tipo.
2. **"Na fisioterapia" vem primeiro** em todo tipo novo, e só existe quando há fonte.
3. **Músculo não muda.** As fichas que já estão no ar guardam os mesmos campos, textos, cartões e progresso.
4. **Ficha de grupo.** Quando a fonte só fala do grupo ("discos intervertebrais"), a ficha diz isso a quem lê (`group_name`). Quando a fonte só diz de onde o ramo vem, a ficha só diz isso. Sem fonte, não há ficha.
5. **Cartão só das principais.** O arquivo marca com `"cards": false` a ficha que é só para ler. Com todas, seriam uns 5.000 cartões, ou 250 dias a 20 por dia. Quem estuda pode escolher um sistema.
6. **Questão automática só de músculo.** Nos outros tipos, duas fichas dizem quase o mesmo com outras palavras, e a questão teria duas certas.
7. **O selo da IA vale para fichas.** `content/conferencia-fichas.json` guarda o dia e o SHA-256 de cada arquivo que a IA leu com as fontes. Mudou o arquivo, a conferência cai e o teste falha até alguém conferir de novo e rodar `tools/conferencia/assinar.mjs`. Texto editado na tela também perde o selo. As 157 antigas não têm selo até alguém reler.
8. **Rascunho intocado acompanha o arquivo**, como nos casos: correção num lote chega a quem já tem o rascunho.
9. **A lista de fichas vai leve.** O laboratório e a leitura baixam só quais estruturas têm ficha, e o texto vem quando ela abre.
10. **Livro antigo nunca vem sozinho.** Obra em domínio público só entra num campo junto com uma fonte atual que diga o mesmo. O teste confere.

## Consequências

- A tabela de cartões foi refeita (`V16`), porque a lista de campos estava num CHECK. A migração confere que nenhum cartão, revisão ou progresso se perdeu, e desfaz tudo se algo não bater.
- Nem toda estrutura vai ter ficha: onde não há fonte aberta, o lugar fica vazio, e cada lote traz a lista.

## Alternativas descartadas

- **Um campo livre só ("descrição").** Não dá cartão, nem deixa comparar duas artérias.
- **Um tipo por sistema.** O coração e a artéria são do mesmo sistema e não cabem nos mesmos campos.
- **Uma ficha por grupo, ligada a várias peças.** Muda o modelo de dados todo, e a pessoa perderia o que é próprio de cada peça.
