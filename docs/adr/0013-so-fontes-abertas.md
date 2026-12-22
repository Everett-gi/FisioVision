# ADR-0013: Só fontes de licença aberta

21/12/2026 · aceita, com o item 2 mudado pelo dono no mesmo dia. Substitui a parte da ADR-0007 que admitia livro de direitos reservados, slides de docente e apostila sem autoria como fonte citada.

## Contexto

Até aqui, o acervo misturava fontes abertas com aulas de docentes, apostilas sem autoria e livros de direitos reservados. O app citava essas fontes com a página e não mostrava o arquivo sem autorização.

O dono não vai conseguir a autorização das docentes. E o app vai virar um APK instalado no celular, que pode circular além do grupo de alunas. A decisão dele: o app só usa fonte de licença aberta.

## Decisão

1. **O que entra.** Fonte com licença que permite reproduzir, adaptar e usar com fim comercial: CC0, domínio público, CC BY e CC BY-SA. CC BY-NC, CC BY-NC-SA e qualquer "proibida a venda" ficam de fora, porque o app tem plano pago ([ADR-0014](0014-planos.md)). CC BY-ND também fica de fora: não permite adaptar.
2. **Onde a permissão pode estar.** Em qualquer lugar oficial: no arquivo da obra, na página dela, no registro de uma base como o PMC, na política do órgão que publicou ou na lei. A primeira versão desta decisão exigia a licença escrita na obra; o dono tirou essa exigência. O cadastro da fonte diz onde a permissão foi lida. Continua fora o que não permite: uma autorização "para fins educacionais" não diz se pode adaptar nem vender, e material sem autoria ou sem permissão identificada também não entra.
3. **Fonte fechada sai inteira.** Ela não é mais citada, nem para dar fonte a um fato. A afirmação que só tinha essa fonte sai do app ou ganha uma fonte aberta.
4. **O resto continua.** Página em toda afirmação, conferência do dono antes de publicar e aviso educacional (ADR-0008 e ADR-0012). A licença fica registrada na fonte (`rights`, `license`) e aparece no Acervo, com a atribuição que a licença pede.
5. **Texto próprio.** Fonte aberta permite adaptar, mas o app continua resumindo com palavras próprias e citando a página. Trecho longo só entra se a licença permitir e com a atribuição.

## O que muda

Levantamento de 21/12/2026:

| Onde | Hoje | Destino |
|---|---|---|
| `content/fontes.json` | 21 fontes. Só os modelos 3D (CC BY-SA) servem. A diretriz de LCA é CC BY-NC e não serve com o plano pago | Só as que servem. A carga só acrescenta, então o banco que já está no ar precisa de limpeza à parte |
| Casos clínicos (`content/casos`) | Joelho cita a diretriz de LCA (CC BY-NC). Tornozelo, lombar e ombro citam diretrizes da JOSPT sem licença aberta | Os quatro trocam de fonte ou saem |
| Testes automáticos | Usam as aulas e o guia como fonte de exemplo | Uma fonte de teste própria |

Feito no mesmo dia: as fontes, os casos e os testes foram trocados, e o banco no ar tem uma tela para apagar o que não serve (Administração → Fontes). Os nomes em português do laboratório, que citavam as aulas, passaram a citar a lista de termos do Z-Anatomy; os nomes não mudaram.

Os PDFs em `Fontes/` continuam fora do git e não vão para o app.

**O laboratório 3D não muda**, por decisão do dono (que em 22/12/2026 pediu o laboratório novo, com fontes também abertas: [ADR-0015](0015-laboratorio-completo.md)): os modelos e o catálogo vêm do Z-Anatomy e do BodyParts3D, com licença CC BY-SA.

## Consequências

- O conteúdo cresce mais devagar: cada fonte nova precisa de licença conferida antes de entrar.
- A licença vale para a versão a que ela se refere. Obra que muda de licença, como o livro de anatomia da OpenStax (a edição atual é CC BY-NC-SA) e o Z-Anatomy (NC a partir de 2027), só serve na versão antiga, com a cópia que mostra a licença guardada.
- Fica mais fácil distribuir o APK e abrir o app para mais gente sem pedir autorização a ninguém.
