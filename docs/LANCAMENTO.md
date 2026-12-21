# Passo a passo do dono até o lançamento

O que só você pode fazer, na ordem que evita retrabalho. O repositório é público: nome, e-mail, senha e chave vão no `.env` do servidor, nunca aqui.

## 1. Conteúdo só de fontes abertas

Desde 21/12/2026, o app só usa fonte de licença aberta ([ADR-0013](adr/0013-so-fontes-abertas.md)). Aulas, apostilas sem autoria e livros de direitos reservados saem, inclusive como citação.

- [ ] **Buscar fontes de licença aberta.** Para cada uma: a licença escrita na obra (CC0, CC BY, CC BY-SA, ou CC BY-NC enquanto o app for gratuito e sem anúncio), título, autoria, endereço e o PDF. Por onde começar está no [ROADMAP](ROADMAP.md), em Pendências.
- [ ] **Diretriz de LCA** (Aspetar 2023, CC BY-NC 4.0): é a única fonte clínica aberta do acervo hoje. Envie o PDF em Administração → Fontes e libere a leitura.
- [ ] **Caso do joelho:** confira as páginas e publique. Os casos de tornozelo, lombar e ombro ficam sem publicar até ganharem fonte aberta.
- [x] **Controlador dos dados** e contato definidos. Entram pelo instalador, não aqui.
- [x] **Quantos alunos:** até 5 no começo.

## 2. Servidor, domínio, e-mail e Google

O passo a passo completo, com o que fazer quando dá erro, está em [INSTALACAO.md](INSTALACAO.md). Para começar sem servidor, no próprio computador: [COMPUTADOR.md](COMPUTADOR.md).

- [x] Domínio registrado.
- [x] Site no ar pelo computador, com Cloudflare e túnel ([COMPUTADOR.md](COMPUTADOR.md)).
- [ ] Servidor na nuvem, quando houver vaga ou orçamento.
- [ ] Domínio, remetente e chave SMTP na Brevo.
- [ ] Endereço de retorno e publicação no Google.
- [x] Instalador rodado.
- [ ] Chave do banco guardada num gerenciador de senhas.
- [ ] Primeira entrada com Google e verificação em duas etapas ligada.
- [ ] Primeira cópia de segurança no seu computador.

## 3. Antes de abrir para alunos

- [ ] **Revisão jurídica** do aviso de privacidade (`content/aviso-privacidade.json`) e do uso das fontes. Depois dela, `reviewedByLawyer` vira `true` e a marca de rascunho some.
- [ ] **Segundo fator na administração.** Sem mexer no código: entre só pelo Google, com verificação em duas etapas, e não crie senha no app. Um segundo fator próprio para quem usa senha continua sendo a maior lacuna ([ASVS.md](ASVS.md)).
- [ ] No GitHub: proteger a `main` (exigir o CI verde) e ligar as atualizações de segurança do Dependabot.
- [ ] Teste de intrusão por outra pessoa, se for abrir para muita gente.
- [ ] Um ensaio de restauração no servidor de verdade, com o seu backup.
