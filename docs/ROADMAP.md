# Roadmap

Cada fase entrega algo que funciona de ponta a ponta. Uma fase só começa quando a anterior cumpre os critérios.

| Fase | Entrega | Estado |
|---|---|---|
| 0 | Análise, decisões, provas técnicas | pronta, menos OAuth e PDF |
| 1 | Fundação, design, laboratório 3D, acervo | pronta |
| 2 | Contas, papéis, auditoria, privacidade | pronta, menos Apple |
| 3 | Fontes, PDFs e fichas conferidas pelo dono | pronta |
| 4 | Flashcards com repetição espaçada | pronta, menos os cartões de escala |
| 5 | Questionários e simulados | pronta |
| 6 | PDFs com marcações, vídeos | pronta |
| 7 | Mapas mentais e linha do tempo | pronta |
| 8 | Casos clínicos e protocolos | pronta, sem conteúdo real ainda |
| 9 | Auditoria final e lançamento | em andamento |
| 10 | Conteúdo completo, só de fontes abertas | em andamento |
| 11 | App para celular e tablet, que funciona sem internet | em andamento |

Mudei uma coisa em relação ao plano: o laboratório 3D saiu da fase 7 para a 1. Era o maior risco técnico, e o conceito anatômico que ele trouxe é a base dos cartões e questões.

Primeira versão para alunos: fim da fase 4. Login, conteúdo revisado e revisão espaçada já formam um produto que se usa todo dia.

## Critérios de aceite

Valem para toda fase: regra no backend, acesso negado testado, estados de carregando/vazio/erro, celular e computador, axe sem violação, documentação em dia, CI verde.

**Fase 2.** Cadastro, login local e Google; Apple quando houver conta. Refresh token roubado e reutilizado derruba a família inteira. Aluno não lê dado de outro aluno em nenhum endpoint. Exportar e excluir conta funcionam. Troca da chave do banco documentada e testada.

**Fase 3.** Você cadastra fonte, envia o PDF e publica fichas conferidas, sem tocar em código. Publicar sem fonte é impossível. Editar publicado cria versão nova. Upload recusa tipo falso e arquivo grande demais.

**Fase 4.** Critérios 3.7 do plano. O agendador dá o mesmo resultado que a implementação de referência do FSRS. A mesma resposta enviada duas vezes conta uma. Cerca de 64 músculos viram cartões de origem, inserção, ação e inervação, como rascunho. O laboratório abre a partir do cartão.

**Fase 5.** A tentativa guarda a versão das questões. A correção usa o gabarito dessa versão. Finalizar duas vezes não muda a nota. Prova interrompida pode ser retomada.

**Fase 6.** Marcação volta no mesmo trecho após recarregar e em outra largura de tela. PDF privado não abre por link direto. PDF sem texto avisa que não dá para buscar.

**Fase 7.** Mapa e linha do tempo têm versão em lista. Toda ligação diz o que significa.

**Fase 8.** Caso e protocolo mostram o aviso educacional e só publicam com revisão registrada.

**Fase 9.** Verificação pelo OWASP ASVS nível 2, restauração ensaiada em servidor, teste de carga com o número de alunos esperado, aviso de privacidade com revisão jurídica.

**Fase 10.** Todo o conteúdo de estudo que o app comporta (fichas, cartões, questões, simulados, mapas, linhas do tempo, casos, protocolos, vídeos e PDFs de leitura), escolhido como faria um fisioterapeuta professor, de fontes oficiais, atuais e de licença aberta que permite uso comercial ([ADR-0013](adr/0013-so-fontes-abertas.md)). Tudo entra como rascunho, com página em toda afirmação, e o dono confere antes de publicar. Nenhuma fonte fechada fica no app: fontes da carga, casos, testes e o banco no ar. O laboratório 3D ganha todos os sistemas ([ADR-0015](adr/0015-laboratorio-completo.md)).

**Fase 11.** Estudar pelo celular e pelo tablet é o motivo principal do app. Cartões, questões, casos, PDFs, vídeos e laboratório funcionam com o toque, em retrato e paisagem, testados em tamanhos de celular e de tablet. O nome visível é fisionation, como o domínio. O app é o próprio site, instalado pelo navegador com a setinha do cabeçalho, e funciona sem internet ([ADR-0021](adr/0021-app-sem-internet.md)). Mudança nas telas e no conteúdo chega sozinha. As telas do plano pago e do "adiantar" ([ADR-0014](adr/0014-planos.md)) entram aqui.

## Pendências

- **Protocolo do AVC no hospital** (fase 10): os 11 casos e os outros 11 protocolos foram publicados em 25/12/2026, por ordem do dono. Este fica fora até um fisioterapeuta ler.
- **Fichas das 1.673 estruturas** (fase 10): publicadas em 25/12/2026, com 118 questões e 12 mapas. O que ficou sem fonte está na lista de cada lote e na [releitura](conferencia/releitura.md).
- **Testar o app num celular de verdade** (fase 11): instalar pela setinha, pôr em modo avião, estudar e voltar. Só foi testado em navegador que imita celular.
- **Cloudflare** (fase 9): subir o TLS mínimo para 1.2 e ligar o DNSSEC ([passos](COMPUTADOR.md)). Hoje a borda aceita TLS 1.0 e 1.1.
- **Peças do modelo 3D com nome ou lugar errado** (fase 10): quadril virado 90 graus, colo sigmoide, colo descendente e outras. A lista está na [releitura](conferencia/releitura.md).
- **Conferir o que está no ar** (fase 10): as fichas, os cartões, as questões, os mapas, as linhas do tempo e os simulados dos nove lotes foram publicados por ordem do dono, sem ele ter conferido página por página. As listas: [1](conferencia/lote-1.md), [2](conferencia/lote-2.md), [3](conferencia/lote-3.md), [4](conferencia/lote-4.md), [5](conferencia/lote-5.md), [6](conferencia/lote-6.md), [7](conferencia/lote-7.md), [8](conferencia/lote-8.md) e [9](conferencia/lote-9.md).
- **Importador** (fase 10) de vídeos, com `ShippedDrafts`, como os outros. Só faz sentido quando houver um vídeo com licença confirmada.
- **Limpar o banco no ar** (fase 10): o dono atualiza e apaga as fontes fechadas pela tela ([passos](COMPUTADOR.md)).
- **Telas do plano pago** e do "adiantar": o dono deixou para outro momento, em 25/12/2026. O backend está pronto ([ADR-0014](adr/0014-planos.md)).
- **Cobrança** do plano pago, depois das decisões listadas na ADR-0014.

## Registro

### 26/12/2026, fase 11: o app que funciona sem internet

O dono pediu um app para estudar sem internet, com uma setinha de baixar à esquerda de "Sair", e a melhor segurança possível: [ADR-0021](adr/0021-app-sem-internet.md).

- sem internet, ou com o notebook desligado, o aparelho responde por conta própria: cartões, questões, casos, protocolos, fichas, mapas, marcações e o laboratório 3D
- o que se faz fica numa fila cifrada e vai sozinho quando a conexão volta; o servidor confere e recalcula tudo
- AES-256-GCM no aparelho, com chave que o navegador não entrega; sair da conta apaga
- **achado e consertado:** a proteção CSRF não valia para quem já tinha entrado na conta, e o código trocava a cada pedido
- **achado e consertado:** o `.env` com as chaves podia ser lido por qualquer conta do Windows do notebook
- cabeçalhos novos, contêineres só de leitura e limite de processos

### 25/12/2026, a frase do selo

O dono pediu que o selo diga "Conferido com base nas fontes presentes no acervo". Vale para fichas, casos e protocolos: [ADR-0020](adr/0020-frase-do-selo.md). Os PRs 44 a 68 foram para o site no mesmo dia, com 1.672 fichas, 118 questões e 12 mapas em rascunho.

