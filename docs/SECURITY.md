# Segurança

Referência: OWASP ASVS 4, nível 2. Esta lista diz o que está feito, como é verificado e o que falta.

| Controle | Como | Verificação |
|---|---|---|
| Negar por padrão | Toda rota exige login; público é lista fechada | `AuthorizationTest` chama todos os endpoints sem login |
| Permissão no servidor | Filtro na porta e `@PreAuthorize` no método | `AuthorizationTest` chama todo `/admin` como aluno |
| Dono do recurso | Id da pessoa sai do token, nunca do pedido | Teste: aluna não encerra sessão de outra |
| Senha | Argon2id, regras do NIST, lista de senhas óbvias | `AccountFlowTest` |
| Força bruta | 10 erros por e-mail e 100 por IP a cada 15 minutos | `AccountFlowTest` |
| Sessão | JWT de 10 min, refresh rotativo, reuso derruba tudo | `AccountFlowTest` |
| CSRF | Cookie + cabeçalho, `SameSite=Strict` | Teste: POST sem cabeçalho dá 403 |
| XSS | React escapa texto; CSP sem `unsafe-inline` em script | Os testes de navegador rodam sob a CSP de produção |
| Cabeçalhos | HSTS, `nosniff`, `frame-ancestors 'none'`, sem `Server` | Caddyfile e `SecurityConfig` |
| TLS | Só 1.3 | Job `docker` do CI recusa conexão TLS 1.2 |
| Dado em repouso | SQLite cifrado (ADR-0004) | `DatabaseTest` |
| Logs | Sem token, senha nem e-mail | Teste captura a saída inteira de um login |
| Auditoria | Sem alteração; apagar só depois de 1 ano | Gatilhos no banco, com teste |
| Conteúdo clínico | Sem revisão registrada não publica; o que a pessoa ainda não decidiu não sai na resposta | `ClinicalFlowTest`, com gatilhos no banco |
| Erros | Sem stack trace nem mensagem interna | `server.error.include-message: never` |
| Dependências | Dependabot semanal; `npm audit` e revisão de dependência no CI | CI |
| Upload | Até 100 MB, assinatura `%PDF-` conferida, PDFBox recusa o resto; nome original não vai ao disco | `SourceUploadTest` |
| Arquivo privado | PDF cifrado (AES-256-GCM, Tink), nome do arquivo como dado associado | `SourceUploadTest` lê o disco |

## Falta

- Rotação da chave do banco tem procedimento e teste; rotação de segredos SMTP e Google é manual.
- Teste de intrusão por terceiro antes do lançamento (fase 9).
- MFA. O plano não pede; vale considerar para contas de administração.

## Relatar falha

Mande para o contato do aviso de privacidade. Não abra issue pública.
