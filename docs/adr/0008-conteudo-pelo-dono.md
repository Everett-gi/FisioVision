# ADR-0008: conteúdo cuidado só pelo dono do app, sem professor

Aceita em 15/12/2026. Substitui a parte do plano mestre sobre professores (seções 1.3 e 12.5).

## Contexto

O plano mestre previa professor, revisor e administrador, e a fase 3 começou com uma área docente e a regra de que quem escreve não aprova. Ao ver essa área, o dono do projeto decidiu que ela não faz sentido: o app serve para estudar fisioterapia só com as fontes que ele adiciona.

## Decisão

- Dois papéis: Aluno e Admin. O Admin (o dono) cadastra fontes, envia os PDFs e cuida das fichas.
- Fluxo: rascunho → publicado → arquivado. Publicar é a conferência do dono.
- Continua sem exceção: nenhum campo vai ao ar sem fonte e página, e ficha extraída do PDF só aparece para quem estuda depois de conferida e publicada. Foi pedido explicitamente pelo dono.
- Versões continuam: editar o que está no ar cria versão nova, e a anterior fica no ar até a nova ser publicada.
- A migration `V4__sem_professor.sql` apaga os papéis Professor e Revisor. Quem tinha um deles passou a aluno. Rascunhos em revisão ou aprovados voltaram a "a conferir".

## Consequências

- Some a proteção de duas pessoas. A qualidade depende da conferência de uma pessoa só, com a página da fonte ao lado para ajudar.
- As permissões no banco continuam por ação (`conteudo:publicar`, `usuario:gerenciar`). Se um dia houver outro papel, basta criá-lo no banco.
- O aviso de privacidade mudou (versão 2026-12-15) porque falava em professores. Quem já tinha conta vê o pedido para ler a versão nova.