### 25/12/2026, fase 10: tudo que é novo conferido frase por frase

O dono viu o site de ensaio e mandou verificar o conteúdo inteiro.

- as 3.700 frases diferentes das fichas novas lidas ao lado da página citada, mais as 118 questões e os 12 mapas
- seis correções de fato e 91 textos que estavam no campo errado: [releitura](conferencia/releitura.md)
- o campo "O que limita" passou a se chamar "O que limita ou segura"

Conferido por IA. Nenhum profissional de saúde leu.

### 25/12/2026, laboratório: o acidente ósseo só aparece quando escolhido

O dono pediu, ao testar: osso como a maxila, com 22 acidentes, enchia a tela de pontos.

- o osso abre sem nenhum ponto. Tocar num nome da lista mostra o ponto; tocar de novo esconde. Vários podem ficar à vista
- "Mostrar todos" e "Esconder todos" no alto da lista. Bolinha vazia quer dizer escondido
- a busca, os links e o endereço que citam um acidente já abrem com ele à vista
- em "O que mostrar", a opção virou "Origem e inserção no osso" e vale só para os pontos dos músculos

### 25/12/2026, fase 10, lotes 10 a 29: ficha para todas as estruturas

As 1.830 estruturas do laboratório têm ficha. Eram 157.

- 1.673 fichas novas, em vinte lotes, cada um com a lista do que entrou, do que ficou vazio e de onde as fontes discordam: [10](conferencia/lote-10.md) a [29](conferencia/lote-29.md)
- cartão só nas estruturas que servem para a fisioterapia. As outras são só para ler
- 332 fontes novas, todas de licença aberta que permite uso comercial: [lista](FONTES_DAS_FICHAS.md). O livro de Gray, de 1910, nunca é a única fonte de um campo
- [118 questões e 12 mapas](conferencia/questoes-dos-sistemas.md) dos sistemas que ganharam ficha
- no fim, as fichas foram [relidas e cruzadas entre si](conferencia/releitura.md)

Tudo é rascunho e leva o selo da IA. Nenhum profissional de saúde leu.

Verificado: os testes do CI em cada PR. Não verificado: as fichas novas abertas uma a uma na tela, e o app num celular de verdade.

### 25/12/2026, fichas para todo tipo de estrutura: a base

O dono aprovou o plano: campos próprios para cada tipo, selo da IA nas fichas novas, cartões só das estruturas principais, e os lotes 10 a 29 sem pausa.

- doze tipos de ficha, cada um com os seus campos. O de músculo não mudou
- a ficha diz quem conferiu e, quando a fonte só fala do grupo, de que grupo ela fala
- Estudar e os cartões de leitura ganharam o filtro por sistema
- a lista de fichas que o celular baixa vai sem o texto: com 1.830 fichas seriam cerca de 1,6 MB a cada visita
- a tabela de cartões foi refeita para aceitar os campos novos. Um teste leva cartão, revisão e progresso de antes para depois da troca

A decisão: [ADR-0019](adr/0019-fichas-por-tipo.md).

### 25/12/2026, tela mais leve e o dedo como seta

O dono pediu, no celular, um modo de passar o dedo e ver os nomes, como com o mouse, e uma tela com menos texto junto, em que ele escolhe o que aparece.

- **Seta:** botão no palco do laboratório, só em tela de toque. Ligado, um dedo move a seta, que fica acima dele, e o nome aparece. Tirar o dedo deixa o nome na tela; tocar no nome abre a ficha. Dois dedos giram e aproximam. A escolha fica guardada
- **Fontes:** escondidas até a pessoa pedir, num botão só para o app todo ([ADR-0018](adr/0018-fontes-sob-demanda.md)). O protocolo do AVC ficou com 6.621 px de altura no celular, em vez de 11.629
- **Ficha do laboratório em partes** que abrem pelo título. O app lembra quais ficam abertas
- **"O que mostrar"**, no palco: nomes, pontos, fontes e tema escuro. No toque, a câmera ficou com dois botões, e os outros três vêm quando pedidos
- o nome que aparece ao passar o mouse não é mais cortado na beirada do palco

Não testado em celular de verdade: o toque foi simulado no Chrome.

### 25/12/2026, casos e protocolos conferidos por IA

O dono mandou conferir "tudo como um anatomista faria" e aceitou trocar a frase do selo, que dizia que ele tinha aberto as páginas.

- os 11 casos e os 12 protocolos foram comparados com as 132 páginas citadas. Mudaram 20 dos 23. O mais sério: o protocolo do AVC não trazia quatro contraindicações da fonte, como a pessoa sonolenta que não abre os olhos
- o selo agora diz "Conferido por inteligência artificial com as fontes. Nenhum profissional de saúde revisou." Se o dono conferir um item, o selo passa a dizer que foi ele
- a conferência vale para um texto: se o arquivo mudar, ela cai, e o teste avisa
- as correções chegam aos rascunhos que já estão no site, se ninguém mexeu neles
- no Safari, o índice do laboratório pulava ao rolar, e o clique podia cair na estrutura de baixo. A lista estimava a altura das linhas que não estavam à vista, e os nomes de duas linhas eram mais altos. Agora ela mede todas, e abre tão rápido quanto antes

Nada foi publicado. O que mudou, item por item: [conferencia/clinica.md](conferencia/clinica.md). A decisão: [ADR-0017](adr/0017-conferencia-clinica-por-ia.md).

### 25/12/2026, laboratório: nomes conferidos e acidentes em todos os ossos

O dono pediu a conferência de tudo o que dizia "Aguarda revisão" no laboratório, e os acidentes ósseos que faltavam, como os da maxila.

- os 1.819 nomes em português foram comparados com a lista da terminologia, um por um, e agora mostram "Conferido", em verde. Mudaram 21 nomes e 16 números, e 80 estruturas ganharam nome
- são 1.166 acidentes, todos com ponto no 3D; eram 594, e 96 não tinham ponto. Cada vértebra, costela, metacarpo, metatarso e falange tem os seus, em vez de mandar para o osso de exemplo
- 15 pontos do arquivo de origem estavam no lugar errado, como as linhas supracondilares do fêmur, trocadas entre si, e o hiato do sacro, marcado em cima
- a peça que o arquivo de origem chama de ínsula é o giro subcentral
- num texto, "processo espinhoso da C7" leva à C7, e não mais à L3

O que foi comparado, como cada ponto foi achado e onde o lugar é aproximado: [conferencia/laboratorio.md](conferencia/laboratorio.md). Quem conferiu foi o Claude; nenhum anatomista revisou.

### 25/12/2026, fase 11: o toque e as cores do laboratório no app todo

O dono deixou o plano pago para depois e pediu duas coisas: consertar o que faltava no toque e levar as cores do laboratório para o resto do app, sem mexer no visual do laboratório.

Feito no toque:

- nome de acidente ósseo não fica mais embaixo de botão, de outro nome ou em cima de outro ponto
- celular deitado: o palco do laboratório tinha 107 px numa tela de 412, com um grupo de botões em cima do outro. O menu subiu para o cabeçalho, a ficha foi para o lado, e o palco ficou com 70% da altura
- entre baixar os modelos e desenhar, o palco ficava vazio sem aviso. Agora diz "Abrindo o 3D…"
- PDF: se o toque na cor desfazia a seleção, nada era destacado; arrastar pelo branco do fim da linha selecionava quase a página toda, também com o mouse. As cores ficam à vista enquanto há um trecho escolhido
- instrução de mouse e de teclado só aparece para quem usa os dois

