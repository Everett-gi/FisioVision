# ADR-0003: sessão em cookie, com JWT curto e refresh rotativo

Aceita em 14/12/2026. Implementação na fase 2.

## Decisão

- Site e API no mesmo domínio, atrás do Caddy. Sem CORS.
- Access token JWT de 10 minutos e refresh token opaco de 30 dias, ambos em cookie `HttpOnly`, `Secure`, `SameSite=Lax`. Nada em `localStorage`.
- Refresh troca a cada uso. Só o hash fica no banco. Reuso de um token já trocado revoga a família toda.
- Token CSRF do Spring Security em toda operação que muda dado.
- Senha com Argon2id. Parâmetros calibrados no servidor de produção, com no mínimo 19 MiB e 2 iterações (recomendação da OWASP), e novo hash no login quando subirem.
- Google e Apple pelo cliente OAuth2 do Spring Security, com PKCE. A conta é ligada ao identificador do provedor (`sub`), nunca ao e-mail. Juntar contas exige estar logado nas duas.
- Permissões por ação (`conteudo:publicar`), agrupadas em papéis no banco. Papel novo não pede código.

## Por que não

- JWT em `localStorage`: qualquer XSS leva a sessão.
- Sessão só no servidor seria mais simples, mas JWT é requisito e servirá ao aplicativo móvel.
- Keycloak: mais um serviço e outro banco para uma aplicação de uma instância.

## Pendências

A Apple exige conta paga, domínio público com HTTPS e envia o retorno por POST vindo de outro site, o que `SameSite=Lax` bloqueia. O cookie que guarda o estado desse fluxo terá de ser `SameSite=None`, só nele.
