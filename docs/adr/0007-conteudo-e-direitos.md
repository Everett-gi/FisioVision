# ADR-0007: conteúdo é dado, com citação; arquivo de terceiro fica fora do git

Aceita em 14/12/2026. Desde 21/12/2026, a [ADR-0013](0013-so-fontes-abertas.md) só admite fonte de licença aberta; o resto desta decisão continua.

## Contexto

O repositório é público. As fontes são um livro com direitos reservados, slides de um docente e apostilas sem autoria.

## Decisão

- `Fontes/` está no `.gitignore`. O repositório guarda referência, hash e página.
- `content/*.json` é a carga inicial, lida ao iniciar e sem duplicar. Na taxonomia a carga só acrescenta: depois dela, quem edita pelo app manda.
- O banco exige fonte, página e estado para nome em português. A regra vale até para quem mexer direto no banco.
- Nome revisado por gente não é sobrescrito por nova importação.

## Consequência

Textos extraídos das fontes (origem, inserção, ação) também não vão para o git. Na fase 3 a extração roda no servidor, a partir do arquivo enviado, e grava rascunho no banco.