Feito no visual ([ADR-0016](adr/0016-cores-do-laboratorio.md), [guia](DESIGN.md)): papel, tinta e vinho em todas as telas, nos dois temas; o menu no alto, como no laboratório; a entrada virou uma prancha de atlas, com o corpo metade osso, metade músculo, e um sumário no lugar do parágrafo de links; Estudar e Questões em duas colunas; casos, mapas e protocolos em índice.

O nome que a pessoa vê passou a ser fisionation: telas, aba, e-mails, ícone e o crédito da foto do laboratório. Pacotes, banco, variáveis e pastas continuam com o nome antigo, porque mudar isso quebraria a instalação sem ganho para quem usa.

Verificado: os testes novos rodam em computador, celular em pé e deitado, tablet em pé e deitado; o axe passou em 31 telas, nos dois temas, em computador e celular, com todo o conteúdo publicado num banco de ensaio; o laboratório foi comparado ponto a ponto antes e depois, e só mudaram a marca no canto e a frase de ajuda; o detector do impeccable só acusa o fundo creme, que é escolha do dono.

Não verificado: aparelho de verdade. O navegador dos testes não imita segurar o dedo para selecionar texto: o teste escolhe o trecho por dentro da página e toca na cor.

### 24/12/2026, teste do toque no laboratório

O teste "tocar no modelo escolhe a estrutura" falhou na `main`, com o mesmo código que tinha passado no PR. O app estava certo. O canvas nasce com 300x150 e só cresce depois de medir o palco; o teste às vezes media antes disso e tocava fora do corpo. Agora ele espera o canvas ocupar o palco.

Verificado nas máquinas do GitHub: com a medida do palco atrasada de propósito em 4 segundos, o teste antigo falha nas 10 vezes e o novo passa nas 10; sem atraso, o novo passa 50 vezes seguidas, em computador e celular.

### 23/12/2026, lotes 4 a 9 no ar

O dono mandou publicar os lotes 4 a 9. Foram ao ar 53 fichas, 68 cartões, 385 questões, 9 mapas mentais, 7 linhas do tempo e 4 simulados. Com os lotes 1 a 3, são 157 fichas, 360 cartões, 587 questões, 17 mapas, 7 linhas e 7 simulados.

Como foi feito: cópia do banco conferida por resumo criptográfico, ensaio num banco temporário com os lotes 1 a 3 já publicados, versão nova do app (o site ficou 32 segundos fora do ar) e publicação pela conta do dono, com a lista de itens igual à do repositório.

Ficaram de fora, de propósito, os 11 casos e os 12 protocolos: publicar por roteiro gravaria uma conferência que ninguém fez.

Achado ao conferir no site, e corrigido:

- no tema escuro, as etiquetas dos eventos nas linhas do tempo ("Marco" e o assunto) saíam com texto quase preto em fundo escuro. O teste só olhava o tema claro; agora olha os dois
- no laboratório e na leitura da ficha, o link da fonte tinha 20 px de altura e encostava na fonte de baixo ou no nome com link de cima. Agora tem 24 px

Verificado no site: 587 questões disponíveis, os 7 simulados na lista, os 24 mapas e linhas respondendo, e nenhum erro nos registros do app. Num banco temporário com o mesmo conteúdo, os 24 mapas e linhas e mais 10 telas passaram pelo axe nos dois temas; os dois defeitos acima foram os únicos. Depois da correção, nada nas 7 linhas do tempo, nos dois temas, nem nas 24 fichas com mais fontes, na leitura e no laboratório, em computador e celular.

Não verificado: aparelho de verdade; o começo ao fim de cada simulado novo no site, porque isso gravaria tentativas na conta do dono.

### 23/12/2026, testes em outros navegadores e com leitor de tela

O dono pediu os testes que os lotes 5 a 9 deixaram de fora.

Achado e corrigido:

- entrar no Firefox às vezes falhava na primeira visita. Três pedidos saíam juntos, cada resposta trazia um código de segurança (CSRF), e o Firefox mostrava à página um código que não era o guardado. Agora um pedido busca o código, e os outros esperam por ele
- quem tocava em Entrar antes de a primeira resposta chegar era recusado, com "A página ficou desatualizada": o pedido esperava o código, mas saía sem ele. Apareceu no Safari do iPhone simulado, e vale para qualquer navegador com internet lenta
- quando o 3D falhava na hora de desenhar, ficava a figura parada, sem aviso e com botões que não faziam nada. Agora o app avisa, esconde os botões e deixa tentar de novo
- a resposta trocada por outra ficava sem ler, e a conexão ficava presa no Chrome
- protocolo, caso, mapa, vídeo, PDF e prova não mudavam o título da aba, e a prova não tinha título principal
- no celular, a câmera do laboratório ficava embaixo dos botões do canto, e a barra de baixo tapava o que recebia o foco pelo teclado
- links de fonte tinham menos que 24 px, e o mesmo exercício em duas fases tinha o mesmo nome para o leitor de tela

O CI passou a rodar os testes de navegador também no Firefox e no WebKit, o motor do Safari, em tela grande e de celular.

Verificado nas máquinas do GitHub: os testes de navegador no Chrome, no Firefox e no WebKit; os 11 casos feitos até o fim, os 12 protocolos, os mapas e as linhas do tempo em 7 telas (Chrome, Android, Firefox grande e estreito, Safari, iPhone e iPad, imitados); a árvore de acessibilidade, o axe e o caminho do teclado em 15 telas e em todo o conteúdo clínico; e o leitor de tela NVDA, de verdade, lendo um protocolo, andando pelos títulos e respondendo um caso só com o teclado.

No Safari de verdade, em Macs do GitHub, e no Safari do iPhone simulado: entrar e sair, 7 telas, 3 protocolos, um caso até o fim, um mapa, uma linha do tempo, um simulado e o laboratório. No iPhone simulado, 8 entradas seguidas passaram com a correção, e o 3D apareceu com os nomes no lugar. O robô da Apple não digita nem toca no iPhone simulado, nem numa página vazia: lá os campos e os toques foram feitos por dentro da página, então teclado e dedo não foram testados.

O 3D falhou uma vez num iPhone simulado e abriu na página seguinte. Em mais de 40 aberturas depois disso não falhou de novo, e a causa não foi achada. No Mac sem placa de vídeo ele não abre. No Mac com WebGL os modelos carregaram, mas a ferramenta de foto não mostra o desenho.

Não verificado: celular de verdade e leitor de tela com uma pessoa usando. O envio e a leitura de vídeo não foram testados no motor do Safari, porque o dos testes não grava o vídeo de mentira.

### 22/12/2026, fase 10, lote 9: idoso, neurologia, respiratória e profissão

Entrou: 65 questões, 3 casos fictícios (queda no idoso, AVC no hospital e DPOC), 3 protocolos (Otago, AVC nos primeiros dias e DPOC com pouco equipamento), 2 mapas (AVC e depois da UTI), a linha do tempo da profissão no Brasil e o segundo simulado geral, com 50 questões dos lotes 6 a 9. São 9 fontes novas, todas do [mapa aprovado](MAPA_DO_CONTEUDO.md); os endereços oficiais de duas leis foram achados agora. Tudo é rascunho até o dono publicar. O que conferir está em [conferencia/lote-9.md](conferencia/lote-9.md).

Com ele, os nove lotes do mapa estão escritos. Falta o dono conferir e publicar.

O protocolo do AVC tem limites de pressão e batimento tirados de quadros em imagem: é o que mais pede conferência. A síndrome pós-UTI ficou sem protocolo, porque a diretriz não dá dose.

