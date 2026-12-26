# No seu computador, pelo túnel da Cloudflare

Para poucas pessoas, sem pagar servidor. O túnel sai do computador para a Cloudflare: não se abre porta no roteador.

O que você aceita ao escolher isto:

- Computador desligado, suspenso ou sem internet: o site sai do ar.
- Depois de reiniciar, o site só volta quando você entra no Windows e o Docker Desktop abre.
- O HTTPS termina na Cloudflare, e o tráfego passa por ela. O aviso de privacidade diz isso.
- Envio de arquivo pelo site vai até 100 MB.

## 1. Domínio na Cloudflare

1. Crie a conta grátis em <https://dash.cloudflare.com> e ligue a verificação em duas etapas.
2. Adicione o domínio e escolha o plano **Free**.
3. A Cloudflare mostra dois servidores de nome. No Registro.br: domínio → DNS → alterar servidores DNS → cole os dois.
4. Espere o domínio ficar **Active**. Pode levar horas.
5. Desligue o **Web Analytics** do domínio, se estiver ligado: o aviso de privacidade diz que não há ferramenta de análise.

6. **TLS mínimo.** SSL/TLS → Edge Certificates → **Minimum TLS Version** → **TLS 1.2**. O padrão da Cloudflare aceita 1.0 e 1.1, que são antigos e fracos.
7. **DNSSEC.** DNS → Settings → **Enable DNSSEC**. A Cloudflare mostra um registro DS: no Registro.br, domínio → DNS → DNSSEC, cole os valores. Sem isso, alguém no caminho pode responder pelo seu endereço.
8. Na mesma tela de Edge Certificates, deixe **Always Use HTTPS** ligado.

Daqui em diante, todo registro DNS, inclusive os da Brevo, é criado na Cloudflare. Os da Brevo ficam como **DNS only** (nuvem cinza).

## 2. Túnel

1. Networking → Tunnels → **Create a tunnel** → nome `fisiovision`.
2. Na tela de instalação, escolha Docker e copie **só o token**, o texto comprido que começa com `eyJ`. Não rode o comando: o instalador faz isso.
3. Em Routes → Add route → **Published application**:
   - Subdomain: vazio
   - Domain: o seu
   - Service URL: `http://web:80`

O token abre o túnel: trate como senha.

## 3. Docker Desktop

```powershell
winget install --id Docker.DockerDesktop --exact
```

Reinicie, abra o Docker Desktop e, em Settings → General, ligue **Start Docker Desktop when you sign in**. Deixe uns 15 GB livres no disco.

## 4. Instalar

```powershell
powershell -ExecutionPolicy Bypass -File deploy\instalar.ps1
```

Rode na pasta do projeto. Feche programas pesados antes: a construção usa bastante memória. Guarde a chave do banco num gerenciador de senhas.

## 5. Não deixar dormir

Na tomada, sem suspender:

```powershell
powercfg /change standby-timeout-ac 0
```

Em Painel de Controle → Opções de Energia → "Escolher a função do fechamento da tampa", ponha **Nada a fazer** para "Conectado". Deixe o notebook em lugar ventilado.

## 6. Cópia de segurança

Toda semana, para um pendrive ou outra máquina. Cópia no mesmo disco não protege de defeito nem de roubo.

```powershell
powershell -ExecutionPolicy Bypass -File deploy\copiar.ps1 -Destino "E:\copias"
```

O backup automático sai às 9h, com o computador ligado. Restaurar: [OPERATIONS.md](OPERATIONS.md).

## 7. Atualizar, parar e mudar para um servidor

Atualizar: `git pull` e rode o instalador de novo. O banco e os arquivos ficam. Parar: `docker compose stop`. Voltar: `docker compose start`.

Não use `docker compose down --volumes`: apaga o banco.

### Uma vez só: apagar as fontes sem licença

Depois de atualizar para a versão da fase 10:

1. Faça uma cópia, com `deploy\copiar.ps1`, como no passo 6. Ela é a única volta para os PDFs.
2. No site, Administração → Fontes. No alto aparece "Fontes que não servem".
3. Leia a lista e use "Apagar". O app copia o banco, apaga as fontes, os PDFs delas no servidor e os quatro rascunhos de caso que vieram com o app.
4. Se sobrar alguma, a tela diz onde ela ainda é citada. Troque a fonte ali, ou descarte o rascunho, e repita.

Nada sai do seu computador fora do app: a sua pasta de PDFs fica como está. Os backups dos 14 dias anteriores ainda guardam o texto antigo, cifrado, e vão saindo sozinhos. A cópia do passo 1 é sua para guardar ou apagar.

Para mudar para um servidor, leve a cópia, a mesma `FISIOVISION_DB_KEY` e siga [INSTALACAO.md](INSTALACAO.md) e a restauração.

## Se der errado

| O que aparece | O que é |
|---|---|
| Erro 1033 | O túnel não está ligado: Docker parado ou token errado |
| Erro 502 | O túnel está ligado e o app não respondeu: espere um minuto e veja `docker compose logs --tail 50` |
| Página do Registro.br ou nada | O domínio ainda não ficou Active na Cloudflare |
