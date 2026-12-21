# ADR-0003: sessão em cookie, com JWT curto e refresh rotativo

Aceita em 14/12/2026. Implementada na fase 2, menos o login Apple.

## Decisão

- Site e API no mesmo domínio, atrás do Caddy. Sem CORS.
- JWT de acesso de 10 minutos e refresh opaco, ambos em cookie `HttpOnly`, `Secure`, `SameSite=Strict`. O refresh só viaja para `/api/v1/auth`. Nada em `localStorage`.
- A chave do JWT nasce aleatória na memória a cada início e nunca é gravada. Não há segredo para guardar, e cada reinício troca a chave; o custo é um refresh silencioso por aparelho. Só funciona com uma instância, que já é a regra (ADR-0002).
- Refresh troca a cada uso, e só o hash fica no banco. Token já trocado que volta derruba a sessão inteira. Exceção: dentro de 10 segundos, responde 409 sem emitir nada, porque duas abas podem renovar juntas.
- Revogação vale na hora: sessão encerrada ou papel alterado marcam um corte na memória, e JWT emitido antes dele é recusado.
- CSRF pelo padrão do Spring Security para SPA: cookie `__Host-XSRF-TOKEN` lido pela página e devolvido em cabeçalho.
- Senha com Argon2id, 19 MiB e 2 passagens (piso da OWASP), com novo hash no login quando os parâmetros subirem. No máximo um hash por núcleo de CPU ao mesmo tempo.
- Google pelo cliente OAuth2 do Spring Security, com PKCE. A conta liga ao `sub` do Google, nunca ao e-mail. Juntar contas exige estar logado e confirmar a senha.
- Permissões por ação (`usuario:gerenciar`), agrupadas em papéis no banco. Cada rota administrativa exige a permissão duas vezes: na porta (filtro) e no método (`@PreAuthorize`).

## Contra enumeração de contas

Cadastro, login e "esqueci a senha" respondem igual com e-mail cadastrado ou não. O limite de tentativas conta por e-mail mesmo sem conta, porque uma trava só em contas reais revelaria quem é cliente. E-mail sai em segundo plano, para o tempo de resposta não denunciar nada.

## Contra sequestro prévio de conta

Alguém cadastra o e-mail de outra pessoa com senha própria e espera a vítima clicar em "confirmar". Por isso a confirmação pede a senha junto com o link.

## Por que não

- JWT em `localStorage`: qualquer XSS leva a sessão.
- Keycloak: mais um serviço e outro banco para uma aplicação de uma instância.

## Pendente: Apple

Exige conta Apple Developer paga, domínio público com HTTPS, e devolve o login por POST vindo do domínio da Apple. O cookie que guarda o estado desse fluxo (hoje `SameSite=Lax`) terá de ser `SameSite=None` só nesse caminho.