Verificado: o teste que importa todo o `content/`; cada número procurado na página citada, e os dos quadros em imagem lidos na página; e, num banco temporário, a revisão e a publicação de tudo, os 2 mapas sem rótulo cortado nem sobreposto, os 3 protocolos, a linha do tempo, o simulado e os 3 casos feitos do começo ao fim em tamanho de celular.

Não verificado: aparelho de verdade, Safari e Firefox. A conferência do dono ainda falta.

### 22/12/2026, fase 10, lote 8: coluna na clínica

Entrou: 40 questões, 2 casos fictícios (dor lombar recente e dor cervical crônica), 3 protocolos (dor lombar conforme o tempo, e dois programas de exercício para o pescoço) e 1 linha do tempo. São 5 fontes novas, todas do [mapa aprovado](MAPA_DO_CONTEUDO.md). Tudo é rascunho até o dono publicar. O que conferir está em [conferencia/lote-8.md](conferencia/lote-8.md).

A diretriz de dor lombar não dá dose de exercício, e o protocolo avisa. A dose do pescoço vem de um estudo por programa.

Verificado: o teste que importa todo o `content/`; cada número procurado na página citada; e, num banco temporário, a revisão e a publicação de tudo, os 3 protocolos, a linha do tempo e os 2 casos feitos do começo ao fim em tamanho de celular.

Não verificado: aparelho de verdade, Safari e Firefox. A conferência do dono ainda falta.

### 22/12/2026, fase 10, lote 7: membro inferior na clínica

Entrou: 60 questões, 4 casos fictícios (entorse, dor no calcanhar, artrose do joelho e dor lateral do quadril), 4 protocolos (equilíbrio na instabilidade do tornozelo, dor no calcanhar em passos, sutura do menisco e reparo dos glúteos) e 3 linhas do tempo. São 14 fontes novas, todas do [mapa aprovado](MAPA_DO_CONTEUDO.md). Tudo é rascunho até o dono publicar. O que conferir está em [conferencia/lote-7.md](conferencia/lote-7.md).

Dois protocolos são de depois de cirurgia, com prazos e proibições: são os que mais pedem conferência. LCA, artrose e entorse recente ficaram sem protocolo, porque as fontes não dão uma dose ou dizem que nenhum programa é melhor.

Verificado: o teste que importa todo o `content/`; cada número procurado na página citada; e, num banco temporário, a revisão e a publicação de tudo, os 4 protocolos, as 3 linhas do tempo e os 4 casos feitos do começo ao fim em tamanho de celular.

Não verificado: aparelho de verdade, Safari e Firefox. A conferência do dono ainda falta.

### 22/12/2026, fase 10, lote 6: ombro, cotovelo e mão na clínica

Entrou: 40 questões, 2 casos clínicos fictícios (ombro congelado e epicondilite lateral), 2 protocolos (ombro congelado por fase e túnel do carpo sem cirurgia) e 1 linha do tempo (fases do ombro congelado). São 5 fontes novas, todas do [mapa aprovado](MAPA_DO_CONTEUDO.md). Tudo é rascunho até o dono publicar, e caso e protocolo pedem a revisão página por página. O que conferir está em [conferencia/lote-6.md](conferencia/lote-6.md).

Feito no app: `content/protocolos` entra sozinho quando o app sobe, com as mesmas regras do resto ([ADR-0012](adr/0012-casos-e-protocolos.md)). Os casos ganharam as mesmas proteções: um item com defeito fica de fora e não derruba a subida, e o caso já entra ligado às questões, aos mapas e aos protocolos dele.

Não há protocolo de dor subacromial nem de epicondilite lateral. As duas fontes dizem que falta definir a dose, e sem dose na fonte não há dose no app.

Verificado: o importador, com teste que falhou antes de existir; o teste que importa todo o `content/`, que agora também confere casos e protocolos e se algum texto foi cortado; e, num banco temporário, a revisão e a publicação de tudo, os 2 protocolos, a linha do tempo e os 2 casos feitos do começo ao fim em tamanho de celular.

Não verificado: aparelho de verdade, Safari e Firefox. A conferência do dono ainda falta.

### 22/12/2026, fase 10, lote 5: avaliação, exercício e dor

Entrou: 110 questões (60 de avaliação e 50 de exercício e dor), 4 mapas mentais, a primeira linha do tempo (cicatrização do músculo) e 2 simulados: o de avaliação e o geral da primeira metade do curso. Tudo é rascunho até o dono publicar. O que conferir, página por página, está em [conferencia/lote-5.md](conferencia/lote-5.md).

São 22 fontes novas no app. Todas já estavam no [mapa aprovado](MAPA_DO_CONTEUDO.md), menos a revisão da lesão muscular (CC BY 3.0), que o dono liberou para a linha do tempo.

Ficou de fora, de propósito: as conclusões sobre cinesiologia aplicada da revisão do teste de força, os remédios da revisão da lesão muscular e as perguntas dos questionários, que têm dono.

Verificado: o teste que importa todo o `content/` passou, com página em cada item. Cada número escrito foi procurado, por programa, na página citada; sobraram só os números inventados de exemplo e as contas. Num banco temporário, tudo foi publicado sem erro, os 4 mapas não têm nome cortado nem em cima de outro, a linha do tempo abriu em computador e em tamanho de celular, e os 2 simulados começaram.

Não verificado: aparelho de verdade, Safari e Firefox. A conferência do dono ainda falta.

### 22/12/2026, fase 10, lote 5: importador de linhas do tempo

Feito no app: `content/linhas-do-tempo` entra sozinho quando o app sobe, com as mesmas regras dos mapas: uma vez só, como rascunho, e o que o dono editou ou descartou prevalece.

A linha do tempo só contava em anos do calendário, e a do lote 5, como as dos lotes 6 a 8, é de fases da reabilitação. Agora ela conta também em meses, semanas ou dias ([ADR-0011](adr/0011-mapas-e-linhas-do-tempo.md)). Fora do calendário, só vai ao ar dizendo a partir de quando conta, como "dia da cirurgia". As linhas que já existem continuam em anos.

Ainda não há linha do tempo em `content/`: a primeira vem com o conteúdo do lote 5.

Verificado no CI: 133 testes do backend, 65 do frontend e 108 de navegador, em computador e celular. Entre eles: a linha entra uma vez e não volta depois de descartada; em semanas, não publica sem ponto de partida; a gravada antes desta mudança continua em anos.

Não verificado: linha do tempo com conteúdo real, porque ainda não há nenhuma.

### 22/12/2026, fase 10, lote 4: tronco, cabeça e pescoço

Entrou: 53 fichas (os 17 músculos que faltavam e 36 ossos, com o sacro), 70 questões, 3 mapas mentais (coluna, respiração, nervos da cabeça e do pescoço) e o simulado 4. Com isso, os 71 músculos do mapa têm ficha. Três fontes novas, todas CC BY 4.0: artigos sobre os músculos da face, o platisma e os nervos da parede do abdome. Deles só entrou a anatomia. Tudo é rascunho até o dono publicar. O que conferir, página por página, está em [conferencia/lote-4.md](conferencia/lote-4.md).

Achado ao ler as fontes: o manual de Iowa e o livro da USQ são adaptados da OpenStax. Eles não valem como segunda opinião sobre ela, e o da USQ ficou de fora. O Hands-on Anatomy foi cruzado com a OpenStax e, na face e no abdome, com os artigos.

Corrigido no laboratório, ao abrir cada estrutura do lote:

- o nome de um músculo depois de "plexo", "artéria", "veia", "nervo" ou "ligamento" não vira mais link para o músculo. "Plexo braquial" levava ao braquial;
- "processo espinhoso" e outros acidentes que só têm ponto na L3 não viram link quando o texto fala de outra vértebra;
- nervo craniano vira link também sem o número: "nervo facial";
- as áreas da maxila e do palatino passaram do pterigoideo lateral para o medial, como dizem as fontes.

