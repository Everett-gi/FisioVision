# ADR-0001: React com Vite, como aplicação web responsiva

Aceita em 14/12/2026. O TanStack Router deu lugar ao React Router na [ADR-0015](0015-laboratorio-completo.md).

## Contexto

O app precisa de 3D com seleção de estruturas, PDF com marcação, vídeo legendado e bom uso no celular. Não há frontend anterior a preservar.

## Opções

| | React + Vite | SvelteKit | Flutter | Compose Multiplatform |
|---|---|---|---|---|
| 3D | three.js com integração madura | three.js, integração menor | fraco para malhas com seleção | experimental na web |
| PDF com marcação | PDF.js no DOM | PDF.js no DOM | depende de pacote pago ou limitado | sem opção madura |
| Acessibilidade na web | HTML nativo | HTML nativo | canvas com árvore paralela | canvas com árvore paralela |
| Tamanho inicial | 114 KB gzip medidos | menor | acima de 1 MB | acima de 1 MB |
| Manutenção | maior oferta de gente e bibliotecas | boa, menor | boa | nova |

Compose teria a vantagem de usar Kotlin nos dois lados. Perde por desenhar em canvas: seleção de texto, busca e leitor de tela em PDFs e textos longos ficam piores, e são metade do produto. Next.js foi descartado porque renderizar no servidor exigiria um segundo servidor sem ganho para uma área logada.

## Decisão

React 19, Vite, TypeScript. TanStack Router (rotas e parâmetros de URL tipados), TanStack Query (estado remoto), CSS Modules com tokens próprios, Biome para lint. Aplicativo de loja fica para depois; a API já serve a ele.

Sem biblioteca de componentes visual: ela traria a cara de template que o plano recusa. Quando entrarem diálogos e menus complexos, a base será React Aria, que não tem aparência própria.

## Consequências

- TypeScript 7 ainda não expõe a API que o gerador de tipos OpenAPI usa. O script `npm run api` roda com TypeScript 5 isolado.
- Offline não entra agora. Precisa antes de regra de conflito para revisões (fase 4).
