# Passo a passo do dono até o lançamento

O que só você pode fazer, na ordem que evita retrabalho. O repositório é público: nome, e-mail, senha e chave vão no `.env` do servidor, nunca aqui.

## 1. Agora, sem gastar

- [ ] **PDFs das diretrizes.** Baixe e guarde em `Fontes/` (fora do git). O endereço de cada uma está em Acervo → "Ver a origem".
  - Reabilitação de LCA, Aspetar 2023: licença CC BY-NC 4.0, dá para liberar a leitura no app. **Comece por ela.**
  - Lombalgia, JOSPT 2021, e entorse de tornozelo, JOSPT 2021: a página 1 de cada uma autoriza reproduzir e distribuir para fins educacionais. É a base para liberar a leitura.
  - Tendinopatia do manguito, JOSPT 2025: PDF no site da revista. Direitos reservados: o app cita, não libera a leitura.
- [x] **Casos.** Quatro casos fictícios prontos como rascunho, com página em cada afirmação. Falta você conferir e publicar.
- [ ] **Autorização das aulas 4 a 7.** Por escrito, do docente. Modelo de mensagem no fim desta página.
- [x] **Controlador dos dados** e contato definidos. Entram pelo instalador, não aqui.
- [x] **Quantos alunos:** até 5 no começo.

O servidor começa com banco novo, já com as fontes e os casos. O mais simples é pôr o conteúdo direto nele. Também dá para escrever no computador e levar depois (OPERATIONS.md, "Levar o conteúdo do computador para o servidor").

- [ ] Envie cada PDF em Administração → Fontes.
- [ ] Nas aulas, use "Extrair rascunhos de ficha" e complete em Administração → Conteúdo o que vier vazio.
- [ ] Crie o protocolo de LCA em Administração → Protocolos, confira página por página e publique.

## 2. Servidor, domínio, e-mail e Google

O passo a passo completo, com o que fazer quando dá erro, está em [INSTALACAO.md](INSTALACAO.md). Para começar sem servidor, no próprio computador: [COMPUTADOR.md](COMPUTADOR.md).

- [x] Domínio registrado.
- [ ] Servidor criado e portas abertas.
- [ ] Domínio apontando para o servidor.
- [ ] Domínio, remetente e chave SMTP na Brevo.
- [ ] Endereço de retorno e publicação no Google.
- [ ] Instalador rodado e chave do banco guardada fora do servidor.
- [ ] Primeira entrada com Google e verificação em duas etapas ligada.
- [ ] Primeira cópia de segurança no seu computador.

## 3. Antes de abrir para alunos

- [ ] **Revisão jurídica** do aviso de privacidade (`content/aviso-privacidade.json`) e do uso das fontes. Depois dela, `reviewedByLawyer` vira `true` e a marca de rascunho some.
- [ ] **Segundo fator na administração.** Sem mexer no código: entre só pelo Google, com verificação em duas etapas, e não crie senha no app. Um segundo fator próprio para quem usa senha continua sendo a maior lacuna ([ASVS.md](ASVS.md)).
- [ ] No GitHub: proteger a `main` (exigir o CI verde) e ligar as atualizações de segurança do Dependabot.
- [ ] Teste de intrusão por outra pessoa, se for abrir para muita gente.
- [ ] Um ensaio de restauração no servidor de verdade, com o seu backup.

## Modelo de mensagem para o docente

> Olá, professor(a). Montei um aplicativo de estudo de Fisioterapia, o FisioVision. Cada informação mostra a fonte e a página de onde saiu. Gostaria da sua autorização para usar os slides das aulas 4 a 7 de Morfofisiologia dos Sistemas I (2025.2):
>
> 1. citar o conteúdo, com seu nome e o número do slide;
> 2. mostrar o arquivo dentro do aplicativo, só para quem tem conta.
>
> Pode autorizar as duas coisas, só a primeira ou nenhuma. Se autorizar, responda a esta mensagem dizendo qual, e como prefere ser citado(a). Você pode mudar de ideia quando quiser, e eu tiro o material do ar.

Guarde a resposta. Em Administração → Fontes → "Leitura no app", registre a data e o que foi autorizado.