Verificado: 129 testes do backend, 60 do frontend e 106 de navegador, em computador e celular, com banco vazio. Num banco temporário, tudo foi publicado sem erro, e as 69 estruturas citadas por ficha, questão ou mapa do lote abriram no laboratório com o nome, a peça e a ficha certos. Nos três mapas, nenhum nome encosta em caixa ou em outro nome.

Não verificado: aparelho de verdade, Safari e Firefox. A conferência das páginas foi feita no texto e no desenho dos PDFs; a do dono ainda falta.

### 22/12/2026, laboratório 3D completo e o retorno das alunas

O dono trouxe o que as alunas acharam e pediu o laboratório igual ao Atlas Anatômico Humano ([ADR-0015](adr/0015-laboratorio-completo.md)).

Feito no laboratório, escrito do zero:

- todos os sistemas: ossos, articulações, músculos, nervos, vasos, órgãos, linfonodos e pele, em corpo masculino ou feminino. São 1.830 estruturas; antes eram 723;
- cor por tecido, no lugar da transparência que confundia osso, músculo e articulação. Raio X e opacidade ficam para quem quiser;
- articulação aparece com qualquer região escolhida. Antes só aparecia no corpo todo, porque o catálogo não dizia a região dela;
- 594 acidentes ósseos com nome; os 498 que o modelo marca têm ponto no osso, e tocar leva a câmera até lá;
- os ossos em que cada músculo se prende, com origem e inserção quando a ficha publicada diz;
- corte sagital, coronal e transversal, com a lista do que ele atravessa, e fatia preenchida, como na tomografia;
- vista explodida, caminho do sangue e dos impulsos, segmentos e interior dos pulmões, favoritas, busca por qualquer nome, atalhos de teclado, imagem salva com o crédito da licença, tela cheia;
- versão leve dos modelos, que celular e computador sem placa de vídeo usam sozinhos. Sem placa, a luz também é mais simples: montar a de estúdio congelava a página por segundos.

Feito fora dele: nome de estrutura vira link para o laboratório em ficha, cartão e correção de questão; cartões de leitura, só com informação, em Estudar; treino só com as questões de uma estrutura; fontes EB Garamond e Source Sans 3; React Router no lugar do TanStack Router.

Corrigido: "Conferir" numa questão dava erro quando a sessão tinha vencido. O app renovava a sessão, mas reenviava um pedido que já tinha sido lido. E quem estava com a sessão perdida não via nem o que é aberto a visitante.

Saiu: o serviço que baixava os modelos de fora ao subir. Eles vêm com o app.

Verificado: 129 testes do backend, 57 do frontend e 106 de navegador, em computador e celular, com axe nos dois temas. Um banco criado pela versão anterior, com 104 fichas, 292 cartões, 484 questões, 8 mapas e 3 simulados publicados e uma prova feita, abre na versão nova sem perder nada, e nenhum item fica sem peça no 3D.

Não verificado: aparelho de verdade, desempenho num celular fraco, Safari e Firefox, leitor de tela com uma pessoa usando. Os nomes em português são tradução do projeto, com o número da TA2, e esperam a conferência do dono. Parte das 52 peças que vieram do atlas é esquemática; a tela avisa.

### 21/12/2026, fase 10, lote 3: membro inferior e simulados

Entrou: 44 fichas (os 27 músculos do membro inferior e 17 ossos), 80 questões, 3 mapas mentais (quadril, joelho, tornozelo e pé) e 3 simulados: fundamentos, membro superior e membro inferior. Uma fonte nova, o artigo dos nervos dos adutores (CC BY 4.0). O sacro fica para o lote 4, com o tronco. Tudo é rascunho até o dono publicar. O que conferir, página por página, está em [conferencia/lote-3.md](conferencia/lote-3.md).

Feito no app: `content/simulados` entra sozinho quando o app sobe, depois das questões, com as mesmas regras. Questão que o dono já descartou fica de fora do simulado.

Corrigido: descartar uma questão que estava num simulado dava erro de banco. Agora ela sai do simulado junto.

### 21/12/2026, fase 10, correção do lote 1: um capítulo com outra licença

Achado ao ler as fontes do lote 3: o manual de Iowa é CC BY 4.0, mas o rodapé do Lab 6 diz CC BY-NC-SA 4.0. Cinco questões de fundamentos citavam esse capítulo. Passaram a citar o capítulo 10 da OpenStax, conferido frase a frase; o texto delas não mudou. O site no ar ainda não tinha recebido o lote 1.

Os Labs 1, 4, 5 e 7, os outros citados, dizem CC BY 4.0. Um teste recusa qualquer outro laboratório.

Fonte nova: Anatomy and Physiology 2e, da OpenStax, só na revisão de 11/03/2026. A troca para NC foi em 19/03/2026, e o histórico do repositório da editora mostra as duas licenças.

### 21/12/2026, fase 10, lote 2: cotovelo, antebraço, mão e plexo braquial

Entrou: 38 fichas (28 músculos do antebraço e da mão e 10 ossos), 49 questões e 5 mapas mentais: dois de fundamentos, um do ombro, um do cotovelo aos dedos e um do plexo braquial. Com o lote 1, o membro superior fica com 82 questões. Uma fonte nova, o artigo do plexo braquial (CC BY 3.0). Tudo é rascunho até o dono publicar. O que conferir, página por página, está em [conferencia/lote-2.md](conferencia/lote-2.md).

Feito no app: `content/mapas` entra sozinho quando o app sobe, com as mesmas regras das fichas e das questões. Nos mapas que vêm com o app, toda ligação tem página, mesmo as da hierarquia, que na tela podem ficar sem. O teste do conteúdo recusa mapa que não esteja pronto para publicar.

No desenho do mapa, o nome da ligação ficava atrás das caixas quando era comprido, e a relação cruzada na mesma coluna passava por trás delas. Agora o vão entre as colunas é maior, o nome quebra em linhas e a relação cruzada passa pela direita. Medido nos cinco mapas: nenhum nome encosta em caixa ou em outro nome.

Conferido na fonte: treze pontos em que as fontes erram, discordam ou não dizem, listados na conferência. O que nenhuma fonte diz ficou de fora: de que nervo saem os interósseos, e de que fascículo saem o radial, o mediano e o ulnar.

### 21/12/2026, fase 10, lote 1: fundamentos e ombro

O dono aprovou o [mapa do conteúdo](MAPA_DO_CONTEUDO.md) e mudou a regra de licença: a permissão vale onde quer que esteja escrita, e não só dentro da obra ([ADR-0013](adr/0013-so-fontes-abertas.md)). NC e ND continuam fora, porque ali o uso com plano pago não é permitido.

Entrou: 22 fichas (19 músculos do ombro e do braço, clavícula, escápula e úmero) e 73 questões dos seis tipos (40 de fundamentos e 33 de ombro), com explicação em cada alternativa e página em cada citação. Três fontes novas, todas CC BY. Tudo é rascunho até o dono publicar. O que conferir, página por página, está em [conferencia/lote-1.md](conferencia/lote-1.md).

Feito no app: `content/fichas` e `content/questoes` entram sozinhos quando o app sobe. A tabela `shipped_draft` guarda o que já entrou: cada item entra uma vez, o que o dono editou fica e o que ele descartou não volta. Ficha que o dono já tem não é coberta. Item com defeito fica de fora com aviso no log, e o app sobe. Questões que não são de uma região só ganharam o filtro "Corpo todo".

Conferido na fonte: o Hands-on Anatomy tem quatro erros ou contradições nesse trecho, listados na conferência, e nenhum foi copiado. Ele também tem 42 figuras "usadas com permissão do autor", que a licença do livro não cobre: serve para citar, não para abrir o PDF no app.

