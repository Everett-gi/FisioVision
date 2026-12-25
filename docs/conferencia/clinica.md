# Casos e protocolos: o que foi conferido

Em 25/12/2026, a pedido do dono, o Claude comparou cada afirmação dos 11 casos e dos 12 protocolos com a página citada: 132 páginas de 29 fontes. Nenhum fisioterapeuta, médico ou anatomista revisou.

Como foi feito:

- texto de cada página citada tirado do mesmo PDF que foi lido quando o conteúdo foi escrito (SHA-256 igual)
- tabelas que são imagem, como as de segurança do AVC, lidas na própria página
- quando o item diz "a fonte não traz", busca no PDF inteiro
- cada estrutura ligada ao laboratório comparada com o movimento descrito

## O que estava errado e mudou

| Item | Antes | Agora |
| --- | --- | --- |
| AVC no hospital | Faltavam contraindicações da fonte | Entraram: sonolência (não abre os olhos), dor depois de queda até afastar fratura, vasoespasmo, remédio de pressão na veia e pressão máxima abaixo de 110 |
| AVC no hospital | Tontura e enjoo: pedir liberação | Nos 2 primeiros dias, o mais seguro é não mobilizar |
| Túnel do carpo | "Deslizamento dos tendões e do nervo" | As seis posições são do deslizamento do nervo mediano. O dos tendões é outro exercício |
| Ombro congelado | Mobilização vigorosa como precaução, e "a fonte não traz contraindicações" | É contraindicação na fase de dor forte: a fonte diz que deve ser evitada |
| Ombro rígido (caso) | Pessoa com diabetes, infiltração sem ressalva | A infiltração com corticoide pode subir a glicose, e deve ser evitada com diabetes sem controle |
| Sutura do menisco | Apoio e movimento citavam a p. 9 | O quadro está na p. 8 |
| Sutura do menisco | "A fonte não define critério" na volta ao esporte | A segunda parte do consenso traz os critérios (p. 6) |
| Dor lateral do quadril (caso) | Progressão do exercício citava um trecho sobre depois da injeção | Cita a p. 4, que é a do tratamento. Tirar o que aperta e aumentar a carga andam juntos, e não um depois do outro |
| Cervicalgia, controle e carga | Só o resultado bom | Dos dois estudos sobre dor, um não achou efeito |
| Tornozelo, equilíbrio | "Inclua os eversores" | A fonte fala em medir a força deles, sem dose de treino |
| Tornozelo, equilíbrio | "Melhorou mais as notas dos questionários" | Duas das três notas |
| DPOC | "Peso nas mãos" | Peso extra ao caminhar |
| DPOC (caso) | 60 metros por minuto é "forte demais para 20 minutos" | Fica acima da faixa usada nos estudos. A fonte não testou os 20 minutos |
| Lombar | Terapia cognitivo-comportamental "junto com o exercício" | A fonte só diz que pode ser parte do plano |
| Otago | Força das pernas ligada a coxa e sóleo | Entraram bíceps femoral, gastrocnêmio e tibial anterior, que fazem os outros três exercícios |

O resto das mudanças é de precisão: "pode ser" onde a fonte diz "pode ser", "uma das primeiras escolhas" no lugar de "a primeira", o aquecimento do isométrico com faixa, o apoio do peso na fase 2 do reparo dos glúteos.

Três itens bateram sem mudar nada: *A entorse na quadra*, *A mudança de casa* e *Dor plantar no calcanhar: cuidado em passos*.

## Onde ficar de olho

- **AVC no hospital:** as duas fontes brasileiras têm limites diferentes de saturação (90% e 92% com oxigênio). O protocolo mostra os dois.
- **Sutura do menisco:** o consenso se contradiz sobre limitar o movimento por 6 semanas na ruptura vertical (p. 5 e p. 8). O protocolo diz isso. O encaminhamento por suspeita de infecção ou trombose está, na fonte, na parte da meniscectomia.
- **Túnel do carpo e ombro congelado:** as fontes não classificam a força da prova de cada exercício.

A conferência vale para o texto que foi lido. Se um arquivo mudar, ela cai, e o teste avisa ([ADR-0017](../adr/0017-conferencia-clinica-por-ia.md)).
