"""Monta docs/ASVS.md a partir da avaliação abaixo e da lista oficial do OWASP ASVS 5.0.

Uso: python tools/asvs/gerar_relatorio.py CAMINHO/OWASP_..._5.0.0_en.flat.json
A lista vem de https://github.com/OWASP/ASVS/tree/master/5.0/docs_en e não fica no repositório.

Falha se algum item de nível 1 ou 2 ficar sem avaliação, para um item novo não passar em branco.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).parents[2]
OK, PARTIAL, NO, NA = "atende", "em parte", "não atende", "não se aplica"

# Itens que não atendem, atendem em parte ou merecem explicação própria.
NOTES = {
    "3.3.3": (PARTIAL, "Acesso e CSRF usam `__Host-`. Refresh e login Google usam `__Secure-` porque são presos ao caminho `/api/v1/auth`, e `__Host-` não permite caminho. Viajar para menos lugares protege mais do que o prefixo."),
    "4.1.2": (PARTIAL, "O Caddy redireciona HTTP para HTTPS no site inteiro, inclusive `/api`. Os cookies são `Secure` e há HSTS, então nada sai em claro depois da primeira visita."),
    "5.4.3": (PARTIAL, "Sem antivírus. Só a administração envia arquivo, o PDF é aberto pelo PDFBox antes de ser aceito, o vídeo tem a assinatura conferida, e os dois saem com `Content-Security-Policy: sandbox` e `nosniff`."),
    "6.1.1": (PARTIAL, "Os limites estão escritos abaixo. Quem errar de propósito a senha de outra pessoa trava a entrada dela por 15 minutos. Aparelhos já conectados e o login Google continuam, e redefinir a senha pelo e-mail destrava na hora."),
    "6.3.3": (NO, "Não há segundo fator. Quem entra com Google usa o que tiver lá; quem usa senha, não. **É a maior lacuna**, e pesa na conta de administração."),
    "7.2.4": (PARTIAL, "Entrar cria uma sessão nova e encerra a anterior do navegador. Digitar a senha de novo dentro da conta, para trocar e-mail ou senha, não troca a sessão."),
    "7.4.5": (PARTIAL, "Bloquear uma conta encerra todas as sessões dela. Não há botão para encerrar sem bloquear, nem para encerrar as de todo mundo."),
    "7.5.2": (PARTIAL, "A pessoa vê e encerra os próprios aparelhos, sem digitar a senha de novo. Encerrar sessão não dá acesso a nada."),
    "11.2.2": (OK, "Argon2id sobe de custo no próximo login; a chave do banco troca ao iniciar; o cofre de arquivos usa conjunto de chaves do Tink."),
    "12.2.2": (PARTIAL, "O Caddy emite o certificado sozinho quando houver domínio. Falta o domínio."),
    "12.3.1": (PARTIAL, "E-mail e Google saem com TLS e nome do servidor conferido. Só o trecho Caddy → API é em claro (ver 12.3.3)."),
    "12.3.3": (PARTIAL, "Caddy e API conversam em claro, na rede interna do Docker, no mesmo servidor, sem porta aberta. Se um dia ficarem em máquinas diferentes, precisa de TLS."),
    "13.2.1": (PARTIAL, "A API aceita quem estiver na rede interna do Docker, onde só existe o Caddy. Toda rota sensível ainda exige a sessão da pessoa."),
    "13.2.4": (PARTIAL, "A aplicação só fala com o SMTP e o Google configurados, mas a rede do contêiner não impede outros destinos. O filtro de saída depende do servidor."),
    "13.2.5": (PARTIAL, "Igual ao 13.2.4."),
    "13.3.1": (PARTIAL, "Segredos ficam no `.env` do servidor, fora do git e das imagens. Não há cofre de segredos. Para um servidor só, o arquivo com permissão 600 é aceitável."),
    "14.2.1": (PARTIAL, "Senha e token nunca vão no endereço. Na lista de contas da administração, a busca e a paginação levam e-mail na URL. O Caddy não guarda registro de acesso, então ele não fica gravado no servidor."),
    "16.3.3": (PARTIAL, "Acesso negado, CSRF recusado, senha errada e excesso de pedidos ficam registrados. Pedido recusado só por formato inválido, não."),
    "16.4.2": (PARTIAL, "Ninguém altera a auditoria do banco, nem a aplicação. O log do contêiner pode ser mudado por quem administra o servidor (ver 16.4.3)."),
    "16.4.3": (NO, "Os logs ficam no próprio servidor. Mandar para outro lugar depende de escolher o servidor e o serviço."),
}

NOT_APPLICABLE = {
    "1.2.6": "LDAP", "1.2.7": "XPath", "1.2.8": "LaTeX", "1.3.1": "HTML escrito por pessoas", "1.3.4": "SVG enviado",
    "1.3.5": "Markdown, CSS ou modelo enviado", "1.3.7": "modelos no servidor", "1.3.8": "JNDI", "1.3.9": "memcache",
    "1.5.1": "leitura de XML", "3.5.2": "CORS: site e API no mesmo endereço", "3.5.4": "mais de uma aplicação no endereço",
    "3.5.5": "postMessage", "4.3.1": "GraphQL", "4.3.2": "GraphQL", "4.4.1": "WebSocket", "4.4.2": "WebSocket",
    "4.4.3": "WebSocket", "4.4.4": "WebSocket", "5.2.3": "arquivo compactado", "6.4.4": "segundo fator (ver 6.3.3)",
    "6.5.2": "código curto", "6.5.5": "código por fora", "6.6.1": "telefone", "6.6.2": "código por fora",
    "6.6.3": "código por fora", "6.8.3": "SAML", "6.8.4": "força de autenticação pedida ao Google",
    "8.4.1": "vários inquilinos", "10.2.2": "mais de um provedor", "10.3.4": "força de autenticação no token",
    "10.5.5": "logout avisado pelo provedor", "11.4.4": "chave derivada de senha", "12.1.3": "certificado de cliente",
    "12.3.4": "TLS interno (ver 12.3.3)", "15.3.2": "chamada a endereço externo",
}
for prefix, why in {"10.4.": "servidor de autorização próprio", "10.6.": "provedor de identidade próprio",
                    "10.7.": "tela de consentimento própria", "17.": "WebRTC"}.items():
    NOT_APPLICABLE[prefix] = why

# Onde conferir cada seção: teste, arquivo ou documento.
EVIDENCE = {
    "1.1": "Jackson e Tomcat decodificam uma vez; React e jOOQ escapam na saída",
    "1.2": "jOOQ com parâmetros; React; endereço de fonte só `http(s)`; nenhum comando do sistema",
    "1.3": "Tamanho e formato validados; nenhum endereço de pessoa é buscado pelo servidor; e-mail só para endereço validado",
    "1.4": "Kotlin e TypeScript; faixas nos números que chegam",
    "1.5": "Jackson sem tipo escolhido pelo cliente",
    "2.1": "Contrato em `frontend/openapi.json`; limites abaixo; regras nas ADRs",
    "2.2": "Validação no servidor em todo pedido; `ClinicalRulesTest`, `GraderTest`",
    "2.3": "Etapas em ordem e transações: `ClinicalFlowTest`, `QuestionFlowTest`, `StudyFlowTest`",
    "2.4": "`RequestLimits`; limites de login e e-mail em `AccountService`",
    "3.2": "CSP `default-src 'none'` na API e `sandbox` nos arquivos; React sem HTML cru",
    "3.3": "`AuthHardeningTest`, `RealServerTest`",
    "3.4": "`deploy/site.caddy`; sem CORS",
    "3.5": "CSRF por cookie e cabeçalho; GET não muda dado: `AccountFlowTest`",
    "3.7": "Só padrões atuais; o único destino externo é o Google",
    "4.1": "`RealServerTest`: o visitante não escolhe o próprio endereço",
    "4.2": "Caddy e Tomcat atuais; HTTP/1.1 só na rede interna",
    "5.1": "Tabela de envios abaixo",
    "5.2": "`SourceUploadTest`, `VideoFlowTest`",
    "5.3": "Nome gerado pelo servidor, arquivo cifrado fora do site: `FileVault`",
    "5.4": "Nome do arquivo baixado vem do identificador da fonte",
    "6.1": "ADR-0003; palavras óbvias em `Passwords.kt`",
    "6.2": "`AccountFlowTest`, `AuthHardeningTest`; 9.126 senhas vazadas recusadas",
    "6.3": "`AccountFlowTest`; contas de teste barradas em produção: `AuthHardeningTest`",
    "6.4": "Link de 256 bits, uso único, 1 hora: `AccountFlowTest`",
    "6.5": "Links de uso único gerados por `SecureRandom`",
    "6.8": "Identidade é provedor + `sub`; assinatura conferida pelo Spring Security",
    "7.1": "Sessões, abaixo",
    "7.2": "Token novo a cada entrada, e a sessão anterior do navegador cai: `AuthHardeningTest`",
    "7.3": "`Sessions.kt`: 30 dias sem uso, 180 no total",
    "7.4": "`AccountFlowTest`, `AdminAndPrivacyTest`",
    "7.5": "Senha de novo para trocar e-mail e senha, exportar e excluir",
    "7.6": "Sessão própria, independente da do Google; só nasce com clique",
    "8.1": "Autorização, abaixo",
    "8.2": "`AuthorizationTest` varre todos os endpoints; testes de dono em cada módulo",
    "8.3": "Filtro na porta e `@PreAuthorize` no método",
    "9.1": "HS256 fixo, chave só na memória",
    "9.2": "Prazo, emissor, audiência e revogação em `AccessTokens.kt`",
    "10.1": "Token do Google não sai do servidor",
    "10.2": "`RealServerTest`: `state` e PKCE",
    "10.3": "Audiência, permissão e `sub` conferidos em todo pedido",
    "10.5": "`nonce`, emissor e audiência conferidos pelo Spring Security",
    "11.1": "`docs/OPERATIONS.md` e inventário abaixo",
    "11.2": "Tink, SQLCipher, Bouncy Castle e a JDK; nada próprio",
    "11.3": "AES-256-GCM nos arquivos; AES-256-CBC com HMAC-SHA-512 no banco (SQLCipher 4)",
    "11.4": "SHA-256; Argon2id com 19 MiB e 2 passagens",
    "11.5": "`SecureRandom`, 256 bits",
    "11.6": "Chaves geradas por Tink e OpenSSL",
    "12.1": "Só TLS 1.3: job `docker` do CI",
    "12.2": "Caddy",
    "12.3": "STARTTLS obrigatório e nome conferido",
    "13.1": "Comunicações, abaixo",
    "13.2": "Contêiner sem privilégio, só leitura, sem capacidades",
    "13.3": "`.env` fora do git; varredura de segredos ligada no GitHub",
    "13.4": "`RealServerTest`: TRACE, documentação e `actuator` fechados; `.dockerignore` por lista de permitidos",
    "14.1": "`docs/PRIVACY_LGPD.md`",
    "14.2": "Token depois do `#`; `no-store`; nenhum rastreador",
    "14.3": "Sair limpa a memória da página e o cache; nada em `localStorage`",
    "15.1": "Prazos abaixo; SBOM em cada versão publicada",
    "15.2": "Dependabot, `npm audit` e revisão de dependência no CI",
    "15.3": "DTO por endpoint; `Map` e `Set`; endereço real pelo Caddy",
    "16.1": "Registros, abaixo",
    "16.2": "JSON (ECS) em UTC; sem token, senha ou e-mail: `AccountFlowTest`",
    "16.3": "Auditoria no banco; negado e excesso no log: `AuthHardeningTest`",
    "16.4": "JSON escapa a entrada; auditoria imutável por gatilho",
    "16.5": "`RealServerTest`; sem 3D, e-mail ou Google, o resto continua",
}

HEAD = """# Verificação de segurança: OWASP ASVS 5.0, nível 2