### 21/12/2026, fase 10, limpeza

Saiu do repositório tudo que vinha de fonte sem licença que sirva: 20 das 21 fontes da carga, os quatro casos clínicos, a conferência que lia as aulas (`RealSourcesCheck`) e a extração de rascunhos de ficha, que só funcionava com o formato daquelas aulas. Os testes agora citam fontes inventadas, criadas por eles mesmos.

Os 161 nomes em português do laboratório citavam as aulas e o guia. Passaram a citar o número do termo na Terminologia Anatomica, pela lista aberta do Z-Anatomy (CC BY-SA 4.0). Modelos, estruturas e nomes ficaram iguais, conferido comparando o catálogo antigo com o novo. Dos 161, 93 têm a mesma grafia da lista; nos outros 68 a lista usa outra forma, deixa o latim ou só tem o termo do grupo.

Para o banco que já está no ar, Administração → Fontes ganhou "Fontes que não servem": mostra as fontes sem licença, o que segura cada uma, e apaga as que nada segura, com cópia do banco antes. Conteúdo publicado ou escrito pelo dono nunca é apagado.

Conferido na fonte: o livro da OpenStax, que era o ponto de partida, mudou de licença. A edição atual (Anatomy and Physiology 2e) é CC BY-NC-SA 4.0 e não serve. O Z-Anatomy avisa que o que publicar a partir de 2027 será NC; a versão usada aqui continua CC BY-SA.

### 21/12/2026, conteúdo antes do app, e os planos

Decidido pelo dono: o conteúdo vem antes do app móvel, para não refazer telas depois. A fase 10 passa a ser o conteúdo e a 11, o app. Haverá plano grátis e pago; o pago adianta os próximos dias de estudo ([ADR-0014](adr/0014-planos.md)).

Feito: backend dos planos. Tabela `user_plan` com validade; no grátis, até 20 cartões novos por dia; no pago, adiantar de 1 a 7 dias; a administração dá o plano; o plano aparece na conta, na exportação e na auditoria.

Consequência: com plano pago, fonte CC BY-NC também sai ([ADR-0013](adr/0013-so-fontes-abertas.md)). Das 21 fontes da carga, só os modelos 3D servem; os quatro casos precisam de fonte nova.

Verificado: `StudyFlowTest` cobre o limite do grátis, o bloqueio do adiantar, o plano dado pela administração, o adiantar no pago, a validade vencida e a recusa para quem não é da administração.

### 21/12/2026, mudança de rumo do conteúdo e do produto

Decidido pelo dono: o app só usa fonte de licença aberta, porque não vai haver autorização das docentes ([ADR-0013](adr/0013-so-fontes-abertas.md)). O motivo principal do app é estudar pelo celular e pelo tablet. Primeiro o plano era a Play Store; no mesmo dia, o dono trocou por um APK instalado fora da loja. O nome passa a ser fisionation, como o domínio. O site está no ar em https://fisionation.com.br, no computador do dono, pelo túnel da Cloudflare.

Levantamento: 19 das 21 fontes e 3 dos 4 casos dependem de fonte sem licença aberta (com o plano pago, viraram 20 e 4). O laboratório 3D fica como está: os modelos são abertos. Nada foi apagado ainda: a limpeza é a fase 11.

### 21/12/2026, fase 9, servidor e primeiros casos

Feito: instalador do servidor (`deploy/instalar.sh`), cópia de segurança num arquivo (`deploy/copiar.sh`), manual completo ([INSTALACAO.md](INSTALACAO.md)), imagens para ARM e quatro casos fictícios como rascunho (`content/casos`), com página em cada afirmação.

Decidido pelo dono: até 5 alunos no começo; o controlador é ele mesmo, como pessoa física; casos fictícios em vez de relatos; servidor grátis, de preferência na Oracle; Play Store mais para frente.

Medido: com 1 núcleo e 256 MB para o Java, 20 alunos simulados ao mesmo tempo, 95% das respostas em até 0,1 s e nenhum erro.

Verificado: o CI instala com o instalador, em Intel/AMD e em ARM, e faz backup e restauração nos dois. Os quatro casos passam nas regras de revisão.

Não verificado: servidor da Oracle de verdade, Registro.br, Brevo e Google com as contas do dono. As páginas citadas foram lidas no texto extraído dos PDFs publicados; quem confere no arquivo é o dono, antes de publicar.

### 21/12/2026, fase 9, telas e textos

Feito: cada tela vista em computador e celular, nos temas claro e escuro, como visitante, aluno e administração, inclusive edição, leitor de PDF, sessão de estudo e percurso de caso.

Corrigido:

- O Acervo mostrava a qualquer visitante a observação editorial das fontes, que é recado do dono. Agora ela sai só na administração, e a API pública não a envia.
- Editar uma fonte pela tela apagaria o DOI dela, porque o formulário não tinha o campo. Nenhuma fonte tinha DOI, então nada se perdeu.
- A tela de Fontes falava em área docente, que não existe (ADR-0008).
- No celular: "Laboratório 3D" quebrava em duas linhas no menu, e os botões de tamanho do leitor se separavam.
- No laboratório, os botões e o crédito dos modelos ficavam em cima dos pés do esqueleto.
- Caixas de escolha sem estilo e pequenas demais para o dedo, título de capítulo de vídeo espremido, botão esticado e espaçamentos.
- O navegador deixava aberta a conexão da renovação de sessão, porque ninguém lia a resposta.

Verificado: 112 testes do backend, 27 do frontend e 88 de navegador, em computador e celular. Testes novos cobrem a observação editorial, a largura das telas da administração e o menu em uma linha.

Não verificado: leitor de tela com uma pessoa usando, aparelhos reais, Safari e Firefox.

### 21/12/2026, fase 9, primeira parte

Feito: verificação pelo OWASP ASVS 5.0, nível 2, item por item ([ASVS.md](ASVS.md)); ensaio de mudança do computador para o servidor, de desastre e restauração, e de carga (`tools/ensaio`); passo a passo do que depende do dono ([LANCAMENTO.md](LANCAMENTO.md)).

Corrigido:

- O banco de desenvolvimento levado para o servidor traria as contas de teste, com senha pública. Agora elas são bloqueadas antes de a porta abrir, e dá para levar o conteúdo com segurança.
- Conta bloqueada antes de confirmar o e-mail ainda entrava pelo link.
- Só 25 senhas comuns eram recusadas; agora são 9.126, tiradas de vazamentos, mais palavras óbvias em português.
- Teto de pedidos por conta e por endereço; acesso negado e excesso ficam no log.
- Cookies de CSRF e do login Google com prefixo de segurança; entrar de novo encerra a sessão anterior daquele navegador; sair limpa os dados da memória da página.
- Em produção, vídeo acima de 1 MB era recusado pelo Caddy, e o espaço temporário não comportava um envio de 100 MB.
- O log do Docker crescia sem limite, até encher o disco. Agora são 100 MB por serviço.
- O manual de backup não falava dos PDFs e vídeos, que ficam fora do banco. Restaurar só o banco deixaria tudo sem arquivo.
- Os testes de navegador escreviam no banco do perfil `dev`. Agora têm banco, arquivos e portas próprios.

Verificado: 111 testes do backend, 27 do frontend e 82 de navegador, em computador e celular. O CI passa a testar, com Docker e pelo Caddy, o tamanho dos envios, o endereço falsificado e a restauração pelos passos do manual. Ensaio local: banco levado para produção com troca de chave, conta de teste barrada, banco e arquivos destruídos e restaurados em 12 segundos, PDF aberto igual ao original; 200 alunos simulados ao mesmo tempo, com 95% das respostas em até 0,1 s e nenhum erro.

