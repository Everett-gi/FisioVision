# Privacidade e LGPD

Texto mostrado ao usuário: `content/aviso-privacidade.json`. Ele está marcado como rascunho até passar por revisão jurídica, e o app mostra essa marca.

## Dados e bases legais

| Dado | Finalidade | Base (art. 7º) | Retenção |
|---|---|---|---|
| Nome, e-mail, hash da senha | Conta e acesso | V, execução de contrato | Enquanto a conta existir |
| `sub` do Google | Entrar com Google | V | Até desligar ou excluir |
| Aparelho (navegador e sistema), datas de uso | Mostrar e encerrar sessões | IX, legítimo interesse (segurança) | 30 dias sem uso; 7 dias após encerrada |
| Fuso horário | Virada do dia de estudo | V | Enquanto a conta existir |
| Trilha de auditoria | Segurança e prestação de contas | IX | 1 ano, sem nome nem e-mail |
| Aviso lido (versão e data) | Prova de transparência | IX | Enquanto a conta existir |
| Respostas aos cartões (data, avaliação, tempo no cartão, sessão) e agendamento | Marcar a próxima revisão e mostrar o progresso | V | Enquanto a conta existir |
| Limites diários de estudo | Montar a fila do dia | V | Enquanto a conta existir |
| Tentativas de questionário (questões mostradas, respostas, horários, nota) | Corrigir, retomar prova interrompida e mostrar o desempenho | V | Enquanto a conta existir |
| Destaques e marcadores em PDF (trecho, página, cor, nota) | Guardar a leitura de cada pessoa | V | Enquanto a conta existir |
| Vídeos: ponto em que parou, favoritos, notas por momento | Retomar o vídeo e guardar as notas | V | Enquanto a conta existir |
| Casos clínicos: etapas feitas, decisões e horários | Retomar o caso e rever o próprio caminho | V | Enquanto a conta existir |
| Plano de estudo (pago e até quando) | Liberar o adiantar do estudo | V | Enquanto a conta existir |
| Protocolos: fases marcadas como estudadas | Mostrar o que falta estudar | V | Enquanto a conta existir |
| Revisão de caso e protocolo: identificador de quem conferiu e data | Prova de que o conteúdo foi conferido | IX | Enquanto o conteúdo existir; sem a conta, o identificador não aponta para ninguém |

IP não é gravado no banco. Ele vive só na memória, para o limite de tentativas, e some em 1 hora.

Não há consentimento a pedir hoje: não existe finalidade opcional (nada de marketing, publicidade ou análise de terceiros). Quando existir, entra uma tabela de consentimentos por finalidade, com revogação.

## Direitos do titular (art. 18)

| Direito | Como |
|---|---|
| Acesso | Minha conta, "Baixar meus dados": um JSON com tudo |
| Correção | Nome, fuso e e-mail em Minha conta |
| Exclusão | Minha conta, com senha e frase de confirmação. Apaga na hora; backups somem em até 14 dias |
| Portabilidade | O mesmo JSON do acesso |
| Revogar consentimento | Não se aplica hoje |
| Demais pedidos | Contato do controlador, no aviso |

Ninguém além da própria pessoa vê as respostas dela: nenhum endpoint de estudo recebe identificador de outra conta, e a administração não tem tela de desempenho individual. O aviso passou à versão `2026-12-15.2` para listar o histórico de estudo, à `2026-12-15.3` para listar as tentativas de questionário, à `2026-12-15.4` para listar marcações de PDF e notas e progresso dos vídeos, e à `2026-12-21` para listar casos e protocolos, e à `2026-12-21.2` para citar a Cloudflare. Na `2026-12-26.1` entrou a cópia cifrada que fica no aparelho de quem baixa o app ([ADR-0021](adr/0021-app-sem-internet.md)). Na `2026-12-21.3` entrou o plano de estudo, por onde passa o tráfego quando o app roda no computador do dono. A administração vê quantas tentativas usaram uma questão, nunca de quem nem com que nota.

Garantia contra esquecimento: `AdminAndPrivacyTest` lê o schema do banco e falha se alguma tabela ligada a uma conta não apagar junto com ela ou não entrar na exportação.

## Dados de pacientes

O app não pede dado de paciente. O aviso pede que ninguém registre. Caso clínico é fictício ou tirado de relato já publicado e citado, e a revisão exige confirmar que nada identifica uma pessoa real (ADR-0012).

## Incidente

1. Conter: trocar a chave do banco (OPERATIONS), encerrar sessões, bloquear contas afetadas.
2. Avaliar risco com a trilha de auditoria.
3. Se houver risco relevante, comunicar a ANPD e os titulares (art. 48), no prazo que a ANPD definir.

## Falta decidir (não é técnico)

- Quem é o controlador e o encarregado (DPO).
- Revisão jurídica do aviso.