{date}. Substitui a lista por ASVS 4 que estava em SECURITY.md.

Como foi feita: leitura do código e da configuração, item por item, e testes que reproduzem o ataque quando cabia. Quem fez foi o mesmo assistente que escreveu boa parte do código. **Não substitui teste de intrusão feito por outra pessoa**, que continua recomendado antes de abrir para muita gente.

## Resultado

{summary}

## O que não atende, ou atende em parte

{gaps}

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

"""

TAIL = """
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

Entrada: 80 e 443, no Caddy. Saída da API: servidor SMTP configurado e Google (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`). Saída do Caddy: emissor do certificado. Uma vez, ao subir: espelho dos modelos 3D, com SHA-256 conferido. Nenhum endereço digitado por alguém é buscado pelo servidor.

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

{table}
"""


def assess(item: str):
    if item in NOTES:
        return NOTES[item]
    for key, why in NOT_APPLICABLE.items():
        if item == key or (key.endswith(".") and item.startswith(key)):
            return NA, f"Não existe aqui: {why}"
    section = ".".join(item.split(".")[:2])
    return OK, EVIDENCE[section]


def main():
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["requirements"]
    items = [(r["req_id"][1:], int(r["L"]), r["section_name"]) for r in data if r["L"] in ("1", "2")]
    known = {i for i, _, _ in items}
    unknown = [k for k in list(NOTES) + [k for k in NOT_APPLICABLE if not k.endswith(".")] if k not in known]
    assert not unknown, f"itens que não existem na norma: {unknown}"
    result = [(i, level, name, *assess(i)) for i, level, name in items]

    def count(level, status):
        return sum(1 for r in result if r[1] == level and r[3] == status)

    summary = ["| Nível | Itens | Atende | Em parte | Não atende | Não se aplica |", "|---|---|---|---|---|---|"]
    for level in (1, 2):
        total = sum(1 for r in result if r[1] == level)
        summary.append(f"| {level} | {total} | " + " | ".join(str(count(level, s)) for s in (OK, PARTIAL, NO, NA)) + " |")
    gaps = ["| Item | Situação | Por quê |", "|---|---|---|"]
    for i, _, name, status, why in sorted((r for r in result if r[3] in (NO, PARTIAL)), key=lambda r: r[3] != NO):
        gaps.append(f"| {i} {name} | {status} | {why} |")
    table, seen = [], {}
    for i, _, name, status, why in result:
        seen.setdefault((i.rsplit(".", 1)[0], name), []).append((i, status, why))
    table += ["| Seção | Itens | Onde conferir |", "|---|---|---|"]
    for (section, name), rows in seen.items():
        cells = []
        for status in (OK, PARTIAL, NO, NA):
            ids = [i for i, s, _ in rows if s == status]
            if ids:
                cells.append(f"{status}: {', '.join(ids)}")
        where = EVIDENCE.get(section) or rows[0][2]
        table.append(f"| {section} {name} | {'<br>'.join(cells)} | {where} |")
    text = HEAD.format(date="21/12/2026", summary="\n".join(summary), gaps="\n".join(gaps)) + TAIL.replace(
        "{table}", "\n".join(table)
    )
    (ROOT / "docs/ASVS.md").write_text(text, encoding="utf-8", newline="\n")
    print("\n".join(summary))


main()
