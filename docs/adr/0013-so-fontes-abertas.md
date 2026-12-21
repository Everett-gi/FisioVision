# ADR-0013: Só fontes de licença aberta

21/12/2026 · aceita. Substitui a parte da ADR-0007 que admitia livro de direitos reservados, slides de docente e apostila sem autoria como fonte citada.

## Contexto

Até aqui, o acervo misturava fontes abertas com aulas de docentes, apostilas sem autoria e livros de direitos reservados. O app citava essas fontes com a página e não mostrava o arquivo sem autorização.

O dono não vai conseguir a autorização das docentes. E o app vai para a Play Store, para fora do grupo de alunas. A decisão dele: o app só usa fonte de licença aberta.

## Decisão

1. **O que entra.** Fonte com licença que permite reproduzir e adaptar: CC0, domínio público, CC BY e CC BY-SA. CC BY-NC e CC BY-NC-SA entram enquanto o app for gratuito e sem anúncio. Se isso mudar, essas fontes são revistas antes.
2. **O que não basta.** Licença tem que estar escrita na obra ou na página oficial dela. Uma permissão "para fins educacionais" sem licença aberta não diz se pode adaptar nem por quanto tempo, então não entra. Material sem autoria ou sem licença identificada também não entra.
3. **Fonte fechada sai inteira.** Ela não é mais citada, nem para dar fonte a um fato. A afirmação que só tinha essa fonte sai do app ou ganha uma fonte aberta.
4. **O resto continua.** Página em toda afirmação, conferência do dono antes de publicar e aviso educacional (ADR-0008 e ADR-0012). A licença fica registrada na fonte (`rights`, `license`) e aparece no Acervo, com a atribuição que a licença pede.
5. **Texto próprio.** Fonte aberta permite adaptar, mas o app continua resumindo com palavras próprias e citando a página. Trecho longo só entra se a licença permitir e com a atribuição.

## O que muda

Levantamento de 21/12/2026:

| Onde | Hoje | Destino |
|---|---|---|
| Nomes em português do laboratório 3D | 161 nomes: 91 do "Guia ilustrado" (direitos reservados) e 70 das aulas 5 a 7 | Fonte aberta para cada nome, ou o nome sai e ficam o latim e o inglês do Z-Anatomy (CC BY-SA) |
| `content/fontes.json` | 21 fontes, só 2 com licença aberta: os modelos 3D (CC BY-SA) e a diretriz de LCA (CC BY-NC) | Só as abertas. A carga só acrescenta, então o banco que já está no ar precisa de limpeza à parte |
| Casos clínicos (`content/casos`) | Joelho cita a diretriz de LCA (CC BY-NC). Tornozelo, lombar e ombro citam diretrizes da JOSPT sem licença aberta | O do joelho fica. Os outros trocam de fonte ou saem |
| Testes automáticos | Usam as aulas e o guia como fonte de exemplo | Uma fonte de teste própria |

Os PDFs em `Fontes/` continuam fora do git e não vão para o app.

## Consequências

- O laboratório perde os nomes em português até cada um ganhar fonte aberta. É a perda mais visível.
- O conteúdo cresce mais devagar: cada fonte nova precisa de licença conferida antes de entrar.
- Fica mais fácil publicar na Play Store e abrir o app para mais gente sem pedir autorização a ninguém.
