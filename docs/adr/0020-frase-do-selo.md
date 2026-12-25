# ADR-0020: A frase do selo

25/12/2026 · aceita. Muda o item 2 da [ADR-0017](0017-conferencia-clinica-por-ia.md) e o selo da [ADR-0019](0019-fichas-por-tipo.md).

## Decisão

O dono escolheu a frase do selo: "Conferido com base nas fontes presentes no acervo." Ela vale para ficha, caso e protocolo que a IA comparou com as fontes, no lugar de "Conferido por inteligência artificial com as fontes. Nenhum profissional de saúde revisou."

## Consequências

- O selo fechado não diz mais que foi a IA que conferiu, nem que nenhum profissional de saúde revisou.
- No caso e no protocolo, quem abre o selo ainda lê que a IA comparou o texto com as páginas, em que dia, e que ela pode errar. O aviso educacional continua no alto.
- Na ficha não há parte para abrir: a tela não diz quem conferiu.
- O registro no banco não muda: `clinical_review.method` e `content_version.ai_checked_on` continuam dizendo que foi a IA.
- A conferência feita por uma pessoa continua com a frase dela: "Conferido com as fontes em (dia), versão (n)."
