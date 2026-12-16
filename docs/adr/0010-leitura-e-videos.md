# ADR-0010: Leitura de PDF no app, marcações e vídeos

15/12/2026 · aceita

## Contexto

A fase 6 pede o leitor de PDF com marcações (plano mestre, seção 9) e vídeos curtos com legenda e transcrição (seção 5). Critérios: marcação volta no mesmo trecho depois de recarregar e em outra largura de tela; PDF privado não abre por link direto; PDF sem texto avisa que não dá para buscar.

Nenhuma fonte do acervo tem licença aberta: o guia tem direitos reservados e as aulas, o e-book e o roteiro não informam. Servir esses PDFs a quem estuda seria distribuir material de terceiro (regra 7 da governança).

## Decisão

1. **Leitura fechada por padrão, liberada pelo dono com motivo.** Cada fonte tem `reading` (`FECHADA` ou `LIBERADA`) e `reading_basis`. Liberar exige o motivo (licença aberta, autorização por escrito); um gatilho no banco recusa liberar sem ele. Quem estuda só vê fonte liberada; o dono vê todas, para conferir. A mudança fica na auditoria.
2. **O arquivo sai só pela API.** `GET /api/v1/library/{fonte}/file` exige sessão, decifra o arquivo do cofre na hora e responde `Cache-Control: private, no-store`, `Content-Security-Policy: sandbox` e `nosniff`. Fonte fechada responde 404, como se não existisse; sem sessão, 401. Não há endereço público nem previsível. O mesmo vale para os vídeos.
3. **Pedaços (`Range`).** O canal decifrável do Tink (`StreamingAead`) permite pular para qualquer ponto; o servidor responde 206 com o trecho pedido. O vídeo pula para qualquer momento sem baixar tudo. O leitor de PDF baixa o arquivo inteiro pela API, porque assim a renovação da sessão (10 minutos) passa pelo cliente; o servidor aceita pedaços para quando isso mudar.
4. **pdf.js no navegador**, carregado só na página do leitor. Desenha a página no canvas e põe a camada de texto do próprio pdf.js por cima, para selecionar. Links internos do PDF não são renderizados.
5. **Âncora do destaque pelo texto.** O destaque guarda a página, a citação, até 32 caracteres antes e depois, e a posição (início e fim) no texto da página, contado como o `textContent` da camada de texto. Para desenhar, o app procura a citação: primeiro na posição guardada; se não bater, a ocorrência cujo contexto bate, e no empate a mais perto da posição antiga. Os retângulos saem do `Range` do navegador a cada desenho, em porcentagem da página. Por isso o destaque volta no mesmo trecho em qualquer largura ou zoom. Se a citação não estiver no texto (outra versão do arquivo), o destaque não é desenhado errado: a tela avisa e ele continua na lista.
6. **Página sem texto** (imagem) não aceita destaque nem entra na busca. O app sabe quais são pelo texto extraído no envio (PDFBox) e pela camada de texto do pdf.js, e avisa nos dois lugares. Marcador de página funciona em qualquer página.
7. **Vídeo é conteúdo do dono**: vai ao ar com arquivo MP4 ou WebM (conferido pelo começo do arquivo, não pelo nome), origem, licença ou autorização e legenda em português em WebVTT. Vídeo sem fala é marcado assim e dispensa a legenda. A transcrição pesquisável sai da própria legenda. O arquivo fica cifrado no mesmo cofre dos PDFs; a legenda, no banco.
8. **Dados de cada pessoa** (destaques, marcadores, progresso do vídeo, favoritos, notas por momento) ficam no módulo `library`, ligados à conta com apagamento em cascata, e entram na exportação. Ninguém lê nem muda o de outra pessoa; identificador reaproveitado por outra conta é recusado sem revelar nada.

## Consequências

- Enquanto nenhuma fonte for liberada, quem estuda não lê PDF no app. A liberação é decisão e responsabilidade do dono, com o motivo registrado.
- PDF grande demora para abrir no celular, porque vem inteiro. Se virar problema, o leitor passa a pedir pedaços com renovação de sessão própria.
- Streaming adaptativo (HLS/DASH) não foi feito: vídeo curto com `Range` basta para o volume de hoje (plano, 5.3).

## Alternativas descartadas

- **Servir o PDF como arquivo estático** com nome difícil de adivinhar: seria link direto público, contra o critério da fase.
- **Guardar o destaque só por coordenadas** na página: muda com a largura e com o zoom.
- **Sobrepor marcações a fontes fechadas para o aluno**: sem o arquivo, não há onde marcar.
