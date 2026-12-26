# Verificação de segurança: OWASP ASVS 5.0, nível 2

21/12/2026. Substitui a lista por ASVS 4 que estava em SECURITY.md.

Como foi feita: leitura do código e da configuração, item por item, e testes que reproduzem o ataque quando cabia. Quem fez foi o mesmo assistente que escreveu boa parte do código. **Não substitui teste de intrusão feito por outra pessoa**, que continua recomendado antes de abrir para muita gente.

## Resultado

| Nível | Itens | Atende | Em parte | Não atende | Não se aplica |
|---|---|---|---|---|---|
| 1 | 70 | 57 | 4 | 0 | 9 |
| 2 | 183 | 118 | 13 | 2 | 50 |

## O que não atende, ou atende em parte

| Item | Situação | Por quê |
|---|---|---|
| 6.3.3 General Authentication Security | não atende | Não há segundo fator. Quem entra com Google usa o que tiver lá; quem usa senha, não. **É a maior lacuna**, e pesa na conta de administração. |
| 16.4.3 Log Protection | não atende | Os logs ficam no próprio servidor. Mandar para outro lugar depende de escolher o servidor e o serviço. |
| 3.3.3 Cookie Setup | em parte | Acesso e CSRF usam `__Host-`. Refresh e login Google usam `__Secure-` porque são presos ao caminho `/api/v1/auth`, e `__Host-` não permite caminho. Viajar para menos lugares protege mais do que o prefixo. |
| 4.1.2 Generic Web Service Security | em parte | O Caddy redireciona HTTP para HTTPS no site inteiro, inclusive `/api`. Os cookies são `Secure` e há HSTS, então nada sai em claro depois da primeira visita. |
| 5.4.3 File Download | em parte | Sem antivírus. Só a administração envia arquivo, o PDF é aberto pelo PDFBox antes de ser aceito, o vídeo tem a assinatura conferida, e os dois saem com `Content-Security-Policy: sandbox` e `nosniff`. |
| 6.1.1 Authentication Documentation | em parte | Os limites estão escritos abaixo. Quem errar de propósito a senha de outra pessoa trava a entrada dela por 15 minutos. Aparelhos já conectados e o login Google continuam, e redefinir a senha pelo e-mail destrava na hora. |
| 7.2.4 Fundamental Session Management Security | em parte | Entrar cria uma sessão nova e encerra a anterior do navegador. Digitar a senha de novo dentro da conta, para trocar e-mail ou senha, não troca a sessão. |
| 7.4.5 Session Termination | em parte | Bloquear uma conta encerra todas as sessões dela. Não há botão para encerrar sem bloquear, nem para encerrar as de todo mundo. |
| 7.5.2 Defenses Against Session Abuse | em parte | A pessoa vê e encerra os próprios aparelhos, sem digitar a senha de novo. Encerrar sessão não dá acesso a nada. |
| 12.2.2 HTTPS Communication with External Facing Services | em parte | O Caddy emite o certificado sozinho quando houver domínio. Falta o domínio. |
| 12.3.1 General Service to Service Communication Security | em parte | E-mail e Google saem com TLS e nome do servidor conferido. Só o trecho Caddy → API é em claro (ver 12.3.3). |
| 12.3.3 General Service to Service Communication Security | em parte | Caddy e API conversam em claro, na rede interna do Docker, no mesmo servidor, sem porta aberta. Se um dia ficarem em máquinas diferentes, precisa de TLS. |
| 13.2.1 Backend Communication Configuration | em parte | A API aceita quem estiver na rede interna do Docker, onde só existe o Caddy. Toda rota sensível ainda exige a sessão da pessoa. |
| 13.2.4 Backend Communication Configuration | em parte | A aplicação só fala com o SMTP e o Google configurados, mas a rede do contêiner não impede outros destinos. O filtro de saída depende do servidor. |
| 13.2.5 Backend Communication Configuration | em parte | Igual ao 13.2.4. |
| 13.3.1 Secret Management | em parte | Segredos ficam no `.env` do servidor, fora do git e das imagens. Não há cofre de segredos. Para um servidor só, o arquivo com permissão 600 é aceitável. |
| 14.2.1 General Data Protection | em parte | Senha e token nunca vão no endereço. Na lista de contas da administração, a busca e a paginação levam e-mail na URL. O Caddy não guarda registro de acesso, então ele não fica gravado no servidor. |
| 16.3.3 Security Events | em parte | Acesso negado, CSRF recusado, senha errada e excesso de pedidos ficam registrados. Pedido recusado só por formato inválido, não. |
| 16.4.2 Log Protection | em parte | Ninguém altera a auditoria do banco, nem a aplicação. O log do contêiner pode ser mudado por quem administra o servidor (ver 16.4.3). |

