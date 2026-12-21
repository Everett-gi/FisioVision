# Instalação no servidor, passo a passo

Do domínio comprado ao app no ar, sem pagar servidor. Conferido em 21/12/2026: preço e limite de serviço grátis mudam, então olhe a página oficial se algo não bater.

O repositório é público. Senha, chave, e-mail e nome ficam só no `.env` do servidor.

Troque `SEU.DOMINIO` pelo domínio e `IP` pelo endereço do servidor.

## 1. Servidor grátis na Oracle

A conta grátis dá, sem prazo para acabar: até 2 núcleos ARM e 12 GB de memória (forma `VM.Standard.A1.Flex`), duas máquinas pequenas de 1 GB (`VM.Standard.E2.1.Micro`) e 200 GB de disco. Eram 4 núcleos e 24 GB até junho de 2026; tutorial antigo ainda diz isso. [Regra oficial](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).

### Máquina que aparece como "Terminated"

É só um registro. A máquina já não existe, não conta no limite e some da lista sozinha. Ela não impede criar outra. O que pode ter sobrado é o **disco** dela, que ocupa os 200 GB:

1. Menu → Storage → Block Storage → Boot Volumes.
2. Se houver um disco da máquina antiga e você não precisar de nada dele, apague. **Não tem volta.**

### Criar a máquina

1. Menu → Compute → Instances → **Create instance**.
2. **Image and shape** → Change shape → Virtual machine → Ampere → `VM.Standard.A1.Flex`. Escolha **2 OCPUs e 4 GB**.
   - Não peça os 12 GB. A Oracle pode tomar de volta máquina grátis parada: na ARM, uma das condições é usar menos de 20% da memória por 7 dias. O app usa perto de 1 GB, o que é pouco para 12 e suficiente para 4.
3. Change image → Canonical Ubuntu → **24.04**.
4. **Networking**: crie uma rede nova (VCN) com sub-rede pública e deixe marcado o endereço IPv4 público.
5. **Add SSH keys** → Generate a key pair → **baixe a chave privada**. Ela só aparece agora.
6. Boot volume: deixe o padrão.
7. Create. Quando ficar "Running", anote o **Public IP address**.

### Se der erro

| Mensagem | O que é | O que fazer |
|---|---|---|
| `Out of host capacity` | Faltam máquinas ARM grátis na região agora. É o mais comum | Tente com 1 OCPU e 4 GB. Tente em outro horário. Se insistir, veja as duas saídas abaixo |
| `LimitExceeded` ou `QuotaExceeded` | A conta já usa o limite, ou o pedido passa dele | Peça no máximo 2 OCPUs e 12 GB somando tudo; apague disco sobrando |
| `NotAuthorizedOrNotFound` | Região ou compartimento errado | A máquina grátis só pode ser criada na região de origem da conta |

**Saída A, a melhor: passar a conta para "Pay As You Go".** O que é grátis continua grátis; só se paga o que passar do limite. Essas contas têm outro limite de vagas, então costuma aparecer máquina. A Oracle faz uma reserva de US$ 100 no cartão e a desfaz em seguida; o banco pode demorar a devolver. Menu → Billing & Cost Management → Upgrade and Manage Payment. Depois crie um orçamento de US$ 1 com alerta por e-mail (Billing → Budgets), para saber se algo sair do grátis.

**Saída B: máquina de 1 GB.** Mesma criação, com a forma `VM.Standard.E2.1.Micro`. Serve para poucas pessoas, mais devagar. Veja "Máquina de 1 GB", no fim.

**Se a Oracle não der certo**, a alternativa grátis é o Google Cloud: uma `e2-micro` de 1 GB com 30 GB de disco, só nos Estados Unidos (Oregon, Iowa ou Carolina do Sul). Fica mais longe e só libera 1 GB de tráfego por mês, o que vídeo e PDF gastam rápido. Também cai em "Máquina de 1 GB".

Não servem: hospedagem grátis que dorme ou apaga o disco (o banco é um arquivo), nem hospedagem só de site.

### Abrir as portas na nuvem

1. Na página da máquina, clique na sub-rede → Security Lists → Default Security List → **Add Ingress Rules**.
2. Crie três regras com Source CIDR `0.0.0.0/0`:
   - TCP, porta de destino 80
   - TCP, porta de destino 443
   - UDP, porta de destino 443