Não se confirmou: a suspeita de que o cabeçalho `Forwarded` do visitante furasse o limite por endereço.

Não verificado: servidor de verdade (não há), e-mail e Google reais, carga pelo Caddy com TLS, teste de intrusão por outra pessoa, leitor de tela com uma pessoa usando.

Falta: segundo fator na administração (decisão do dono, a maior lacuna do nível 2), envio dos logs para fora do servidor, revisão jurídica do aviso, servidor, domínio e e-mail.

### 21/12/2026, fase 8

Feito: casos clínicos e protocolos de exercícios (ADR-0012), em Administração → Casos e Administração → Protocolos e, para quem tem conta, em Acervo e na página inicial. O caso tem etapas (apresentação, anamnese, exame, hipótese, objetivos, conduta, reavaliação), cada uma com informações e, se você quiser, uma decisão. A próxima etapa só chega depois da resposta, e só então aparece o comentário de cada opção (adequada, parcialmente adequada ou inadequada), com a fonte e a página. No fim, a pessoa revê o próprio caminho, sem nota. O protocolo tem fases, exercícios com os parâmetros que a fonte traz, critério para avançar, contraindicações, precauções, sinais para interromper e a força da evidência, e diz o que falta: dose incompleta, fase sem critério, fonte sem contraindicação. Quem estuda marca as fases estudadas.

Revisão registrada: com o rascunho completo, cada página citada aparece com tudo que ela sustenta, e você marca uma a uma. Fica guardado quem conferiu, quando e com quais páginas. Mudar o rascunho apaga a revisão, e sem ela o próprio banco recusa a publicação. O aviso educacional vem do servidor em todo caso, percurso e protocolo, e não tem botão para fechar.

Reaproveitado: etapa e exercício abrem a estrutura no laboratório 3D, com a ficha; exercício aponta para vídeo; caso e protocolo apontam para questões (que abrem uma prática só com elas), mapas e um para o outro.

Corrigido: o teste de navegador dos vídeos quebrava com a fonte "Origem e evolução da Fisioterapia" no acervo, porque procurava o campo "Origem" pelo rótulo solto. Botão principal desativado agora parece desativado.

Verificado: 101 testes de backend (mais 1 que só roda com os PDFs reais), 27 de unidade e 82 de navegador. Entre eles, os de backend (sem revisão não publica, nem pela API nem por comando direto no banco; revisão com página faltando é recusada; mudar o rascunho derruba a revisão e salvar igual não derruba; gabarito, comentário e fechamento não saem do servidor antes da decisão; decisão confirmada não muda; versão nova não altera percurso começado; ninguém lê percurso alheio; exportação da LGPD) e os de navegador no computador e no celular, com axe e sem estouro de largura: você escreve, confere, publica, e o aluno faz o caso, sai, volta e termina.

Não verificado: uso com conteúdo real, porque nenhum caso ou protocolo real foi escrito; protocolo grande, com dezenas de páginas citadas, na tela de revisão; leitor de tela com uma pessoa usando.

Falta: o conteúdo. As diretrizes de tornozelo, manguito, lombalgia e LCA estão no acervo como referência, sem PDF, e os casos dependem de relatos publicados ou de você escrever casos fictícios com fonte. Imagem de exercício e coleções pessoais de protocolos (plano, 10.2) ficaram de fora.

### 15/12/2026, fase 7

Feito: mapas mentais e linhas do tempo (ADR-0011), em Administração → Mapas e, para quem estuda, em Acervo → Mapas e linhas do tempo (aberto sem login, como a ficha). O mapa tem desenho (nó central à esquerda, ramos à direita, relações cruzadas tracejadas, zoom, cores com legenda escrita) e lista com o mesmo conteúdo: cada filho aparece com a ligação escrita antes ("inerva → Músculo"), ramos abrem e fecham pelo teclado, a busca marca o conceito e abre o caminho até ele. A linha do tempo é uma lista ordenada por ano, com marcos, filtro por assunto e período e a fonte de cada evento. "Gerar mapas de inervação" cria, em rascunho, um mapa por região com os nervos das fichas publicadas e os músculos que cada um inerva, cada ligação com a página da ficha.

Verificado: 87 testes de backend (mais 1 que só roda com os PDFs reais), 22 de unidade e 76 de navegador. Entre eles, os de backend (ligação sem significado e relação sem fonte impedem publicar; versão publicada não muda; versão nova não tira a anterior do ar; linha do tempo em ordem e com fonte em cada evento; mapa gerado agrupa o mesmo nervo e cita a página da ficha); testes de unidade da árvore, do desenho e da busca; testes de navegador no computador e no celular, com axe e sem estouro de largura.

Não verificado: mapa grande no celular (o desenho rola dentro da área; a lista é a leitura recomendada); mapa gerado com as fichas reais, que dependem de você publicar.

Falta: linha do tempo com conteúdo real (nenhuma fonte do acervo traz datas); anotação privada do aluno no mapa, opcional no plano.

### 15/12/2026, fase 6

Feito: leitura de PDF no app (ADR-0010). Cada fonte fica fechada até você liberar a leitura em Administração → Fontes, dizendo por que pode (licença ou autorização). Liberada, quem estuda abre o PDF no acervo: página, zoom, índice do arquivo, busca sem acento que diz quais páginas são só imagem, destaques em quatro cores com nota, marcadores de página e a lista de todas as marcações com busca e filtro por cor. O arquivo sai decifrado só pela API, com sessão e sem cache. Vídeos: você cria em Administração → Vídeos, envia o arquivo (MP4 ou WebM), a legenda em WebVTT, a origem e a licença, marca capítulos e publica. Quem estuda assiste com legenda, velocidade, "sem som, com legenda", capítulos, transcrição pesquisável que leva ao momento da fala, retoma de onde parou, marca favoritos e anota em cada momento.

Corrigido: a página de edição (ficha, questão, vídeo) usava a largura da janela para decidir as duas colunas, mas a área era estreita; a coluna da fonte cobria o formulário em tela grande. Agora decide pela largura da própria área.

Verificado: 84 testes de backend (mais 1 que só roda com os PDFs reais), 18 de unidade e 70 de navegador. Entre eles, os de backend com PDF e vídeo gerados no teste (fonte fechada não abre por link, nem com sessão de aluno; pedaços com `Range` iguais ao original; busca sem acento e páginas sem texto; marcação de uma pessoa não é lida, mudada nem apagada por outra; vídeo sem legenda ou com arquivo falso não vai ao ar; progresso, favorito e notas; exportação da LGPD); testes de unidade da âncora do destaque e da legenda; testes de navegador no computador e no celular: destaque feito com seleção de texto volta sobre a mesma palavra depois de recarregar e com a tela estreitada; página sem texto avisa; vídeo gravado no próprio navegador publicado com legenda e capítulo, com transcrição, nota e favorito.

Não verificado: PDF grande no celular (vem inteiro); leitor de tela usando o leitor de PDF (a camada de texto é a do pdf.js); vídeo longo.

Falta: nenhuma fonte do acervo pode ser liberada hoje sem autorização; resumos do dono vinculados a páginas (plano, 9.4) ficam para quando houver fonte liberada.

### 15/12/2026, fase 5