## O que a verificação achou e já foi consertado

| Achado | Risco | Conserto |
|---|---|---|
| Banco de desenvolvimento levado para o servidor traria `admin@exemplo.test`, com senha pública no repositório | Crítico, se acontecesse | Fora do perfil `dev`, essas contas são bloqueadas antes de a porta abrir |
| Conta bloqueada antes de confirmar o e-mail entrava pelo link, por até 10 minutos | Médio | Bloqueio conferido também na confirmação |
| Só 25 senhas comuns eram recusadas | Médio | 9.126 senhas de vazamentos, mais palavras óbvias em português |
| Sem teto de pedidos por conta | Médio | 1.200 por minuto por conta; 6.000 por endereço sem login |
| Tentativa de acesso negado não ficava registrada | Médio | Vai para o log, com a conta e sem dado pessoal |
| Cookies de CSRF e do login Google sem prefixo de segurança | Baixo | `__Host-` e `__Secure-` |
| Entrar de novo deixava a sessão anterior daquele navegador valendo | Baixo | A anterior é encerrada |
| Sair da conta deixava dados na memória da página | Baixo | Tudo que é da pessoa é descartado |
| Tempo de vídeo enorme virava número negativo | Baixo | Limite de 24 horas |

Fora da lista da OWASP, a mesma leitura achou dois defeitos de produção: o Caddy recusava vídeo acima de 1 MB, e o espaço temporário de 128 MB não comportava um envio de 100 MB.

Uma suspeita não se confirmou: o cabeçalho `Forwarded` enviado pelo visitante **não** muda o endereço usado nos limites. O teste ficou para garantir.


## O que a norma pede por escrito

### Autorização (8.1)

- Sem conta: catálogo anatômico, fontes (só os dados, não o arquivo), fichas, mapas e linhas do tempo publicados.
- Com conta: estudo, questões, casos, protocolos, vídeos e PDFs liberados. Cada pessoa só lê e muda o que é dela; o de outra responde como se não existisse.
- Administração: permissões `conteudo:publicar`, `usuario:gerenciar` e `auditoria:ler`, conferidas na porta e no método.
- Campos que não saem antes da hora: gabarito e explicação de questão, avaliação das opções de um caso, etapas ainda não alcançadas. Nunca saem: identificador do arquivo no cofre, hash de senha, quem conferiu um caso.

### Sessões (7.1)

Trinta dias sem uso, 180 no total. É mais do que o NIST sugere para segundo fator, e a escolha é consciente: é um app de estudo, usado todo dia no celular, sem dado de saúde nem pagamento. O token de acesso dura 10 minutos, o refresh troca a cada uso e a cópia derruba a sessão. Não há limite de aparelhos; a pessoa vê todos e encerra qualquer um. Trocar a senha encerra os outros; redefinir encerra todos. O que mexe na conta pede a senha de novo.

### Envio de arquivos (5.1)

| Arquivo | Quem envia | Tipo aceito | Tamanho | Se for recusado |
|---|---|---|---|---|
| PDF de fonte | Administração | PDF, pela assinatura e abrindo no PDFBox | 100 MB, 3.000 páginas | Nada é guardado |
| Vídeo | Administração | MP4 ou WebM, pela assinatura | 100 MB | Nada é guardado |
| Legenda | Administração | WebVTT, texto | 500 mil letras | Nada é guardado |

### Limites (2.1.3, 15.1.3)

| O quê | Limite |
|---|---|
| Senha errada | 10 por e-mail e 100 por endereço, a cada 15 minutos |
| E-mail enviado | 3 por destinatário e 60 por endereço, por hora |
| Pedidos | 1.200 por minuto por conta; 6.000 por endereço sem login |
| Corpo do pedido | 1 MB; 101 MB só nos dois envios de arquivo |
| Contas de senha ao mesmo tempo (Argon2id) | Uma por núcleo, para não esgotar a memória |

