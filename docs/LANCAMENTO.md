# Passo a passo do dono até o lançamento

O que só você pode fazer, na ordem que evita retrabalho. O repositório é público: nome, e-mail, senha e chave vão no `.env` do servidor, nunca aqui.

## 1. Agora, sem gastar

- [ ] **PDFs das diretrizes.** Baixe e guarde em `Fontes/` (fora do git). O endereço de cada uma está em Acervo → "Ver a origem".
  - Reabilitação de LCA, Aspetar 2023: licença CC BY-NC 4.0, dá para liberar a leitura no app. **Comece por ela.**
  - Lombalgia, JOSPT 2021: texto aberto no PubMed Central, licença não confirmada.
  - Entorse de tornozelo, JOSPT 2021: PDF gratuito na Academy of Orthopaedic Physical Therapy.
  - Tendinopatia do manguito, JOSPT 2025: pode pedir acesso pela biblioteca da faculdade.
- [ ] **Relatos de caso.** De um a três, publicados, em PDF. Prefira revista de acesso aberto. Sem relato, dá para escrever caso fictício, com fonte em cada afirmação.
- [ ] **Autorização das aulas 4 a 7.** Por escrito, do docente. Modelo de mensagem no fim desta página.
- [ ] **Controlador dos dados.** Decida quem responde (seu nome ou o de uma empresa) e um e-mail só para isso. Sem os dois, o cadastro fica fechado.
- [ ] **Quantos alunos.** Um número de partida muda o tamanho do servidor e a revisão jurídica.

Já dá para digitar conteúdo no seu computador: ele vai para o servidor depois, com as revisões registradas (OPERATIONS.md, "Levar o conteúdo do computador para o servidor").

- [ ] Envie cada PDF em Administração → Fontes.
- [ ] Complete os 19 rascunhos de ficha vazios em Administração → Conteúdo.
- [ ] Crie o protocolo de LCA em Administração → Protocolos, confira página por página e publique.

## 2. Endereço e servidor

- [ ] **Domínio.** Registro.br, para `.com.br`.
- [ ] **Servidor.** Linux com Docker, 2 núcleos, 4 GB de memória e 40 GB de disco bastam (medição em OPERATIONS.md). Escolha região no Brasil, se houver.
- [ ] Aponte o domínio para o servidor e libere só as portas 80, 443 e a do SSH.
- [ ] **Chave do banco.** Gere com `openssl rand -hex 32` e guarde uma cópia num cofre de senhas. Sem ela, ninguém recupera o banco nem os backups.
- [ ] **Lugar para o backup** fora desse servidor.

## 3. E-mail

- [ ] Abra conta num serviço de envio (Brevo, Amazon SES ou o da instituição).
- [ ] Autentique o domínio nele: o serviço mostra os registros SPF e DKIM para criar no DNS. Sem isso, a confirmação de cadastro cai no spam.
- [ ] Preencha `FISIOVISION_SMTP_HOST`, `_PORT`, `_USER`, `_PASSWORD` e `FISIOVISION_MAIL_FROM` no `.env`.

## 4. Entrar com Google (opcional)

- [ ] No Google Cloud, crie um projeto e configure a tela de consentimento: nome do app, e-mail de suporte, seu domínio. Público externo, só os dados básicos (nome e e-mail).
- [ ] Crie um cliente OAuth do tipo aplicação web. Endereço de retorno: `https://SEU.DOMINIO/api/v1/auth/oauth2/callback/google`.
- [ ] Ponha o identificador e o segredo em `FISIOVISION_GOOGLE_CLIENT_ID` e `_SECRET`.
- [ ] Publique o app na tela de consentimento. Em modo de teste, só entra quem você cadastrar lá.

## 5. Antes de abrir para alunos

- [ ] **Revisão jurídica** do aviso de privacidade (`content/aviso-privacidade.json`) e do uso das fontes. Depois dela, `reviewedByLawyer` vira `true` e a marca de rascunho some.
- [ ] **Segundo fator na administração.** É a maior lacuna da verificação de segurança ([ASVS.md](ASVS.md)). Precisa da sua decisão.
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
