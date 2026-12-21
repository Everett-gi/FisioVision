# Análise técnica do plano mestre

14/12/2026

## O que havia

- Pasta com o plano mestre e 8 PDFs. Repositório no GitHub público e vazio.
- Máquina com JDK 21 e 25, Node 24, Python e uv. Sem Docker e sem Tesseract (OCR).

## As fontes

| Arquivo | Páginas | Serve para | Problema |
|---|---|---|---|
| Guia ilustrado do aparelho locomotor (EDUFRN, 2018) | 178 | Ossos, articulações, músculos | Direitos reservados. É a fonte mais sólida: tem ISBN e conselho editorial |
| Aulas 4 a 7, Morfofisiologia (2025.2) | 207 | Origem, inserção, ação e inervação, músculo a músculo | Slides de docente, sem autorização registrada |
| E-book de cinesiologia e avaliação postural | 109 | Avaliação postural | Sem autor nem referência. 20 páginas são só imagem |
| Roteiro prático dos músculos | 7 | Apoio | Sem autor nem instituição |
| Atlas do Corpo Humano | 15 | Nada, por enquanto | Todas as páginas são imagem. Precisa de OCR |

As aulas trazem cerca de 64 músculos com origem e inserção em formato regular. É material para os primeiros 250 cartões, todos como rascunho à espera de revisão.

As fontes cobrem anatomia e músculos. Não há material para questionários prontos, vídeos, casos clínicos, protocolos, linha do tempo ou escalas de avaliação.

## Críticas ao plano

1. "Escala de Rangos" aparece três vezes no plano como item obrigatório, e nenhuma das fontes a menciona. Pode ser amplitude de movimento, a escala de Rankin, a de Borg ou outra. Não criei nada com esse nome.
2. O plano pede 12 domínios e cerca de 45 tabelas. Criar tudo já seria modelar sem caso de uso. O banco cresce por migration, fase a fase.
3. Login com Apple exige conta paga de desenvolvedor, domínio com HTTPS e aceita só retorno em endereço público. Não dá para testar em `localhost`. O login Google e o local saem primeiro.
4. O repositório é público e o plano fala em conteúdo. Livro e slide de terceiro não podem ir para lá. `Fontes/` está no `.gitignore`, e o app guarda citação, não cópia.
5. SQLite resolve o cenário de uma instância. Não resolve várias réplicas. O limite e a saída estão na [ADR-0002](adr/0002-sqlite.md).
6. Offline foi descartado por ora. Sem regra de conflito para revisão de cartão, modo offline perde estudo do aluno. Volta à mesa depois da fase 4.

## Riscos

| Risco | Chance | Estrago | O que já foi feito | O que falta |
|---|---|---|---|---|
| Conteúdo errado publicado | média | alto | O banco recusa nome em português sem fonte, página e estado editorial | Feito na fase 3: nada vai ao ar sem você conferir com a página |
| Direito autoral das fontes | alta | alto | Arquivos fora do git, direitos de cada fonte à vista no app | Autorização do docente das aulas |
| Perda da chave do banco | baixa | total | Aviso em OPERATIONS e no `.env.example` | Guardar a chave em cofre, fora do servidor |
| Espelho dos modelos 3D sair do ar | média | baixo | SHA-256 conferido, app funciona sem 3D, aceita espelho próprio | Hospedar cópia nossa |
| 3D pesado em celular fraco | média | médio | Camadas sob demanda, renderização só quando algo muda | Medir em aparelho real |
| Driver SQLite cifrado é um fork mantido por poucos | baixa | médio | Formato SQLCipher 4, que outras ferramentas abrem | Acompanhar versões pelo Dependabot |

## Ferramentas

| Ferramenta | Situação | Uso |
|---|---|---|
| Superpowers | instalada | Exploração do pedido e verificação antes de dar por pronto |
| Impeccable | não instalada | Li as regras no repositório oficial (v4.13.8) e apliquei na direção visual. Não rodei o executável que ela baixa, então a auditoria automática dela não aconteceu |
| Humanizer | instalada | Textos da interface e destes documentos |
| Firecrawl | conectado | Não foi preciso: versões vieram direto do Maven Central, npm e GitHub |
| Playwright e axe | instalados no projeto | 30 testes de navegador, com acessibilidade |
| anatomed-mcp | usado como fonte de dados | Modelos e catálogo. O servidor MCP em si serve a um chat, não ao app ([ADR-0006](adr/0006-laboratorio-3d.md)) |
| Figma, Vercel, Supabase | conectados | Sem função aqui |

## O que preciso de você

Agora, para a fase 3 andar:

1. O que é a "Escala de Rangos" e de qual material ela vem.
2. ~~Quem vai revisar o conteúdo~~: decidido em 15/12/2026, é você (ADR-0008).
3. Se há autorização do docente para usar as aulas 4 a 7.
4. De onde vieram o e-book de cinesiologia e o roteiro prático.

Depois:

5. Login Google: um projeto no Google Cloud com credencial OAuth (o código está pronto).
6. Login Apple: conta Apple Developer paga e um domínio.
7. E-mail: um serviço SMTP (Brevo, Amazon SES, o da instituição). Sem ele, só entra quem usa Google.
8. Privacidade: nome e contato do controlador dos dados, e revisão jurídica do aviso.
9. Publicação (fase 9): servidor e domínio.
10. Conteúdo para as fases 6 a 8: vídeos, os PDFs das diretrizes (sem eles não há página para citar) e relatos de caso publicados.