O que mais pesa: calcular senha, ler PDF enviado e montar a fila de estudo. Medição em OPERATIONS.md.

### Chaves e cifras (11.1)

| Chave ou cifra | Uso | Onde fica | Troca |
|---|---|---|---|
| `FISIOVISION_DB_KEY`, 256 bits, SQLCipher 4 | Banco e backups | `.env` e cofre de senhas, fora do servidor | Procedimento em OPERATIONS.md, com teste |
| Conjunto de chaves Tink, AES-256-GCM-HKDF | PDFs e vídeos | Dentro do banco cifrado | Tink aceita chave nova sem perder a antiga; ainda sem tela |
| Chave do JWT, HS256, 256 bits | Token de acesso | Só na memória | A cada início do servidor |
| Argon2id, 19 MiB, 2 passagens | Senhas | Banco, só o hash | Custo sobe no próximo login |
| SHA-256 | Refresh, links de e-mail, integridade de arquivos | Banco | Não se aplica |
| Certificado TLS | Site | Volume `certificados` | O Caddy renova |

### Comunicações (13.1)

Entrada: 80 e 443, no Caddy. Saída da API: servidor SMTP configurado e Google (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`). Saída do Caddy: emissor do certificado. Os modelos 3D vêm na própria imagem. Nenhum endereço digitado por alguém é buscado pelo servidor.

### Registros (16.1)

| Registro | O que tem | Onde | Quem lê | Por quanto tempo |
|---|---|---|---|---|
| Auditoria | Entrar, sair, falha, papéis, bloqueio, exportação, exclusão, publicação de conteúdo | Banco, sem alteração possível | Quem tem `auditoria:ler` | 1 ano |
| Log da aplicação | Acesso negado, excesso de pedidos, erros, backup | Saída do contêiner, JSON em UTC | Quem administra o servidor | Até 100 MB por serviço; o mais velho sai |

Nenhum dos dois tem senha, token, e-mail ou endereço IP.

### Dados por nível de proteção (14.1)

| Nível | O que entra | Como é protegido |
|---|---|---|
| Segredo | Senhas, links de e-mail, tokens, chaves | Senha, link e refresh só como hash. Chaves no `.env` ou dentro do banco cifrado. Nunca em log, tela ou exportação |
| Pessoal | Nome, e-mail, aparelhos, estudo, respostas, marcações, notas | Banco e backup cifrados. Só a própria pessoa lê; a administração vê nome, e-mail e papéis. `no-store`, exportação e exclusão. Prazos em `PRIVACY_LGPD.md` |
| Restrito | PDFs, vídeos, gabaritos, rascunhos | Arquivos cifrados fora do site. Exige conta e, quando é o caso, liberação ou papel |
| Público | Catálogo, dados das fontes, fichas, mapas e linhas do tempo publicados | Integridade: só a administração publica, e toda publicação fica na auditoria |

### Atualização de dependências (15.1)

Vulnerabilidade crítica ou alta: até 7 dias. Média: até 30. O resto entra na rodada semanal do Dependabot. O CI recusa dependência nova com falha alta.

## Item por item

| Seção | Itens | Onde conferir |
|---|---|---|
| 1.1 Encoding and Sanitization Architecture | atende: 1.1.1, 1.1.2 | Jackson e Tomcat decodificam uma vez; React e jOOQ escapam na saída |
| 1.2 Injection Prevention | atende: 1.2.1, 1.2.2, 1.2.3, 1.2.4, 1.2.5, 1.2.9<br>não se aplica: 1.2.6, 1.2.7, 1.2.8 | jOOQ com parâmetros; React; endereço de fonte só `http(s)`; nenhum comando do sistema |
| 1.3 Sanitization | atende: 1.3.2, 1.3.3, 1.3.6, 1.3.10, 1.3.11<br>não se aplica: 1.3.1, 1.3.4, 1.3.5, 1.3.7, 1.3.8, 1.3.9 | Tamanho e formato validados; nenhum endereço de pessoa é buscado pelo servidor; e-mail só para endereço validado |
| 1.4 Memory, String, and Unmanaged Code | atende: 1.4.1, 1.4.2, 1.4.3 | Kotlin e TypeScript; faixas nos números que chegam |
| 1.5 Safe Deserialization | atende: 1.5.2<br>não se aplica: 1.5.1 | Jackson sem tipo escolhido pelo cliente |
| 2.1 Validation and Business Logic Documentation | atende: 2.1.1, 2.1.2, 2.1.3 | Contrato em `frontend/openapi.json`; limites abaixo; regras nas ADRs |
| 2.2 Input Validation | atende: 2.2.1, 2.2.2, 2.2.3 | Validação no servidor em todo pedido; `ClinicalRulesTest`, `GraderTest` |
| 2.3 Business Logic Security | atende: 2.3.1, 2.3.2, 2.3.3, 2.3.4 | Etapas em ordem e transações: `ClinicalFlowTest`, `QuestionFlowTest`, `StudyFlowTest` |
| 2.4 Anti-automation | atende: 2.4.1 | `RequestLimits`; limites de login e e-mail em `AccountService` |
| 3.2 Unintended Content Interpretation | atende: 3.2.1, 3.2.2 | CSP `default-src 'none'` na API e `sandbox` nos arquivos; React sem HTML cru |
| 3.3 Cookie Setup | atende: 3.3.1, 3.3.2, 3.3.4<br>em parte: 3.3.3 | `AuthHardeningTest`, `RealServerTest` |
| 3.4 Browser Security Mechanism Headers | atende: 3.4.1, 3.4.2, 3.4.3, 3.4.4, 3.4.5, 3.4.6 | `deploy/site.caddy`; sem CORS |
| 3.5 Browser Origin Separation | atende: 3.5.1, 3.5.3<br>não se aplica: 3.5.2, 3.5.4, 3.5.5 | CSRF por cookie e cabeçalho, também para quem entrou (só desde 26/12/2026: o Spring dispensava); GET não muda dado: `AccountFlowTest` |
| 3.7 Other Browser Security Considerations | atende: 3.7.1, 3.7.2 | Só padrões atuais; o único destino externo é o Google |
| 4.1 Generic Web Service Security | atende: 4.1.1, 4.1.3<br>em parte: 4.1.2 | `RealServerTest`: o visitante não escolhe o próprio endereço |
| 4.2 HTTP Message Structure Validation | atende: 4.2.1 | Caddy e Tomcat atuais; HTTP/1.1 só na rede interna |
| 4.3 GraphQL | não se aplica: 4.3.1, 4.3.2 | Não existe aqui: GraphQL |
| 4.4 WebSocket | não se aplica: 4.4.1, 4.4.2, 4.4.3, 4.4.4 | Não existe aqui: WebSocket |
| 5.1 File Handling Documentation | atende: 5.1.1 | Tabela de envios abaixo |
| 5.2 File Upload and Content | atende: 5.2.1, 5.2.2<br>não se aplica: 5.2.3 | `SourceUploadTest`, `VideoFlowTest` |
| 5.3 File Storage | atende: 5.3.1, 5.3.2 | Nome gerado pelo servidor, arquivo cifrado fora do site: `FileVault` |
| 5.4 File Download | atende: 5.4.1, 5.4.2<br>em parte: 5.4.3 | Nome do arquivo baixado vem do identificador da fonte |
| 6.1 Authentication Documentation | atende: 6.1.2, 6.1.3<br>em parte: 6.1.1 | ADR-0003; palavras óbvias em `Passwords.kt` |
| 6.2 Password Security | atende: 6.2.1, 6.2.2, 6.2.3, 6.2.4, 6.2.5, 6.2.6, 6.2.7, 6.2.8, 6.2.9, 6.2.10, 6.2.11, 6.2.12 | `AccountFlowTest`, `AuthHardeningTest`; 9.126 senhas vazadas recusadas |
| 6.3 General Authentication Security | atende: 6.3.1, 6.3.2, 6.3.4<br>não atende: 6.3.3 | `AccountFlowTest`; contas de teste barradas em produção: `AuthHardeningTest` |
| 6.4 Authentication Factor Lifecycle and Recovery | atende: 6.4.1, 6.4.2, 6.4.3<br>não se aplica: 6.4.4 | Link de 256 bits, uso único, 1 hora: `AccountFlowTest` |
| 6.5 General Multi-factor authentication requirements | atende: 6.5.1, 6.5.3, 6.5.4<br>não se aplica: 6.5.2, 6.5.5 | Links de uso único gerados por `SecureRandom` |
| 6.6 Out-of-Band authentication mechanisms | não se aplica: 6.6.1, 6.6.2, 6.6.3 | Não existe aqui: telefone |
| 6.8 Authentication with an Identity Provider | atende: 6.8.1, 6.8.2<br>não se aplica: 6.8.3, 6.8.4 | Identidade é provedor + `sub`; assinatura conferida pelo Spring Security |
| 7.1 Session Management Documentation | atende: 7.1.1, 7.1.2, 7.1.3 | Sessões, abaixo |
| 7.2 Fundamental Session Management Security | atende: 7.2.1, 7.2.2, 7.2.3<br>em parte: 7.2.4 | Token novo a cada entrada, e a sessão anterior do navegador cai: `AuthHardeningTest` |
| 7.3 Session Timeout | atende: 7.3.1, 7.3.2 | `Sessions.kt`: 30 dias sem uso, 180 no total |
| 7.4 Session Termination | atende: 7.4.1, 7.4.2, 7.4.3, 7.4.4<br>em parte: 7.4.5 | `AccountFlowTest`, `AdminAndPrivacyTest` |
| 7.5 Defenses Against Session Abuse | atende: 7.5.1<br>em parte: 7.5.2 | Senha de novo para trocar e-mail e senha, exportar e excluir |
| 7.6 Federated Re-authentication | atende: 7.6.1, 7.6.2 | Sessão própria, independente da do Google; só nasce com clique |
| 8.1 Authorization Documentation | atende: 8.1.1, 8.1.2 | Autorização, abaixo |
| 8.2 General Authorization Design | atende: 8.2.1, 8.2.2, 8.2.3 | `AuthorizationTest` varre todos os endpoints; testes de dono em cada módulo |
| 8.3 Operation Level Authorization | atende: 8.3.1 | Filtro na porta e `@PreAuthorize` no método |
| 8.4 Other Authorization Considerations | não se aplica: 8.4.1 | Não existe aqui: vários inquilinos |
| 9.1 Token source and integrity | atende: 9.1.1, 9.1.2, 9.1.3 | HS256 fixo, chave só na memória |
| 9.2 Token content | atende: 9.2.1, 9.2.2, 9.2.3, 9.2.4 | Prazo, emissor, audiência e revogação em `AccessTokens.kt` |
| 10.1 Generic OAuth and OIDC Security | atende: 10.1.1, 10.1.2 | Token do Google não sai do servidor |
| 10.2 OAuth Client | atende: 10.2.1<br>não se aplica: 10.2.2 | `RealServerTest`: `state` e PKCE |
| 10.3 OAuth Resource Server | atende: 10.3.1, 10.3.2, 10.3.3<br>não se aplica: 10.3.4 | Audiência, permissão e `sub` conferidos em todo pedido |
| 10.4 OAuth Authorization Server | não se aplica: 10.4.1, 10.4.2, 10.4.3, 10.4.4, 10.4.5, 10.4.6, 10.4.7, 10.4.8, 10.4.9, 10.4.10, 10.4.11 | Não existe aqui: servidor de autorização próprio |
| 10.5 OIDC Client | atende: 10.5.1, 10.5.2, 10.5.3, 10.5.4<br>não se aplica: 10.5.5 | `nonce`, emissor e audiência conferidos pelo Spring Security |
| 10.6 OpenID Provider | não se aplica: 10.6.1, 10.6.2 | Não existe aqui: provedor de identidade próprio |
| 10.7 Consent Management | não se aplica: 10.7.1, 10.7.2, 10.7.3 | Não existe aqui: tela de consentimento própria |
| 11.1 Cryptographic Inventory and Documentation | atende: 11.1.1, 11.1.2 | `docs/OPERATIONS.md` e inventário abaixo |
| 11.2 Secure Cryptography Implementation | atende: 11.2.1, 11.2.2, 11.2.3 | Tink, SQLCipher, Bouncy Castle e a JDK; nada próprio |
| 11.3 Encryption Algorithms | atende: 11.3.1, 11.3.2, 11.3.3 | AES-256-GCM nos arquivos e no aparelho; AES-256-CBC com HMAC-SHA-512 no banco (SQLCipher 4) |
| 11.4 Hashing and Hash-based Functions | atende: 11.4.1, 11.4.2, 11.4.3<br>não se aplica: 11.4.4 | SHA-256; Argon2id com 19 MiB e 2 passagens |
| 11.5 Random Values | atende: 11.5.1 | `SecureRandom`, 256 bits |
| 11.6 Public Key Cryptography | atende: 11.6.1 | Chaves geradas por Tink e OpenSSL |
| 12.1 General TLS Security Guidance | atende: 12.1.1, 12.1.2<br>não se aplica: 12.1.3 | Só TLS 1.3: job `docker` do CI |
| 12.2 HTTPS Communication with External Facing Services | atende: 12.2.1<br>em parte: 12.2.2 | Caddy |
| 12.3 General Service to Service Communication Security | atende: 12.3.2<br>em parte: 12.3.1, 12.3.3<br>não se aplica: 12.3.4 | STARTTLS obrigatório e nome conferido |
| 13.1 Configuration Documentation | atende: 13.1.1 | Comunicações, abaixo |
| 13.2 Backend Communication Configuration | atende: 13.2.2, 13.2.3<br>em parte: 13.2.1, 13.2.4, 13.2.5 | Contêiner sem privilégio, só leitura, sem capacidades |
| 13.3 Secret Management | atende: 13.3.2<br>em parte: 13.3.1 | `.env` fora do git; varredura de segredos ligada no GitHub |
| 13.4 Unintended Information Leakage | atende: 13.4.1, 13.4.2, 13.4.3, 13.4.4, 13.4.5 | `RealServerTest`: TRACE, documentação e `actuator` fechados; `.dockerignore` por lista de permitidos |
| 14.1 Data Protection Documentation | atende: 14.1.1, 14.1.2 | `docs/PRIVACY_LGPD.md` |
| 14.2 General Data Protection | atende: 14.2.2, 14.2.3, 14.2.4<br>em parte: 14.2.1 | Token depois do `#`; `no-store`; nenhum rastreador |
| 14.3 Client-side Data Protection | atende: 14.3.1, 14.3.2, 14.3.3 | Sair limpa a memória da página, o cache e o cofre do app; o que fica no aparelho é cifrado ([ADR-0021](adr/0021-app-sem-internet.md)) |
| 15.1 Secure Coding and Architecture Documentation | atende: 15.1.1, 15.1.2, 15.1.3 | Prazos abaixo; SBOM em cada versão publicada |
| 15.2 Security Architecture and Dependencies | atende: 15.2.1, 15.2.2, 15.2.3 | Dependabot, `npm audit` e revisão de dependência no CI |
| 15.3 Defensive Coding | atende: 15.3.1, 15.3.3, 15.3.4, 15.3.5, 15.3.6, 15.3.7<br>não se aplica: 15.3.2 | DTO por endpoint; `Map` e `Set`; endereço real pelo Caddy |
| 16.1 Security Logging Documentation | atende: 16.1.1 | Registros, abaixo |
| 16.2 General Logging | atende: 16.2.1, 16.2.2, 16.2.3, 16.2.4, 16.2.5 | JSON (ECS) em UTC; sem token, senha ou e-mail: `AccountFlowTest` |
| 16.3 Security Events | atende: 16.3.1, 16.3.2, 16.3.4<br>em parte: 16.3.3 | Auditoria no banco; negado e excesso no log: `AuthHardeningTest` |
| 16.4 Log Protection | atende: 16.4.1<br>em parte: 16.4.2<br>não atende: 16.4.3 | JSON escapa a entrada; auditoria imutável por gatilho |
| 16.5 Error Handling | atende: 16.5.1, 16.5.2, 16.5.3 | `RealServerTest`; sem 3D, e-mail ou Google, o resto continua |
| 17.1 TURN Server | não se aplica: 17.1.1 | Não existe aqui: WebRTC |
| 17.2 Media | não se aplica: 17.2.1, 17.2.2, 17.2.3, 17.2.4 | Não existe aqui: WebRTC |
| 17.3 Signaling | não se aplica: 17.3.1, 17.3.2 | Não existe aqui: WebRTC |