O firewall de dentro do servidor o instalador resolve.

## 2. Domínio apontando para o servidor

No Registro.br: entre, clique no domínio → DNS → configurar zona DNS → **modo avançado**. Crie:

| Tipo | Nome | Valor |
|---|---|---|
| A | (vazio) | IP do servidor |

O modo avançado aceita até 40 registros, e os do e-mail (próximo passo) entram no mesmo lugar. Domínio recém-comprado e troca de modo podem levar algumas horas. Para conferir no Windows:

```powershell
nslookup SEU.DOMINIO 8.8.8.8
```

Só siga quando aparecer o IP do servidor: sem isso, o certificado do site não sai.

## 3. E-mail pela Brevo

O plano grátis manda 300 e-mails por dia.

1. **Domínio.** Conta (canto superior) → Settings → Senders, Domains, IPs → Domains → Add a domain → `SEU.DOMINIO`.
2. Escolha autenticar **você mesmo**. A Brevo mostra três ou quatro registros. Copie cada um para a zona DNS do Registro.br, sem mudar nada:
   - código da Brevo (TXT)
   - DKIM (dois CNAME, ou um TXT)
   - DMARC (TXT)
3. O Registro.br costuma completar o nome com o domínio. Se a Brevo mostrar `mail._domainkey.SEU.DOMINIO`, digite só `mail._domainkey`.
4. Volte à Brevo e clique em autenticar. Pode levar algumas horas.
5. **Remetente.** Na mesma área, em Senders, crie `FisioVision` com `nao-responda@SEU.DOMINIO`. Essa caixa não precisa existir.
6. **Chave.** Na página [SMTP](https://app.brevo.com/settings/keys/smtp), gere uma **chave SMTP**. Não é a chave de API. Guarde o login (parecido com `abc123@smtp-brevo.com`) e a chave.

Se a conta bloquear endereço desconhecido (Settings → Security → Authorized IPs), autorize o IP do servidor. O erro disso é `525 Unauthorized IP address`.

## 4. Entrar com Google

No Google Cloud, em Google Auth Platform:

1. **Clients** → seu cliente (tipo aplicação web) → Authorized redirect URIs, exatamente:
   `https://SEU.DOMINIO/api/v1/auth/oauth2/callback/google`
2. **Branding**: nome do app, e-mail de suporte, página inicial `https://SEU.DOMINIO`, política de privacidade `https://SEU.DOMINIO/privacidade`, domínio autorizado `SEU.DOMINIO`.
3. **Data access**: só `openid`, `email` e `profile`. Com esses três, o Google não exige a verificação longa.
4. **Audience** → Publish app. Em teste também funciona, mas com um aviso na tela.
5. Guarde o ID e a chave secreta do cliente.

Enquanto a marca não for verificada, a tela do Google mostra o domínio no lugar do nome e do logotipo. Não atrapalha o login.

## 5. Instalar

No Windows, a chave baixada precisa ser só sua, senão o SSH recusa. Ajuste o caminho:

```powershell
icacls "$HOME\Downloads\chave-oracle.key" /inheritance:r /grant:r "$($env:USERNAME):(R)"
```

```powershell
ssh -i "$HOME\Downloads\chave-oracle.key" ubuntu@IP
```

Já dentro do servidor:

```bash
git clone https://github.com/Everett-gi/FisioVision.git
```

```bash
cd FisioVision && bash deploy/instalar.sh
```

Ele instala o Docker, abre as portas, faz as perguntas (domínio, e-mail da administração, quem responde pelos dados, Brevo, Google), cria a chave do banco e sobe tudo. A primeira vez leva de 5 a 20 minutos.

**Guarde a chave do banco** num gerenciador de senhas quando ela aparecer. Sem ela, nem você abre os dados.

Respondeu errado? Abra o arquivo com `nano .env`, corrija e rode o instalador de novo.

## 6. Primeira entrada

1. Abra `https://SEU.DOMINIO`. O cadeado tem que aparecer.
2. **Entre com Google** usando o e-mail que você deu como administração. A primeira conta com esse e-mail vira a administração.
3. Na sua conta Google, ligue a [verificação em duas etapas](https://myaccount.google.com/signinoptions/two-step-verification). Entrando só por ela, sem criar senha no app, sua administração fica com segundo fator.
4. Teste o e-mail: crie uma conta de aluno com outro endereço e confirme pelo link. Se não chegar, veja o spam e depois a página Transactional → Logs da Brevo.

O cadastro fica aberto: quem tiver o endereço pode criar conta. O que não estiver publicado ou liberado não aparece para ninguém.

## 7. Conteúdo

1. Administração → Fontes: envie os PDFs que você já tem e os quatro abaixo. Nas aulas e apostilas, use "Extrair rascunhos de ficha" depois de enviar. O número de páginas confere se você pegou o arquivo certo.

| Fonte | PDF | Páginas |
|---|---|---|
| Joelho (LCA), 2023 | [BJSM](https://bjsm.bmj.com/content/bjsports/57/9/500.full.pdf) | 15 |
| Tornozelo, 2021 | [AOPT](https://www.orthopt.org/uploads/content_files/files/jospt.2021.0302.pdf) | 80 |
| Lombar, 2021 | [JOSPT](https://www.jospt.org/doi/pdf/10.2519/jospt.2021.0304) | 60 |
| Manguito, 2025 | [JOSPT](https://www.jospt.org/doi/pdf/10.2519/jospt.2025.13182) | 40 |

2. Administração → Casos: os quatro casos fictícios já estão lá, como rascunho. Abra um, leia, confira cada página citada, registre a revisão e publique.
3. Se discordar de uma avaliação, mude. A diretriz diz o que recomenda; chamar uma opção de "parcial" ou "inadequada" é leitura dela.

## 8. Cópia de segurança

O servidor guarda um backup por dia, dos últimos 14 dias, no próprio disco. Uma vez por semana, leve uma cópia para o seu computador. No servidor:

```bash
bash deploy/copiar.sh
```

No Windows, com a data que ele mostrou:

```powershell
scp -i "$HOME\Downloads\chave-oracle.key" ubuntu@IP:copia-fisiovision-AAAA-MM-DD.tar "$HOME\Documents\"
```

Restaurar: [OPERATIONS.md](OPERATIONS.md). No servidor, ponha `sudo` na frente de cada `docker compose`.

## 9. Atualizar

```bash
cd FisioVision && git pull && bash deploy/instalar.sh
```

O banco e os arquivos ficam. As perguntas já respondidas não voltam.

## Máquina de 1 GB

Medido com 1 núcleo e 256 MB para o Java: 20 alunos simulados ao mesmo tempo, 95% das respostas em até 0,1 s. A máquina grátis é mais lenta que isso, porque só garante um oitavo de núcleo. Envio de PDF grande e a primeira subida demoram.

Ela não tem memória para construir o app. Precisa de uma versão publicada no GitHub (tag `vX.Y.Z`, workflow Release, e os dois pacotes marcados como públicos em Packages). Com isso:

1. Clone o repositório, como no passo 5.
2. `cp .env.example .env` e escreva `FISIOVISION_VERSION=X.Y.Z` no fim do arquivo.
3. `bash deploy/instalar.sh`. Ele limita a memória do Java sozinho.

## App para Android (APK), mais para frente

O app vai ser um APK instalado fora da Play Store. Desde 30/09/2026, no Brasil, um app só instala em Android certificado se o pacote estiver registrado por um desenvolvedor verificado, mesmo fora da loja. [Regra oficial](https://developer.android.com/developer-verification).

Para poucas pessoas, a saída é a conta de **distribuição limitada**, no Android Developer Console. [Detalhes](https://developer.android.com/developer-verification/guides/limited-distribution):

- É grátis e não pede documento de identidade.
- Precisa de conta Google com verificação em duas etapas, um perfil de pagamentos do Google (nome e endereço) e um e-mail de contato.
- Registra o app e permite instalar em até 50 aparelhos. Cada pessoa autoriza o próprio aparelho por QR code ou link.

APK não instala em iPhone nem em iPad. Para eles, o site aberto no navegador continua servindo.

A chave que assina o APK não vai para o git. Guarde uma cópia fora do computador: sem ela, não dá para publicar atualização do mesmo app.