Feito: banco de questões com seis tipos (escolha única, múltipla seleção, verdadeiro ou falso, ordenação, associação, resposta curta), versão por questão e fonte com página obrigatória para publicar (ADR-0009). Você escreve a questão em Administração → Questões ou gera rascunhos das fichas publicadas: a certa é o campo da estrutura, as erradas são o mesmo campo de outras estruturas, cada uma com a ficha de onde veio. Simulados em Administração → Simulados, com tempo opcional. Quem estuda faz prática rápida com filtros (região, assunto, tipo, dificuldade), em modo estudo (correção na hora) ou prova (correção no fim), com tempo opcional; faz os simulados; refaz as que errou; vê o desempenho por região, por tipo e ao longo das tentativas. A correção mostra o gabarito, a explicação de quem escreveu, a fonte com a página e o atalho para o laboratório 3D.

Verificado: 79 testes de backend (mais 1 que só roda com os PDFs reais), 13 de unidade no frontend e 64 de navegador (computador e celular, axe sem violação). Entre eles: troca do gabarito depois de a prova começar não muda a correção dela; quatro pedidos de finalizar ao mesmo tempo dão uma nota só, e finalizar de novo devolve a mesma; prova interrompida volta com as respostas, e tempo vencido fecha a prova na hora do prazo; no modo estudo a resposta não troca depois de conferida; ninguém lê nem responde tentativa alheia; o gabarito não aparece antes da hora; questão gerada não usa como errada um texto parecido com o certo, e a ficha corrigida prepara versão nova da questão; a exportação da LGPD traz as tentativas.

Não verificado: questões geradas a partir das fichas reais das aulas (dependem de você publicar as fichas; o gerador foi testado com texto de teste); uso por uma turma; leitor de tela com uma pessoa usando.

Falta: identificação em imagem (precisa de imagem autorizada) e questões sobre escalas de avaliação (precisam de fonte com página).

### 15/12/2026, fase 4

Feito: cartões que nascem das fichas publicadas, um por campo (origem, inserção, ação, inervação), em rascunho até você conferir e publicar na tela Cartões. O cartão não guarda texto: a resposta é o campo da ficha publicada, com a fonte e a página dela, e corrigir a ficha corrige o cartão. Sessão de estudo no computador e no celular: tenta lembrar, mostra a resposta com a fonte, abre o laboratório 3D na estrutura do cartão, e você responde Errei, Difícil, Bom ou Fácil (teclas 1 a 4, espaço mostra a resposta). Cada botão diz quando o cartão volta. Filtros por região, assunto e tipo de cartão. Limites diários de novos e de revisões. Página de progresso: respostas por dia, lembrança por região, estruturas mais difíceis, sessões. Ao publicar versão nova de ficha, você escolhe se a edição muda o que se estuda (o cartão volta a ser novo para todos) ou se é só correção (cada um mantém o progresso).

O agendador é o FSRS-6, portado da implementação de referência (ADR-0005). A biblioteca Java oficial foi descartada: diverge da referência em parâmetros, espalhamento e reaprendizado.

Corrigido da fase 3: o envio do PDF de uma aula era recusado como "arquivo já cadastrado", porque a carga inicial registra o hash dos PDFs do acervo. Agora o envio completa esse registro. Sem isso, a extração das aulas nunca rodaria.

Verificado: 67 testes de backend (mais 1 que só roda com os PDFs reais), 10 de unidade no frontend e 58 de navegador (computador e celular, axe sem violação). Entre eles: 5.085 revisões iguais às da referência em Python; a mesma resposta enviada duas vezes conta uma; seis envios simultâneos gravam um; o estado guardado é igual ao recalculado do histórico; edição de ficha mantém o progresso e mudança de conteúdo recomeça o cartão sem apagar o histórico; o dia vira às 4h no fuso da conta, inclusive com horário de verão; aluno só vê o próprio estudo, e a exportação da LGPD traz as respostas.

Verificado com os PDFs reais, num banco temporário de teste (`RealSourcesCheck`, roda só com `-Dfontes=../Fontes`): as aulas 5 a 7 geram 70 rascunhos de ficha; 51 têm pelo menos um campo lido, e 19 ficam vazios ou incompletos para preencher à mão (as 10 da aula 5, de músculos da face, todas pedem ajuste). Publicadas as 51, viram 189 cartões em rascunho, todos com fonte e página. O roadmap previa cerca de 64 músculos; chegam lá quando você completar os rascunhos vazios. A aula 4 não tem músculo com nome citado.

Não verificado: uso por uma turma real; desempenho com milhares de cartões (a fila monta a lista inteira a cada pedido, o que vai bem com algumas centenas); leitor de tela com uma pessoa usando.

Falta: cartões da Escala de Rangos (goniometria) e da escala de Daniels. Nenhuma fonte do acervo trata delas: "amplitude de movimento" aparece de passagem no e-book (p. 84) e no guia (p. 78), e goniometria e Daniels não aparecem. Precisa de uma fonte com a escala, e de um tipo de cartão de pergunta livre, que entra junto.

### 15/12/2026, fase 3 e mudança de produto

Decisão sua: não há professor nem área docente. Quem estuda é aluno; você é o dono e o único que cuida das fontes e do conteúdo (ADR-0008). Os papéis Professor e Revisor foram apagados, e quem os tinha virou aluno.

Feito: cadastro e edição de fontes pela administração; envio de PDF, conferido por assinatura e lido pelo PDFBox, guardado cifrado em disco (AES-256-GCM em blocos, Tink); texto de cada página no banco para conferência; extração de rascunhos de ficha (origem, inserção, ação, inervação) das aulas, com a página citada em cada campo; edição com a página da fonte ao lado; publicar exige fonte e página em todo campo preenchido; versão nova não tira a anterior do ar até ser publicada; ficha publicada aparece no laboratório 3D.

Verificado: 51 testes de backend e 52 de navegador. Entre eles: PDF falso recusado, arquivo cifrado no disco e lido de volta igual, extração de um PDF de demonstração e a varredura de todos os endpoints.

Não verificado: extração rodando sobre os PDFs reais das aulas. O formato foi testado com o texto de uma página real, mas os arquivos de `Fontes/` não entram nos testes, porque não podem ir para o repositório. Envie as aulas 5 a 7 pela tela de Fontes e use "Extrair rascunhos de ficha".

### 14/12/2026, fase 2

Feito: cadastro com confirmação por e-mail (a confirmação pede a senha), login com senha e com Google, refresh rotativo com detecção de cópia, aparelhos conectados, troca de senha e de e-mail, papéis e permissões no banco, bloqueio, auditoria imutável, aviso de privacidade versionado, exportação e exclusão, troca da chave do banco.

Verificado: 43 testes de backend (entre eles a varredura de todos os endpoints, sem login e como aluno) e 46 de navegador, com cadastro de ponta a ponta lendo o e-mail gerado.

Não verificado: login Google contra o Google de verdade (o fluxo foi testado até o serviço que decide o que fazer com a identidade; falta credencial), envio por SMTP real, login Apple (não implementado).

Mudança de rumo: o JWT não usa segredo configurado. A chave nasce na memória a cada início (ADR-0003).

### 14/12/2026, fases 0 e 1

Verificado nesta data, em Windows:

- 22 testes de backend sobre SQLite real e cifrado: cifra, WAL, 16 threads concorrentes, backup e restauração, limites entre módulos, API, contrato.
- 7 testes de unidade e 30 de navegador no frontend (computador e celular emulados, temas claro e escuro, axe WCAG 2.2 AA).
- Jar de produção rodando: recusa subir sem chave ou com a chave de desenvolvimento, faz backup agendado, mantém só os últimos, não escreve a chave no log.

Não verificado:

- Imagens Docker, Compose e Caddy. Não há Docker nesta máquina. O job `docker` do CI sobe a pilha inteira e testa HTTPS; só vale depois do primeiro push.
- Desempenho do 3D em celular de verdade.
- Leitor de tela com uma pessoa usando.
- Provas técnicas de OAuth (depende de credencial) e de PDF (começo da fase 6).
