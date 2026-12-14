# PLANO-MESTRE — Plataforma de Estudos em Fisioterapia

> **Documento de produto, arquitetura e execução para o Claude Code**  
> **Idioma do produto:** português brasileiro (pt-BR)  
> **Data:** 14/12/2026  
> **Status:** especificação inicial — decisões de implementação devem ser justificadas e registradas pelo agente.

---

# 0. INSTRUÇÃO PRINCIPAL AO CLAUDE CODE

Você será responsável por analisar, planejar, projetar, implementar, testar, documentar e preparar para execução uma plataforma de estudos de Fisioterapia completa, moderna, segura, acessível e visualmente excelente.

Não trate este documento como uma ordem para implementar tudo de maneira apressada ou como uma lista de telas desconectadas. Trate-o como a visão e os requisitos do produto. Você tem liberdade para escolher as melhores bibliotecas, ferramentas, padrões, componentes, estrutura de frontend, bibliotecas de visualização 3D, renderização de PDFs, estratégia de armazenamento de mídia e detalhes internos de arquitetura, desde que respeite as tecnologias obrigatórias e justifique as decisões importantes.

## 0.1 Tecnologias e requisitos obrigatórios

- **Linguagem/backend:** Kotlin.
- **Framework backend:** Spring Boot.
- **Banco de dados principal:** SQLite.
- **Autenticação:** JWT e OAuth2, com login Google e Apple.
- **Senhas locais:** Argon2id como preferência; bcrypt somente se houver justificativa técnica documentada.
- **Segurança:** criptografia em trânsito e em repouso, TLS 1.3, controle de acesso RBAC e trilha de auditoria.
- **Privacidade:** conformidade com a LGPD brasileira, incluindo transparência, base legal, gestão de consentimentos quando aplicável e direitos do titular.
- **Infraestrutura:** Docker e Docker Compose.
- **CI/CD:** GitHub Actions.
- **Funcionalidades de estudo:** flashcards com repetição espaçada, questionários, vídeos com legendas, anatomia 3D, linha do tempo/mapas mentais, casos clínicos interativos, PDFs com marcações e protocolos de exercícios.

## 0.2 Liberdade técnica

Não presuma que este documento define o frontend ou todas as dependências. Antes de escolher, analise:

1. Se já existe um repositório, código, arquitetura, identidade visual ou convenções que precisam ser preservados.
2. Se o produto deve nascer como aplicação web responsiva, PWA, aplicativo Android/iOS ou uma combinação. Não presuma uma plataforma sem avaliar o impacto.
3. Quais tecnologias oferecem a melhor experiência para os recursos interativos, especialmente anatomia 3D, PDFs e uso em dispositivos móveis.
4. Quais bibliotecas possuem manutenção ativa, documentação confiável, licenças compatíveis e boa integração com Kotlin/Spring Boot.
5. Se SQLite atende ao cenário projetado e quais limites operacionais precisam ser documentados.

Se não houver nenhuma decisão ou infraestrutura preexistente, use uma aplicação responsiva com experiência mobile-first como hipótese inicial, mas confirme essa escolha por meio de uma decisão arquitetural documentada. O frontend deve permanecer desacoplado do backend por contratos de API.

**Não escolha tecnologias pela popularidade ou conveniência isolada.** Compare alternativas relevantes, valide compatibilidade, manutenção, acessibilidade, desempenho, segurança e custo de operação. Registre decisões importantes em ADRs (Architecture Decision Records).

## 0.3 Regra absoluta sobre conteúdo acadêmico e clínico

O responsável pelo projeto fornecerá as fontes de estudo, livros, apostilas, PDFs, artigos, imagens, vídeos, modelos anatômicos e materiais de referência.

- Não invente conteúdo anatômico, fisiológico, biomecânico, semiológico, terapêutico ou clínico para preencher a plataforma.
- Não trate respostas geradas por IA como fonte científica.
- Não publique conteúdo de estudo sem referência rastreável e revisão editorial definida.
- Quando faltar uma informação, sinalize a lacuna e deixe o conteúdo como rascunho ou pendente de fonte.
- Não atribua a uma obra uma informação que não esteja nela.
- Preserve autor, título, edição, ano, DOI/ISBN/URL, capítulo, seção e página sempre que esses dados estiverem disponíveis.
- Não copie ou distribua materiais protegidos por direitos autorais sem autorização. Armazene referências e metadados quando não houver permissão para reproduzir o conteúdo.
- Conteúdo demonstrativo deve ser explicitamente identificado como **DEMO — NÃO É CONTEÚDO ACADÊMICO VALIDADO** e nunca deve ser confundido com conteúdo real.

A plataforma é um ambiente educacional. Casos clínicos e protocolos de exercícios devem apoiar o aprendizado e o raciocínio acadêmico, não substituir avaliação individual, supervisão profissional ou julgamento clínico. Não transformar a aplicação em ferramenta de diagnóstico ou prescrição automática para pacientes reais.

---

# 1. VISÃO DO PRODUTO

Construir um ambiente integrado de aprendizagem para estudantes de Fisioterapia, reunindo anatomia, biomecânica, cinesiologia, avaliação, raciocínio clínico, recursos multimídia e revisão ativa em uma única plataforma.

A experiência deve combinar a organização de um bom sistema de estudos, a clareza de uma plataforma acadêmica, a interação de um laboratório virtual e a rastreabilidade de uma biblioteca científica.

## 1.1 Objetivos principais

1. Ajudar o estudante a memorizar estruturas, termos, músculos, movimentos, biomecânica e escalas.
2. Preparar o estudante para avaliações por meio de questionários configuráveis e histórico de desempenho.
3. Demonstrar técnicas e manobras por vídeos curtos, legendas e transcrições.
4. Tornar a anatomia espacial mais compreensível por meio de modelos 3D interativos.
5. Organizar informações complexas em linhas do tempo e mapas mentais.
6. Desenvolver raciocínio clínico por casos progressivos e interativos.
7. Permitir aprofundamento em documentos, PDFs, resumos e anotações pessoais.
8. Organizar protocolos de exercícios em formato didático, estruturado e rastreável.
9. Mostrar ao estudante o que já domina, o que precisa revisar e qual deve ser o próximo passo.
10. Oferecer aos professores e administradores ferramentas para organizar, revisar e publicar materiais.

## 1.2 Princípios do produto

- **Precisão acima de volume:** poucos materiais bem referenciados são melhores que grandes quantidades de conteúdo duvidoso.
- **Aprendizado ativo:** priorizar recuperação da memória, prática deliberada, feedback e revisão espaçada.
- **Anatomia visual:** permitir alternar entre texto, imagens, vídeos e modelos 3D.
- **Rastreabilidade:** cada item acadêmico deve poder levar à sua fonte.
- **Progressão:** organizar o aprendizado do básico ao avançado, sem impedir navegação livre.
- **Acessibilidade:** o conhecimento não pode depender exclusivamente de cor, áudio, movimento ou visualização 3D.
- **Mobile-first:** estudar em telas pequenas precisa ser confortável e completo, não uma adaptação quebrada do desktop.
- **Privacidade por padrão:** coletar o mínimo de dados pessoais necessário.
- **Interface consistente:** uma linguagem visual única em todos os módulos.
- **Conteúdo separado da aplicação:** atualizar materiais acadêmicos não deve exigir alterações no código.

## 1.3 Público e papéis

- **Aluno:** estuda, revisa, responde questionários, consulta materiais, faz anotações e acompanha o próprio desempenho.
- **Professor:** cria, revisa e organiza conteúdo, questionários, vídeos, casos e protocolos, dentro das permissões concedidas.
- **Administrador:** gerencia usuários, papéis, permissões, configurações globais, auditoria e publicação.

O desenho deve permitir futuramente adicionar outros papéis, como revisor científico, editor de conteúdo ou monitor, sem reescrever toda a autorização.

---

# 2. EXPERIÊNCIA E ESTRUTURA DO APLICATIVO

## 2.1 Arquitetura de navegação sugerida

Avalie a melhor navegação e adapte-a ao frontend escolhido. Como referência inicial:

- **Início:** resumo do estudo, revisões pendentes, metas e recomendações de continuidade.
- **Anatomia e flashcards:** acesso à organização anatômica e aos decks de revisão.
- **Questionários:** banco de questões, simulados e histórico.
- **Vídeos:** demonstrações, técnicas, manobras e legendas.
- **Laboratório 3D:** modelos anatômicos interativos.
- **Mapas e linhas do tempo:** conteúdos visuais e relações entre conceitos.
- **Casos clínicos:** trilhas de raciocínio clínico educacional.
- **Biblioteca:** PDFs, resumos, destaques e anotações.
- **Protocolos de exercícios:** consulta e estudo de protocolos didáticos.
- **Meu progresso:** estatísticas, domínio por tema, metas e histórico.
- **Área docente/administração:** gerenciamento de usuários e conteúdos, conforme RBAC.

Não coloque todas as funcionalidades em uma tela única. Cada módulo deve ter uma finalidade clara e uma navegação coerente.

## 2.2 Tela inicial do aluno

A tela inicial deve responder rapidamente a estas perguntas:

- O que preciso estudar hoje?
- Quantos flashcards estão pendentes?
- Quais temas estão com maior dificuldade?
- Qual foi minha evolução recente?
- Onde parei na última sessão?
- Que atividade curta posso começar agora?

Elementos possíveis:

- Saudação discreta e seletor de período/objetivo, se fizer sentido.
- Revisões vencidas e revisões previstas para o dia.
- Botão de ação principal para continuar estudando.
- Progresso por região anatômica.
- Desempenho em questionários.
- Últimos materiais acessados.
- Metas e sequência de estudo, sem gamificação excessiva.
- Avisos de conteúdo atualizado ou materiais pendentes de revisão.

Os indicadores precisam refletir dados reais. Não exibir percentuais fictícios nem criar estatísticas a partir de eventos incompletos.

## 2.3 Direção de UX/UI

A interface deve parecer um produto educacional de saúde bem produzido, não um template genérico de dashboard.

- Criar uma identidade visual consistente, sóbria, contemporânea e acolhedora.
- Usar hierarquia tipográfica clara, espaçamento coerente e contraste adequado.
- Tratar anatomia e visualização científica como parte da experiência, não como decoração.
- Evitar excesso de gradientes, sombras, cards aninhados, ícones sem função e animações gratuitas.
- Priorizar legibilidade de textos longos, tabelas, referências e informações anatômicas.
- Ter estados vazios úteis, carregamento, erro, sucesso, ausência de conexão, conteúdo indisponível e falha de mídia.
- Dar feedback claro em ações como responder, salvar anotação, concluir revisão e publicar conteúdo.
- Suportar tema claro/escuro caso isso melhore a experiência, sem comprometer gráficos, imagens ou anatomia.
- Respeitar acessibilidade e navegação por teclado; não depender apenas de gestos.
- Buscar como meta WCAG 2.2 nível AA, validando a aplicabilidade e os critérios relevantes.

O design deve ser autoral e deliberado. Antes de codificar as telas, defina tokens de design, tipografia, cores semânticas, escalas de espaçamento, raios, elevação, estados de foco e componentes-base. Documente as decisões em um arquivo de design do projeto.

---

# 3. MÓDULO DE FLASHCARDS COM REPETIÇÃO ESPAÇADA (SRS)

Este módulo é uma das partes centrais do produto. Projete-o com cuidado: o objetivo não é simplesmente mostrar perguntas e respostas, mas ajudar o estudante a reter conhecimento a longo prazo.

## 3.1 Organização anatômica obrigatória

A primeira camada de organização dos flashcards deve conter exatamente estas quatro regiões principais, com possibilidade de expansão interna:

1. **Cabeça e pescoço**
2. **Tronco**
3. **Membros superiores**
4. **Membros inferiores**

Essas quatro categorias precisam ser fáceis de identificar na interface e funcionar como filtros, agrupamentos de decks, relatórios de progresso e pontos de entrada para o estudo.

A hierarquia interna deve ser configurável pelo professor/admin, sem exigir alteração do código. Não codifique rigidamente todas as subdivisões anatômicas em enums ou condicionais espalhadas pelo sistema.

Sugestão de hierarquia inicial, apenas como referência para o modelo de dados:

### Cabeça e pescoço

- Ossos e acidentes ósseos.
- Articulações.
- Músculos da face e da mastigação.
- Músculos e estruturas cervicais.
- Nervos e plexos relacionados.
- Vasos e outras estruturas relevantes.
- Movimentos, planos e eixos.
- Biomecânica e funções.
- Avaliação, palpação, amplitude de movimento e escalas relacionadas, incluindo a **Escala de Rangos** conforme a nomenclatura e a fonte que forem fornecidas.

### Tronco

- Coluna vertebral e seus segmentos.
- Caixa torácica e estruturas do tórax.
- Abdome e parede abdominal.
- Pelve e estruturas associadas.
- Músculos do dorso, tórax, abdome e região pélvica.
- Articulações, ligamentos e estruturas de suporte.
- Respiração e mecânica ventilatória, quando houver fonte.
- Biomecânica, postura e movimentos.

### Membros superiores

- Cintura escapular.
- Ombro.
- Braço.
- Cotovelo.
- Antebraço.
- Punho e mão.
- Ossos, articulações, músculos, nervos e vasos.
- Movimentos, planos, eixos e biomecânica.
- Avaliação funcional, palpação, amplitude de movimento e escalas, incluindo a **Escala de Rangos** conforme a nomenclatura e a fonte que forem fornecidas.

### Membros inferiores

- Quadril.
- Coxa.
- Joelho.
- Perna.
- Tornozelo e pé.
- Ossos, articulações, músculos, nervos e vasos.
- Marcha, equilíbrio e biomecânica.
- Movimentos, planos, eixos e avaliação funcional.

**Importante:** a hierarquia acima é uma proposta organizacional, não uma afirmação de que todo conteúdo deve pertencer exclusivamente a apenas uma região. O modelo deve permitir tags e relações cruzadas. Um músculo, nervo ou conceito pode aparecer em mais de um contexto quando a fonte e a didática justificarem.

## 3.2 Tipos de flashcard

Projete um sistema que permita diferentes formatos, escolhidos conforme o tipo de conhecimento:

- Pergunta e resposta direta.
- Termo → definição.
- Estrutura anatômica → identificação.
- Identificação de imagem.
- Oclusão de imagem (image occlusion), quando tecnicamente viável.
- Completar lacuna (cloze deletion).
- Origem, inserção, inervação e ação muscular.
- Músculo → movimento produzido.
- Movimento → músculos principais envolvidos.
- Estrutura → função ou relação anatômica.
- Comparação entre estruturas/conceitos.
- Conceito biomecânico → aplicação.
- Escalas e parâmetros de avaliação, incluindo cartões específicos da **Escala de Rangos** (com seus critérios, interpretação e referências exatamente conforme o material fornecido).
- Perguntas de aplicação em contexto funcional, sempre fundamentadas em fonte.

Não force todos os formatos em todos os tipos de conteúdo. O professor deve escolher o formato adequado.

## 3.3 Dados do flashcard

Cada flashcard deve poder conter, quando aplicável:

- Identificador estável.
- Região anatômica principal.
- Categoria/subcategoria.
- Tema e tags.
- Tipo de cartão.
- Frente/pergunta.
- Verso/resposta.
- Imagem, figura ou referência a modelo 3D.
- Texto alternativo da imagem.
- Explicação complementar.
- Fonte bibliográfica.
- Edição, capítulo, seção e página.
- Autor/revisor do conteúdo.
- Estado editorial: rascunho, em revisão, aprovado, publicado, arquivado.
- Data de criação e atualização.
- Versão do conteúdo.
- Nível de dificuldade editorial, se fizer sentido.

Permita mais de uma referência por cartão. Mantenha a explicação e a referência visíveis após a resposta, sem poluir a frente do cartão.

## 3.4 Fluxo de revisão

A sessão deve ser simples, rápida e sem distrações:

1. O estudante escolhe uma região, tema ou opção de revisão diária.
2. O sistema apresenta os cartões devidos segundo o algoritmo SRS.
3. O estudante tenta recordar a resposta antes de revelar o verso.
4. O sistema apresenta resposta, explicação e fonte.
5. O estudante avalia a própria lembrança.
6. O sistema registra a avaliação e calcula a próxima revisão.
7. Ao final, exibe um resumo útil da sessão.

Avaliações de resposta podem usar quatro níveis equivalentes a **Errei / Difícil / Bom / Fácil**, com rótulos claros em pt-BR. Inclua atalhos de teclado quando aplicável, sem tornar a operação inacessível em dispositivos móveis.

## 3.5 Algoritmo SRS

Avalie algoritmos atuais de repetição espaçada. Dê preferência a um algoritmo moderno como FSRS se houver biblioteca madura, compatibilidade adequada, licença aceitável e possibilidade de testar sua implementação. Compare com SM-2 ou alternativas antes de decidir.

Requisitos:

- O algoritmo deve ter implementação isolada do restante do domínio.
- Registrar o histórico de avaliações, não apenas a próxima data.
- Manter estabilidade/dificuldade ou os parâmetros equivalentes exigidos pelo algoritmo escolhido.
- Considerar data/hora, fuso horário e virada do dia corretamente.
- Permitir configuração de limite diário, novos cartões e revisões.
- Evitar que editar um cartão reinicie automaticamente o progresso de todos os alunos.
- Versionar mudanças relevantes no conteúdo e no algoritmo.
- Permitir reprocessamento/migração de agendamentos de maneira controlada.
- Não marcar um cartão como dominado apenas porque foi visualizado.
- Exibir ao aluno a razão de uma revisão estar pendente, quando isso for útil.

Cada usuário precisa ter seu próprio estado de revisão. O mesmo cartão pode estar em estágios diferentes para alunos diferentes.

## 3.6 Estatísticas de flashcards

- Cartões estudados por dia/semana/mês.
- Revisões pendentes e vencidas.
- Taxa de acerto/lembrança por região anatômica.
- Temas com maior dificuldade.
- Evolução do intervalo médio de revisão, se o algoritmo permitir interpretação confiável.
- Tempo de sessão, sem transformar velocidade em indicador de domínio.
- Histórico de sessões.

Evite métricas que induzam o estudante a responder rápido ou a decorar sem compreender.

## 3.7 Critérios de aceite dos flashcards

- As quatro regiões obrigatórias aparecem na navegação.
- Subcategorias podem ser administradas sem alteração no código.
- O aluno pode filtrar por região, assunto e tipo de cartão.
- O fluxo de revelar e avaliar resposta funciona em desktop e celular.
- O agendamento é persistido por usuário.
- A mesma revisão não é contada duas vezes por duplicidade de requisição.
- O histórico continua íntegro após reiniciar a aplicação.
- Alterações editoriais não destroem o histórico de estudo.
- A fonte acompanha o cartão e é consultável.

---

# 4. QUESTIONÁRIOS, PROVAS E SIMULADOS

Criar um banco de questões com filtros e modos de prática.

## 4.1 Tipos de questão

- Múltipla escolha com uma resposta.
- Múltipla seleção, quando apropriado.
- Verdadeiro ou falso.
- Associação de colunas/pares.
- Ordenação de etapas.
- Resposta curta, se houver critério de correção objetivo.
- Identificação em imagem, quando houver material autorizado.
- Questões baseadas em casos ou situações funcionais.

Não implementar correção automática de respostas abertas usando IA como única autoridade. Quando não houver critério objetivo, permitir avaliação manual ou rubrica explícita.

## 4.2 Recursos

- Filtros por região anatômica, disciplina, assunto, dificuldade, fonte e professor.
- Questionários rápidos e simulados completos.
- Modo estudo com feedback imediato.
- Modo prova com feedback somente ao finalizar, se configurado.
- Temporizador opcional.
- Embaralhamento de questões e alternativas, preservando a resposta correta.
- Explicação de cada alternativa, quando fornecida pelo autor.
- Referência da resposta.
- Revisão de erros.
- Histórico de tentativas.
- Pontuação, aproveitamento por tema e evolução.
- Retomar tentativa interrompida quando permitido.
- Banco de questões privado, compartilhado por turma ou público conforme permissões.

## 4.3 Integridade e autoria

- Uma questão publicada deve ter autor/revisor e estado editorial.
- Alterações posteriores precisam ser versionadas.
- Uma tentativa iniciada deve preservar a versão das questões usada naquele momento.
- A correção deve utilizar a chave de resposta da versão aplicada, não uma versão alterada posteriormente.
- Prevenir envio duplicado de respostas e finalização repetida.

---

# 5. VÍDEOS CURTOS, LEGENDAS E TRANSCRIÇÕES

Módulo para demonstrações de técnicas, manobras, movimentos, avaliações e exercícios.

## 5.1 Recursos do player

- Player responsivo.
- Legendas sincronizadas.
- Transcrição pesquisável.
- Controle de velocidade.
- Retomar de onde parou.
- Marcadores e capítulos.
- Favoritos e listas de estudo.
- Anotações vinculadas a um momento do vídeo.
- Navegação por teclado e controles acessíveis.
- Opção de reprodução sem som com legenda legível.
- Estado de erro quando a mídia não estiver disponível.

## 5.2 Metadados

Cada vídeo pode conter:

- Título e descrição.
- Região anatômica e tags.
- Objetivo educacional.
- Duração.
- Autor e revisor.
- Fonte/origem e licença/autorização.
- Legenda/transcrição e idioma.
- Capítulos/marcadores.
- Materiais relacionados.
- Cuidados, contraindicações ou observações somente quando fornecidos e referenciados por fonte adequada.

## 5.3 Armazenamento e desempenho

Escolha a estratégia de armazenamento e entrega de mídia conforme o ambiente de implantação. Não armazene arquivos de vídeo pesados diretamente no banco SQLite. Use armazenamento de objetos ou solução apropriada, com metadados no banco e URLs controladas/assinadas quando necessário.

Avalie streaming adaptativo (por exemplo, HLS/DASH) se houver volume e compatibilidade que justifiquem. Não torne isso obrigatório antes de testar o cenário real.

---

# 6. ANATOMIA 3D E ANIMAÇÕES INTERATIVAS

Este módulo deve funcionar como um laboratório visual de anatomia.

## 6.1 Interações desejadas

- Rotacionar o modelo em 360 graus.
- Aproximar/afastar e reposicionar a câmera.
- Selecionar uma estrutura.
- Destacar uma estrutura e reduzir a opacidade das demais.
- Ocultar/exibir camadas.
- Isolar músculos, ossos, articulações, nervos ou outros grupos disponíveis.
- Mostrar nome anatômico e descrição vinculada à fonte.
- Mostrar origem, inserção, inervação e ação quando esses dados existirem na fonte.
- Explorar relações espaciais.
- Alternar vistas predefinidas.
- Consultar legenda, instruções e controles.
- Ter alternativa textual e imagem 2D para usuários sem suporte 3D.

## 6.2 Modelos e ativos

- Priorize modelos fornecidos pelo responsável pelo projeto ou adquiridos/licenciados adequadamente.
- Não extraia modelos de sites sem confirmar licença e permissões.
- Avalie formatos e ferramentas como glTF/GLB e bibliotecas 3D web ou nativas conforme o frontend selecionado.
- Mantenha um catálogo de modelos, estruturas e metadados separado do código.
- Associe as estruturas selecionáveis a IDs estáveis, não a nomes de objetos frágeis.
- Garanta que os metadados apontem para as fontes acadêmicas correspondentes.

## 6.3 Desempenho

- Carregamento progressivo e lazy loading.
- Modelos otimizados para dispositivos móveis.
- Redução de polígonos/texturas quando necessário, sem perder informação relevante.
- Fallback para imagem ou conteúdo textual se WebGL/WebGPU ou aceleração 3D não estiver disponível.
- Mensagens claras para falhas de carregamento.
- Não bloquear o restante do aplicativo se o módulo 3D falhar.

## 6.4 Prova de conceito obrigatória

Antes de desenvolver um laboratório 3D complexo, faça uma POC com um modelo autorizado para validar:

- Renderização em desktop e celular.
- Seleção de estruturas.
- Ocultação/isolation de camadas.
- Mapeamento entre estrutura 3D e metadados.
- Desempenho e memória.
- Acessibilidade e alternativa 2D/textual.

Registre o resultado e a biblioteca escolhida em ADR.

---

# 7. LINHA DO TEMPO E MAPAS MENTAIS

Permitir representar conteúdo que possui sequência histórica, dependências ou relações conceituais.

## 7.1 Linha do tempo

- Eventos com data/período, título, descrição e fonte.
- Ordenação cronológica.
- Filtros por assunto e período.
- Agrupamentos e marcos.
- Expansão de detalhes.
- Referências bibliográficas por evento.
- Layout responsivo e alternativa em lista.

Pode ser usada, por exemplo, para história da Fisioterapia, evolução de técnicas e desenvolvimento de conceitos, desde que os dados venham das fontes fornecidas.

## 7.2 Mapas mentais

- Nós e conexões.
- Hierarquia e relações cruzadas.
- Zoom e navegação.
- Recolher/expandir ramos.
- Busca por conceito.
- Referências ligadas a nós.
- Cores semânticas com legenda e alternativa textual.
- Exportação/impressão quando fizer sentido.
- Possibilidade de conteúdo criado por professor e, opcionalmente, anotações privadas do aluno.

Não confundir proximidade visual com causalidade científica. Relações entre conceitos devem ter significado documentado e, quando necessário, fonte.

---

# 8. CASOS CLÍNICOS INTERATIVOS E RACIOCÍNIO CLÍNICO

Criar uma experiência educacional progressiva para desenvolver raciocínio clínico e diagnóstico cinético-funcional.

## 8.1 Estrutura de um caso

Cada caso deve permitir etapas configuráveis, por exemplo:

1. Apresentação inicial do cenário.
2. Histórico e contexto educacional.
3. Queixa principal e informações relevantes.
4. Seleção de perguntas ou dados adicionais.
5. Identificação de sinais e informações relevantes.
6. Hipóteses cinético-funcionais.
7. Seleção de avaliações/testes, quando presentes na fonte.
8. Interpretação dos achados.
9. Formulação de objetivos educacionais/terapêuticos.
10. Discussão de possibilidades de intervenção.
11. Progressão, regressão e reavaliação simulada.
12. Feedback final com justificativa e referências.

O professor poderá adaptar a sequência. Nem todo caso precisa conter todas as etapas.

## 8.2 Interatividade e feedback

- Revelar informações em etapas, sem entregar todo o raciocínio de uma vez.
- Permitir escolhas e justificar por que uma opção é mais adequada no contexto didático.
- Mostrar consequências educacionais simuladas das decisões.
- Diferenciar resposta correta, parcialmente adequada e inadequada, com rubrica definida.
- Apresentar explicações e referências.
- Permitir revisão do próprio caminho de decisão.
- Registrar progresso e tentativas do aluno.

## 8.3 Segurança e privacidade

- Utilizar casos fictícios ou devidamente anonimizados e autorizados.
- Não inserir dados pessoais ou identificáveis de pacientes reais.
- Não permitir que o aluno interprete o resultado como diagnóstico de paciente real.
- Não apresentar recomendação terapêutica automática como prescrição.
- Incluir avisos contextuais de que se trata de simulação educacional.
- Exibir contraindicações, sinais de alerta e limitações somente com suporte documental confiável.

## 8.4 Critério editorial

Um caso clínico só pode ser publicado após revisão definida pelo responsável acadêmico. Registrar autoria, revisão, fontes, versão e data de publicação.

---

# 9. BIBLIOTECA DE PDFs, RESUMOS E HIGHLIGHTER

Criar uma biblioteca pessoal e acadêmica para consulta e estudo.

## 9.1 Visualizador

- Renderização de PDFs com paginação.
- Zoom, ajuste à largura e navegação por página.
- Busca textual quando o arquivo permitir.
- Índice/sumário, quando disponível.
- Seleção de texto.
- Modo leitura confortável.
- Links internos/externos tratados com segurança.
- Estado de arquivo indisponível ou sem camada textual.

## 9.2 Marcações e anotações

- Destaque em cores acessíveis.
- Sublinhado ou outros estilos se úteis.
- Comentários/anotações privadas.
- Marcadores de página.
- Notas vinculadas a trechos selecionados.
- Filtro por cor, documento ou tema.
- Busca nas anotações.
- Persistência após recarregar e em outros dispositivos do mesmo usuário.
- Edição e exclusão pelo proprietário.

As anotações devem usar identificadores e âncoras que resistam, na medida do possível, a diferenças de renderização. Considere página, posição normalizada, texto selecionado e hash/contexto do trecho. Documente limitações quando o PDF não contiver texto selecionável.

## 9.3 Privacidade

- Anotações pessoais não devem ser visíveis a professores ou outros alunos por padrão.
- Permitir compartilhamento somente por ação explícita e com indicação clara de público.
- Aplicar controle de acesso a arquivos e URLs.
- Não expor documentos privados em links públicos previsíveis.

## 9.4 Resumos

- Permitir resumos criados por professores/editores e materiais pessoais do aluno.
- Vincular cada resumo à fonte e às páginas correspondentes.
- Diferenciar resumo oficial, resumo do professor e anotação pessoal.
- Não gerar ou publicar resumo científico sem revisão e rastreabilidade.

---

# 10. POC — PROTOCOLOS DE EXERCÍCIOS

O módulo deve organizar protocolos de exercícios com foco educacional e permitir compreender estrutura, objetivo, dose, progressão e precauções.

## 10.1 Estrutura de um protocolo

Campos possíveis, conforme a fonte e o contexto:

- Nome e objetivo educacional.
- Região anatômica e função relacionada.
- Condição/contexto para o qual o protocolo foi descrito na fonte.
- Público/contexto de aplicação descrito pelo material.
- Critérios de inclusão e exclusão, se disponíveis.
- Precauções e contraindicações, se disponíveis.
- Exercícios e ordem.
- Posição inicial e execução.
- Séries, repetições, duração, frequência e descanso.
- Intensidade/carga e critério de progressão, se aplicáveis.
- Equipamentos.
- Músculos/estruturas envolvidos.
- Erros comuns e orientações técnicas, quando documentados.
- Variações e adaptações.
- Progressões e regressões.
- Critérios de interrupção e sinais de alerta, quando documentados.
- Fonte, versão e revisor.

Não tornar todos os campos obrigatórios. Protocolos diferentes exigem parâmetros distintos.

## 10.2 Interação

- Visualizar protocolo por etapas.
- Consultar vídeo ou imagem de cada exercício.
- Marcar etapas como estudadas.
- Comparar progressões/regressões.
- Consultar justificativa e referências.
- Criar coleções pessoais de estudo.
- Permitir que professores criem ou adaptem protocolos educacionais com controle de publicação.

## 10.3 Limites de uso

Este módulo é para estudo e simulação. Não deve gerar prescrição automática para pacientes reais, calcular conduta individual a partir de dados de saúde ou prometer eficácia clínica. A publicação de qualquer conteúdo relacionado a dose, contraindicação ou progressão exige referência e revisão acadêmica.

---

# 11. BIBLIOTECA DE CONTEÚDO E FONTES

Este é um componente transversal e crítico. O produto será tão confiável quanto a organização de suas fontes.

## 11.1 Cadastro de fontes

Armazenar, quando disponível:

- Tipo de fonte: livro, capítulo, artigo, apostila, documento institucional, vídeo, imagem, modelo 3D, site ou outro.
- Título.
- Autor(es)/organização.
- Edição/versão.
- Ano e data de publicação.
- Editora/periódico.
- ISBN, DOI ou identificador equivalente.
- URL original.
- Data de acesso, quando relevante.
- Licença/direito de uso e restrições.
- Arquivo associado, se autorizado.
- Páginas, capítulos ou timestamps usados.
- Observações editoriais.

## 11.2 Ligação entre conteúdo e fonte

Todo objeto acadêmico publicável deve aceitar uma ou mais referências:

- Flashcard.
- Questão e gabarito.
- Explicação de resposta.
- Vídeo e legenda.
- Estrutura anatômica 3D.
- Nó de mapa mental.
- Evento de linha do tempo.
- Etapa de caso clínico.
- Resumo.
- Exercício e protocolo.

A referência deve ser acessível a partir da interface sem exigir que o usuário procure manualmente a origem.

## 11.3 Importação e processamento

Planeje um fluxo para receber os materiais que serão fornecidos pelo responsável pelo projeto. Avalie importação de PDF, documentos, imagens, vídeos, legendas, planilhas e URLs.

- Preservar nome e origem do arquivo.
- Calcular hash para detectar duplicidade e alterações.
- Extrair metadados sem alterar o material original.
- Manter referência de página/trecho quando for possível.
- Sinalizar OCR ou extração incompleta em vez de fingir que o texto foi lido corretamente.
- Permitir revisão humana do conteúdo extraído.
- Não publicar automaticamente tudo que foi importado.
- Registrar versão do arquivo e data de processamento.

Use Firecrawl para páginas públicas e fontes online quando for apropriado, autorizado e tecnicamente viável. Para arquivos fornecidos diretamente pelo responsável, use ferramentas locais de leitura e extração, preservando a proveniência. Respeite paywalls, termos de uso, direitos autorais, robots e limites de acesso.

## 11.4 Fluxo editorial

Estados recomendados:

`RASCUNHO → EM REVISÃO → APROVADO → PUBLICADO → ARQUIVADO`

- Autores podem salvar rascunhos.
- Revisores podem aprovar ou solicitar correções conforme permissão.
- Publicação deve registrar versão, autor, revisor e data.
- Alterações em conteúdo publicado criam nova versão.
- O aluno deve conseguir distinguir conteúdo atualizado de conteúdo antigo/arquivado.
- Conteúdo sem fonte suficiente não pode ser publicado como validado.

---

# 12. CONTAS, AUTENTICAÇÃO E AUTORIZAÇÃO

## 12.1 Métodos de entrada

- Cadastro e login por e-mail/senha, se habilitado.
- Login Google via OAuth2/OpenID Connect.
- Login Apple via OAuth2/OpenID Connect, observando os requisitos específicos do provedor.
- Recuperação segura de conta.
- Verificação de e-mail quando aplicável.
- Vinculação/desvinculação de provedores com confirmação de identidade.
- Encerramento de sessões e revogação de tokens.

Não vincule contas automaticamente apenas porque dois provedores retornaram um e-mail semelhante. Defina fluxo seguro de vinculação e trate os casos em que o provedor não compartilha o e-mail real.

## 12.2 JWT e sessões

- Access token de curta duração.
- Refresh token com rotação, revogação e proteção contra reutilização.
- Armazenamento do token conforme o tipo de frontend e modelo de ameaça.
- Para aplicações web, avaliar cookies `HttpOnly`, `Secure` e `SameSite`, proteção CSRF e evitar armazenamento de tokens sensíveis em `localStorage`.
- Validar assinatura, emissor, audiência, expiração e escopos/autoridades.
- Não registrar tokens em logs.
- Segredos e chaves fora do repositório.
- Prever rotação de chaves e expiração de sessões.

## 12.3 Senhas

- Preferir Argon2id com parâmetros calibrados para o ambiente de produção.
- Usar salt único por senha e biblioteca confiável.
- Considerar bcrypt somente se houver limitação de compatibilidade documentada.
- Nunca armazenar senha em texto puro ou criptografia reversível.
- Implementar limitação de tentativas, proteção contra enumeração de contas e mensagens de erro seguras.
- Rehash de senha quando os parâmetros forem atualizados, após autenticação bem-sucedida.

## 12.4 RBAC

Criar autorização baseada em papéis e permissões, não apenas condicionais espalhadas pelas telas.

Papéis iniciais:

- `ALUNO`
- `PROFESSOR`
- `ADMIN`

Requisitos:

- Matriz explícita de permissões por recurso e ação.
- Verificação no backend em toda operação protegida.
- O frontend pode esconder ações não autorizadas, mas isso nunca substitui a verificação no servidor.
- Controle de acesso por propriedade e escopo: um aluno só acessa suas anotações, revisões e tentativas privadas.
- Professores só administram conteúdos e turmas dentro do escopo permitido.
- Administração de papéis restrita e auditada.
- Permitir novos papéis futuramente.
- Testar acesso permitido e negado para cada endpoint sensível.

## 12.5 Matriz inicial de permissões

Use como ponto de partida e refine durante a implementação:

| Recurso/ação | Aluno | Professor | Admin |
|---|---:|---:|---:|
| Consultar conteúdo publicado | Sim | Sim | Sim |
| Estudar/revisar flashcards | Sim | Sim, se desejado | Sim, se desejado |
| Criar conteúdo acadêmico | Não | Sim | Sim |
| Revisar/aprovar conteúdo | Não | Conforme permissão | Sim |
| Publicar conteúdo | Não | Conforme permissão | Sim |
| Criar questionário | Não | Sim | Sim |
| Consultar tentativas próprias | Sim | Sim | Sim |
| Consultar desempenho de alunos | Não | Apenas escopo autorizado | Conforme finalidade/permissão |
| Gerenciar usuários e papéis | Não | Não | Sim |
| Consultar auditoria administrativa | Não | Não | Sim, com controle reforçado |

---

# 13. SEGURANÇA, CRIPTOGRAFIA E AUDITORIA

Segurança deve existir desde a primeira entrega, não ser adicionada somente no final.

## 13.1 Criptografia em trânsito

- TLS 1.3 nos endpoints públicos, conforme suporte da infraestrutura.
- Certificados válidos e renovação automatizada.
- HSTS e cabeçalhos de segurança apropriados.
- Redirecionamento de HTTP para HTTPS em produção.
- CORS restrito às origens necessárias.
- Comunicação interna protegida quando atravessar redes não confiáveis.
- Cookies seguros e política de sessão apropriada.

## 13.2 Criptografia em repouso

SQLite não deve ser considerado criptografado apenas porque a aplicação usa HTTPS.

Faça uma decisão técnica explícita entre:

1. Criptografia do volume/disco onde o SQLite e os arquivos são armazenados; ou
2. Criptografia do próprio banco SQLite, por exemplo com SQLCipher, se a compatibilidade com driver JDBC, ORM, migrações, backups e ambiente de execução for validada.

A escolha precisa incluir uma POC e testes reais de leitura, escrita, migração, backup e restauração. Não declare criptografia de banco se apenas o tráfego estiver protegido.

- Criptografar backups e arquivos privados.
- Guardar chaves fora do banco e do repositório.
- Definir rotação e recuperação de chaves.
- Não manter segredos em imagens Docker.
- Documentar o que é criptografado e em qual camada.

## 13.3 Auditoria de eventos

Registrar, conforme necessidade e proporcionalidade:

- Login/logout e falhas relevantes.
- Mudanças de papel/permissão.
- Criação, edição, aprovação, publicação e arquivamento de conteúdo.
- Acesso administrativo a dados restritos.
- Exportação e exclusão de dados pessoais.
- Alterações de configurações sensíveis.
- Ações que alterem protocolos, questionários ou respostas oficiais.

Campos possíveis: ator, ação, recurso, identificador do recurso, data/hora UTC, resultado, origem técnica minimizada e contexto necessário.

Não registrar:

- Senhas.
- Tokens ou segredos.
- Dados pessoais desnecessários.
- Conteúdo integral de documentos privados sem necessidade.
- Dados identificáveis de pacientes.

Defina retenção, acesso restrito, proteção contra alteração e política de anonimização/expurgo. A auditoria não pode se tornar um repositório paralelo de dados sensíveis.

## 13.4 Segurança de aplicação

- Validação de entradas no servidor.
- Proteção contra SQL injection e consultas construídas de forma insegura.
- Proteção contra XSS, CSRF, SSRF, IDOR/BOLA, path traversal e upload malicioso.
- Limites de tamanho, tipo e quantidade para uploads.
- Verificação de arquivos enviados e armazenamento fora da raiz pública.
- Rate limiting para autenticação, recuperação de senha, APIs e operações sensíveis.
- Mensagens de erro sem stack trace ou dados internos em produção.
- Dependências atualizadas e análise automatizada de vulnerabilidades.
- Segredos por variável segura ou secret manager.
- Privilégio mínimo para processos e contêineres.

Use OWASP ASVS e OWASP Top 10 como referências de verificação, adequando os controles ao risco real da aplicação.

---

# 14. LGPD E PRIVACIDADE NO BRASIL

Implemente privacidade por concepção e por padrão. Não reduza LGPD a uma caixa de seleção genérica no cadastro.

## 14.1 Requisitos funcionais

- Aviso de privacidade em linguagem clara.
- Informar controlador, canal de contato e finalidades do tratamento.
- Identificar as bases legais aplicáveis a cada finalidade com avaliação jurídica/organizacional adequada.
- Coletar consentimento específico quando ele for a base legal adequada, especialmente em finalidades opcionais; não usar consentimento genérico para tudo.
- Registrar versão do aviso, data, finalidade e evidência do consentimento quando aplicável.
- Permitir revogação de consentimentos opcionais.
- Permitir acesso e correção dos dados.
- Permitir solicitação de exportação dos dados pessoais.
- Permitir solicitação de exclusão, observadas as hipóteses legais de retenção.
- Definir anonimização ou pseudonimização quando aplicável.
- Estabelecer política de retenção e descarte.
- Minimizar dados coletados no cadastro e analytics.
- Definir processo para incidentes de segurança e atendimento a titulares.

## 14.2 Exclusão de conta

Planejar um fluxo de exclusão com confirmação reforçada e explicação do que será apagado, anonimizado ou retido por obrigação legal.

O processo deve considerar:

- Perfil e dados de autenticação.
- Progresso, revisões e tentativas.
- Anotações e arquivos privados.
- Preferências e dados opcionais.
- Tokens e sessões.
- Registros de auditoria que precisem ser mantidos por obrigação ou segurança, com minimização/anonimização quando apropriado.
- Backups dentro da política documentada de expiração.

Não prometer exclusão imediata de dados que permaneçam em backups imutáveis; explicar o ciclo real de retenção.

## 14.3 Dados de saúde e pacientes

O aplicativo não deve pedir dados de pacientes reais para que alunos completem exercícios ou casos. Casos precisam ser fictícios ou tratados com autorização e anonimização adequadas. Não armazenar dados sensíveis de saúde sem necessidade, base legal, proteção e governança claramente definidas.

## 14.4 Privacidade em métricas

- Mostrar ao aluno os próprios dados.
- Restringir relatórios docentes ao escopo acadêmico autorizado.
- Não expor ranking individual publicamente por padrão.
- Usar agregação/anônimização quando possível.
- Evitar analytics de terceiros sem avaliação de privacidade.

---

# 15. ARQUITETURA DE SOFTWARE

## 15.1 Direção recomendada

Comece avaliando uma arquitetura de **monólito modular** com Kotlin e Spring Boot. Ela tende a oferecer uma boa relação entre simplicidade operacional, separação de domínios e capacidade de evolução para este produto. Não comece com microsserviços sem uma necessidade real demonstrável.

Mantenha módulos e limites de domínio bem definidos. Evite um projeto inteiro concentrado em controllers, entidades gigantes ou serviços genéricos.

## 15.2 Domínios sugeridos

- Identity & Access: usuários, autenticação, OAuth2, papéis, permissões e sessões.
- Academic Content: fontes, taxonomia, conteúdo, autoria, revisão e publicação.
- Flashcards & SRS: cartões, decks, estado individual e agendamentos.
- Assessments: questões, provas, tentativas, correção e resultados.
- Media: vídeos, legendas, transcrições e ativos.
- Anatomy 3D: modelos, estruturas e metadados.
- Learning Maps: linhas do tempo, mapas mentais e relações.
- Clinical Cases: casos, etapas, decisões e feedback.
- Library & Annotations: PDFs, resumos, destaques e notas.
- Exercise Protocols: exercícios, protocolos, parâmetros e referências.
- Progress: visão agregada do desempenho do estudante.
- Audit & Privacy: auditoria, consentimentos, exportação e exclusão.

Você pode reorganizar esses domínios se houver uma estrutura melhor, mas documente os limites e evite acoplamento circular.

## 15.3 Camadas e princípios

Use uma separação coerente entre:

- Domínio/regras de negócio.
- Casos de uso/aplicação.
- Infraestrutura/persistência e integrações.
- API e apresentação.

O domínio não deve depender diretamente de detalhes do framework, do banco ou do frontend. Não aplique arquitetura limpa de forma ritualística; use abstrações onde elas protegem regras e facilitam testes/evolução.

## 15.4 Banco SQLite

SQLite é requisito obrigatório. Faça uma avaliação formal do cenário de concorrência e implantação antes de definir a estratégia final.

Requisitos mínimos:

- Arquivo persistente em volume Docker, nunca em filesystem efêmero.
- Foreign keys habilitadas e verificadas.
- Modo WAL avaliado e configurado quando adequado.
- Busy timeout e tratamento de lock/conflito.
- Transações curtas.
- Índices para consultas de estudo e filtros.
- Migrations versionadas.
- Backup consistente e restauração testada.
- Integridade referencial e constraints.
- Testes de concorrência compatíveis com o perfil de uso.
- Documentação de limites de escrita concorrente e de implantação.

Não compartilhe um mesmo arquivo SQLite por múltiplas réplicas independentes do backend em hosts ou contêineres diferentes. Se o produto futuramente exigir múltiplas instâncias concorrentes, alta escrita ou escalabilidade horizontal, prepare uma estratégia de migração para PostgreSQL sem abandonar SQLite no escopo inicial.

Valide antecipadamente a compatibilidade da stack escolhida com SQLite: driver JDBC, ORM, migrations, tipos, transações, consultas e recursos necessários. Não presuma que todas as funcionalidades de um banco tradicional estarão disponíveis da mesma maneira.

## 15.5 Modelagem de dados sugerida

A lista abaixo é uma referência de entidades/relacionamentos; ajuste após análise de domínio:

- User
- Role
- Permission
- UserRole
- OAuthAccount
- RefreshToken/Session
- ConsentRecord
- AuditEvent
- Source
- SourceVersion
- ContentItem
- ContentVersion
- TaxonomyNode
- Tag
- ContentSourceReference
- Flashcard
- FlashcardVersion
- Deck
- DeckCard
- UserCardState
- ReviewEvent
- Quiz
- Question
- QuestionVersion
- AnswerOption
- QuizAttempt
- AttemptAnswer
- VideoAsset
- CaptionTrack
- VideoChapter
- AnatomyModel
- AnatomyStructure
- Timeline
- TimelineEvent
- MindMap
- MindMapNode
- MindMapEdge
- ClinicalCase
- ClinicalCaseVersion
- CaseStep
- CaseOption
- CaseAttempt
- PDFDocument
- PDFAnnotation
- Bookmark
- Summary
- Exercise
- ExerciseProtocol
- ProtocolExercise
- UserProgress

Não é obrigatório criar todas essas tabelas com esses nomes. Modele normalização, histórico e integridade com equilíbrio. Evite armazenar grandes arquivos binários em SQLite sem uma justificativa clara.

## 15.6 APIs

- Escolher REST ou outra abordagem com justificativa.
- Versionar APIs públicas quando necessário.
- Usar DTOs, validação e contratos explícitos.
- Não expor entidades JPA diretamente.
- Padronizar paginação, filtros e ordenação.
- Padronizar erros com códigos úteis e sem vazamento de detalhes.
- Documentar APIs com OpenAPI/Swagger quando apropriado.
- Implementar idempotência nas operações sensíveis a repetição.
- Verificar autorização por recurso no servidor.

---

# 16. FRONTEND E INTEGRAÇÃO

O frontend não foi fixado de propósito. Escolha a tecnologia com melhor equilíbrio entre produtividade, experiência, acessibilidade, 3D, leitura de PDFs, mobile e manutenção.

Antes da escolha, produza uma comparação objetiva de pelo menos duas alternativas viáveis, salvo quando o repositório existente tornar uma alternativa claramente necessária.

Critérios:

- Integração estável com API Spring Boot.
- Responsividade e experiência mobile.
- Renderização de modelos 3D.
- Visualização e anotação de PDFs.
- Acessibilidade.
- Performance e carregamento progressivo.
- Ecossistema e manutenção.
- Testabilidade.
- Possibilidade de PWA/offline, se pertinente.
- Licenciamento e dependências.

## 16.1 Componentes e estados

Criar componentes reutilizáveis para:

- Navegação e cabeçalho.
- Busca e filtros.
- Cartões de conteúdo.
- Flashcard e controle de resposta.
- Progresso e gráficos.
- Player de vídeo.
- Visualizador PDF e ferramentas de anotação.
- Visualizador 3D e painel de estruturas.
- Quiz e feedback.
- Etapas de caso clínico.
- Formulários editoriais.
- Referências bibliográficas.
- Estados vazios, skeletons, erros e notificações.

Todos os componentes devem ter estados de carregamento, erro, vazio, desabilitado e sucesso conforme aplicável.

## 16.2 Estado e dados

- Separar estado local de interface e estado remoto.
- Evitar duplicar lógica de domínio no frontend.
- Definir cache e invalidação de forma previsível.
- Tratar expiração de sessão e falha de rede.
- Evitar perda de resposta ou anotação em conexões instáveis.
- Usar optimistic updates somente quando for seguro reverter.

## 16.3 Offline e PWA

Avalie se flashcards, anotações ou PDFs precisam funcionar offline. Se implementar:

- Defina claramente quais dados são armazenados localmente.
- Proteger dados privados no dispositivo.
- Sincronizar alterações sem duplicidade ou sobrescrita silenciosa.
- Mostrar estado de sincronização.
- Tratar conflitos de edição.
- Permitir revogar cache/dados ao sair ou excluir conta quando aplicável.

Não oferecer modo offline como promessa vaga se os recursos principais não suportarem sincronização confiável.

---

# 17. INFRAESTRUTURA, DOCKER E DEPLOY

## 17.1 Docker Compose

Criar um ambiente reproduzível para desenvolvimento e execução:

- Serviço da aplicação backend.
- Serviço/frontend, se for separado.
- Reverse proxy quando necessário.
- Volume persistente para SQLite.
- Volumes/armazenamento para mídia e arquivos, conforme a estratégia escolhida.
- Health checks.
- Rede interna apropriada.
- Variáveis documentadas.
- Perfil de desenvolvimento e produção, sem usar configuração insegura de desenvolvimento em produção.

Não incluir serviços desnecessários somente para aumentar a complexidade. SQLite não precisa de um contêiner de banco separado.

## 17.2 Backups e recuperação

- Definir frequência e retenção.
- Fazer backup consistente do SQLite, considerando WAL.
- Criptografar backups.
- Manter backups separados do host principal.
- Testar restauração periodicamente.
- Documentar RPO/RTO pretendidos ou, se ainda não definidos, explicitar os valores assumidos.
- Incluir arquivos de mídia e documentos no plano de backup.

## 17.3 Configuração

- `.env.example` sem segredos reais.
- Configuração por ambiente.
- Segredos injetados em runtime.
- Logs estruturados.
- Health/readiness endpoints protegidos conforme necessário.
- Perfis Spring separados.
- Não versionar bancos reais, uploads privados, certificados ou credenciais.

---

# 18. CI/CD COM GITHUB ACTIONS

Criar pipelines automatizados e reproduzíveis.

## 18.1 Pull requests

- Verificação de formatação/lint Kotlin.
- Análise estática.
- Compilação.
- Testes unitários.
- Testes de integração.
- Testes de migrations e schema.
- Testes do frontend.
- Testes e2e selecionados.
- Verificação de dependências/vulnerabilidades.
- Build Docker.
- Verificações de qualidade e acessibilidade relevantes.

## 18.2 Main/release

- Repetir verificações obrigatórias.
- Construir artefato/imagem versionada.
- Gerar metadados e, se viável, SBOM.
- Publicar artefato em registry configurado.
- Deploy com aprovação e secrets adequados, se o ambiente de destino estiver definido.
- Smoke tests pós-deploy.
- Estratégia documentada de rollback.

Não inventar pipeline que declare deploy bem-sucedido sem ambiente e credenciais reais. A ausência de secrets deve produzir uma etapa claramente documentada, não uma falsa confirmação.

---

# 19. TESTES E GARANTIA DE QUALIDADE

Qualidade não é somente a aplicação abrir. Cada módulo precisa de critérios testáveis.

## 19.1 Backend

- Testes unitários para regras de domínio.
- Testes de integração com banco real de teste.
- Testes de migrations a partir de banco vazio e de versão anterior.
- Testes de autorização por papel e propriedade do recurso.
- Testes OAuth2/JWT sem depender de provedores externos em todo teste.
- Testes de rotação/revogação de refresh tokens.
- Testes de Argon2id e recuperação de conta.
- Testes de auditoria.
- Testes de exportação e exclusão LGPD.
- Testes de concorrência/idempotência nos fluxos de revisão e questionários.
- Testes de upload, limites, tipos e segurança de arquivos.

## 19.2 Frontend

- Testes de componentes.
- Testes de fluxos principais.
- E2E de login, revisão SRS, questionário, consulta de PDF e navegação.
- Testes responsivos nos breakpoints relevantes.
- Testes de teclado e foco.
- Verificação automatizada de acessibilidade.
- Testes de estados de erro e de rede.
- Verificação visual, se a stack permitir com custo razoável.

## 19.3 Conteúdo e experiência

- Toda referência publicada deve ser clicável/consultável.
- Conteúdo sem fonte não deve aparecer como validado.
- Vídeo com legenda deve permitir ativar e desativar a faixa.
- Modelos 3D devem ter fallback.
- Anotações devem persistir e respeitar privacidade.
- Casos e protocolos devem exibir aviso educacional.

## 19.4 Segurança

- Executar verificações alinhadas ao OWASP.
- Testar IDOR/BOLA e escalada de privilégio.
- Testar rate limiting e recuperação de senha.
- Verificar exposição acidental de arquivos.
- Verificar logs por tokens e dados sensíveis.
- Testar cabeçalhos e configuração TLS no ambiente real de deploy.

---

# 20. SKILLS, PLUGINS E FERRAMENTAS DO CLAUDE CODE

O responsável pelo projeto deseja que você aproveite skills, plugins e MCPs especializados, principalmente **Superpowers, Impeccable, Firecrawl e Humanizer**, além de outras ferramentas pertinentes que já estejam disponíveis.

Não apenas mencione essas ferramentas no relatório: descubra quais estão instaladas, leia suas instruções e aplique-as nos momentos corretos.

## 20.1 Inspeção obrigatória antes do desenvolvimento

1. Verifique a versão do Claude Code e os recursos de plugins/skills disponíveis.
2. Liste skills locais, de projeto e globais que possam ser relevantes.
3. Liste plugins e servidores MCP conectados.
4. Leia as instruções completas das skills que serão usadas.
5. Identifique duplicatas, versões incompatíveis ou ferramentas com nomes semelhantes.
6. Não assuma que uma ferramenta está ativa apenas porque aparece neste documento.
7. Se uma skill estiver ausente, verifique a fonte oficial e as instruções atuais de instalação.
8. Não instale ferramentas globais, altere configurações sensíveis, conceda permissões amplas ou autentique contas sem respeitar o fluxo de consentimento do ambiente.
9. Não exponha tokens, chaves ou credenciais nos arquivos, prompts ou logs.
10. Registre no documento de desenvolvimento quais ferramentas foram encontradas, usadas, ausentes ou substituídas.

## 20.2 Superpowers — processo de engenharia

Use Superpowers como metodologia de desenvolvimento, quando instalada e compatível.

Aplicações esperadas:

- `using-superpowers`: entender como descobrir e invocar as skills disponíveis.
- `brainstorming`: explorar requisitos e decisões antes de iniciar trabalho criativo ou implementar funcionalidades.
- `writing-plans`: decompor a especificação em um plano de implementação verificável antes de alterar código.
- `test-driven-development`: trabalhar em ciclos de teste falhando, implementação mínima e refatoração.
- `systematic-debugging`: investigar causa raiz antes de tentar correções aleatórias.
- `subagent-driven-development` ou `dispatching-parallel-agents`: dividir tarefas independentes quando isso reduzir tempo sem criar conflitos de código ou decisões visuais incoerentes.
- `requesting-code-review`: revisar módulos importantes e entregas.
- `verification-before-completion`: executar verificações reais antes de declarar qualquer tarefa concluída.
- `finishing-a-development-branch`: fechar entregas e preparar integração conforme o fluxo do repositório.

Não use agentes em paralelo para produzir decisões concorrentes de identidade visual. A experiência visual precisa manter uma direção coerente.

## 20.3 Impeccable — qualidade de interface

Use Impeccable para definir, criticar, auditar e refinar a experiência visual.

Fluxo esperado:

1. Inicializar o contexto do projeto com a skill, quando instalada.
2. Definir propósito, público, referências, princípios e direção de design.
3. Criar tokens e sistema visual antes de multiplicar telas.
4. Aplicar as ferramentas de estrutura, layout, tipografia, cor, responsividade, acessibilidade e polimento disponíveis na versão instalada.
5. Fazer auditorias/critique em telas centrais, pelo menos dashboard, flashcards, questionário, biblioteca PDF e laboratório 3D.
6. Corrigir problemas de hierarquia, contraste, densidade, consistência, responsividade e acessibilidade.
7. Executar verificações automatizadas/hooks do Impeccable somente após entender o que fazem e aprovar permissões necessárias.

Não use Impeccable como justificativa para aceitar automaticamente toda sugestão. Preserve precisão científica, legibilidade e consistência do produto.

## 20.4 Firecrawl — pesquisa e ingestão de fontes

Use Firecrawl quando houver acesso autorizado a páginas públicas, documentação ou fontes online que precisem ser pesquisadas ou extraídas.

- Verifique se o plugin/MCP está conectado e autenticado.
- Pesquise primeiro fontes oficiais, editoras, instituições, periódicos e documentação primária.
- Preserve URL, título, autoria, data e data de acesso.
- Extraia somente o necessário para indexação, referência ou análise autorizada.
- Respeite paywalls, termos de uso, direitos autorais, robots e limites técnicos.
- Não trate um resultado extraído como validação científica automática.
- Quando o responsável fornecer arquivos diretamente, priorize a leitura desses arquivos e preserve as referências internas.
- Não use Firecrawl para contornar login, paywall ou controle de acesso.

Firecrawl é ferramenta de coleta/extração, não revisor científico.

## 20.5 Humanizer — texto e microcopy

Use Humanizer para revisar textos da interface, mensagens, onboarding, instruções e comunicações do produto, quando a skill estiver disponível.

Limites importantes:

- Não alterar fatos científicos, nomes anatômicos, números, unidades, referências, citações, doses ou parâmetros clínicos.
- Não reescrever conteúdo acadêmico validado sem autorização e revisão humana.
- Não remover ressalvas ou alertas de segurança para tornar a frase mais agradável.
- Preservar pt-BR natural, clareza, concisão e terminologia correta.
- Executar uma conferência factual e terminológica após qualquer humanização.

Há diferentes projetos chamados “Humanizer”. Verifique a origem e a documentação da instalação disponível; evite instalar duas skills homônimas que concorram entre si.

## 20.6 Outras ferramentas úteis

Descubra e use, se disponíveis e realmente relevantes:

- Ferramentas de frontend/design e revisão de acessibilidade.
- Playwright ou equivalente para testes de navegador.
- Ferramentas de análise estática, segurança e dependências.
- Integrações de documentação oficial.
- Ferramentas de leitura/extração de PDFs e documentos fornecidos.
- Figma, caso exista fluxo de design e colaboração que justifique seu uso.
- Ferramentas de geração de diagramas de arquitetura e fluxos.

Não adicione plugins por quantidade. Cada ferramenta deve ter uma função concreta no fluxo de trabalho.

## 20.7 Referências de instalação — validar antes de executar

As URLs abaixo são pontos de partida. Confirme a documentação atual e a compatibilidade com a versão instalada antes de executar comandos.

- Superpowers: https://claude.com/marketplace/plugins/superpowers e https://github.com/obra/superpowers
- Impeccable: https://impeccable.style/ e https://github.com/pbakaus/impeccable
- Firecrawl: https://docs.firecrawl.dev/ e https://github.com/firecrawl/firecrawl
- Humanizer: https://github.com/blader/humanizer

Não execute todos os métodos de instalação ao mesmo tempo. Prefira o método oficial recomendado pela documentação atual e evite conexões MCP duplicadas.

### Comandos de referência para Claude Code

Use os comandos abaixo somente depois de verificar a versão do Claude Code, o estado atual dos plugins e a documentação oficial no momento da instalação. Se já estiver instalado, não reinstale sem necessidade.

**Superpowers** — disponível no marketplace oficial do Claude Code:

```text
/plugin install superpowers@claude-plugins-official
```

Após a instalação/recarregamento, confirme a disponibilidade das skills e siga as instruções de `using-superpowers`. A documentação atual lista, entre outras, `brainstorming`, `writing-plans`, `test-driven-development`, `systematic-debugging`, `requesting-code-review` e `verification-before-completion`.

**Impeccable** — adicione o marketplace e instale pela interface de descoberta do Claude Code:

```text
/plugin marketplace add pbakaus/impeccable
/plugin
```

Na tela `/plugin`, abra **Discover** e instale Impeccable. Depois de recarregar, inicialize o contexto do projeto com `/impeccable init`, conforme as instruções da versão instalada.

**Firecrawl** — método de plugin oficial anunciado pelo fornecedor:

```bash
claude plugin marketplace add firecrawl/firecrawl-claude-plugin
claude plugin install firecrawl@firecrawl
```

Depois, abra `/mcp`, selecione Firecrawl e conclua a autenticação. Confirme que existe somente uma conexão ativa com esse nome. A documentação também pode apresentar conexão MCP remota direta; escolha um único método e não duplique a mesma integração.

**Humanizer** — skill/plugin `blader/humanizer`:

```text
/plugin marketplace add blader/humanizer
/plugin install humanizer@humanizer
```

A documentação do projeto indica Claude Code 2.1.142 ou superior para instalação como plugin. Em versões anteriores, consulte a alternativa atual via Skills CLI, em vez de forçar a instalação. Use `/humanizer` somente para textos adequados aos limites definidos na seção 20.5.

A instalação pode exigir reiniciar ou abrir uma nova sessão. Não exponha credenciais durante a autenticação e não interprete a instalação como autorização para publicar, enviar ou compartilhar arquivos do projeto.

---

# 21. PLANO DE EXECUÇÃO EM ETAPAS

Implemente em entregas verticais que possam ser executadas e verificadas. Não comece criando todas as telas com dados falsos e deixando as regras para depois.

## Fase 0 — Descoberta e auditoria

- Inspecionar o repositório e o ambiente.
- Identificar código existente, padrões, convenções, dependências e restrições.
- Inspecionar skills/plugins/MCPs.
- Confirmar o escopo e listar dúvidas reais sem bloquear decisões que possam ser tomadas tecnicamente.
- Produzir mapa de requisitos, riscos e dependências.
- Comparar alternativas de frontend.
- Avaliar SQLite, ORM/driver, autenticação e criptografia com POCs técnicas quando necessário.
- Criar ADRs iniciais.

**Entregáveis:** diagnóstico do repositório, plano técnico, matriz de decisões, riscos e roadmap.

## Fase 1 — Fundação do projeto

- Estrutura do monólito modular.
- Configuração Kotlin/Spring Boot.
- Frontend escolhido e conectado à API.
- SQLite persistente e migrations.
- Docker Compose.
- Logging, configuração por ambiente e health checks.
- Pipeline inicial GitHub Actions.
- Design system e navegação base.

**Entregável:** aplicação inicial executável, com estrutura testada e documentada.

## Fase 2 — Identidade, autorização e privacidade

- Cadastro/login.
- Google e Apple OAuth2/OIDC.
- JWT e refresh token seguro.
- Argon2id ou alternativa justificada.
- RBAC.
- Auditoria.
- Aviso de privacidade, consentimentos quando aplicáveis e preferências.
- Exportação/exclusão de dados em fluxo controlado.

**Entregável:** autenticação e autorização testadas; aluno, professor e admin com escopos corretos.

## Fase 3 — Conteúdo, fontes e taxonomia

- Cadastro/importação de fontes.
- Versionamento.
- Taxonomia das quatro regiões anatômicas.
- Gestão editorial.
- Uploads seguros e metadados.
- Tela de gerenciamento de conteúdo.

**Entregável:** estrutura que permite alimentar o aplicativo com os materiais fornecidos, sem inserir conteúdo acadêmico inventado.

## Fase 4 — Flashcards e SRS

- Decks e cartões.
- Tipos de cartão.
- Sessão de revisão.
- Algoritmo SRS.
- Histórico e estatísticas.
- Filtros por região e tema.

**Entregável:** ciclo completo aluno → revisão → avaliação → agendamento → progresso.

## Fase 5 — Questionários e simulados

- Banco de questões.
- Criação e revisão.
- Tentativas e correção.
- Simulados.
- Histórico e análise por tema.

**Entregável:** fluxo de prova completo e versionado.

## Fase 6 — Biblioteca, PDFs e vídeos

- Biblioteca de materiais.
- Visualizador de PDFs.
- Destaques/anotações privadas.
- Player de vídeo, legendas e transcrição.
- Retomada de posição e favoritos.

**Entregável:** consulta e estudo multimídia com persistência e privacidade.

## Fase 7 — Laboratório 3D e mapas

- POC 3D concluída.
- Catálogo de modelos e estruturas.
- Seleção e camadas.
- Linha do tempo.
- Mapas mentais.

**Entregável:** exploração visual funcional, otimizada e com fallback.

## Fase 8 — Casos clínicos e protocolos

- Editor de casos.
- Fluxos e decisões interativas.
- Feedback e referências.
- Biblioteca de exercícios.
- Protocolos estruturados.
- Avisos educacionais e revisão acadêmica.

**Entregável:** módulos de raciocínio clínico e POC de exercícios com conteúdo rastreável.

## Fase 9 — Refinamento e lançamento

- Auditoria visual Impeccable.
- Revisão Humanizer limitada a microcopy.
- Auditoria de acessibilidade.
- Revisão de segurança.
- Testes e2e e de carga adequados ao cenário.
- Backups e restauração.
- Documentação operacional.
- Build/deploy reproduzível.
- Smoke tests e plano de rollback.

**Entregável:** versão pronta para ambiente definido, com limitações conhecidas e evidências de teste.

---

# 22. DEFINIÇÃO DE PRONTO (DEFINITION OF DONE)

Uma funcionalidade só pode ser considerada concluída quando:

1. Atende aos critérios de aceite definidos.
2. Implementa as regras no backend, não apenas na interface.
3. Tem validação e tratamento de erros.
4. Tem autorização e privacidade corretas.
5. Possui testes relevantes e estes foram executados.
6. Não quebra os módulos existentes.
7. Tem estados de carregamento, vazio, erro e sucesso quando aplicável.
8. Funciona em viewport móvel e desktop quando o recurso for responsivo.
9. Atende aos critérios de acessibilidade aplicáveis.
10. Está documentada para desenvolvimento e operação.
11. Não usa conteúdo acadêmico fictício como real.
12. Tem referências e proveniência quando for conteúdo educacional.
13. Possui migration/seed apenas quando necessário e seguro.
14. Teve revisão de código/arquitetura para mudanças relevantes.
15. Foi verificada com evidências reais antes de ser declarada pronta.

**Nunca diga “está funcionando”, “está seguro”, “todos os testes passaram” ou “está pronto” sem executar as verificações correspondentes e observar os resultados.** Diferencie o que foi implementado, o que foi testado, o que foi verificado manualmente e o que ainda depende de credenciais, fontes ou ambiente externo.

---

# 23. DOCUMENTAÇÃO QUE DEVE EXISTIR NO REPOSITÓRIO

Crie e mantenha documentação suficiente para que outra pessoa consiga entender, executar e continuar o projeto.

Sugestão de estrutura, adaptável ao repositório:

```text
/
├── README.md
├── CONTRIBUTING.md
├── CHANGELOG.md
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── docs/
│   ├── PRODUCT_OVERVIEW.md
│   ├── REQUIREMENTS.md
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── API.md
│   ├── SECURITY.md
│   ├── PRIVACY_LGPD.md
│   ├── CONTENT_GOVERNANCE.md
│   ├── TEST_STRATEGY.md
│   ├── DEPLOYMENT.md
│   ├── BACKUP_AND_RECOVERY.md
│   ├── ROADMAP.md
│   └── adr/
│       ├── 0001-frontend-choice.md
│       ├── 0002-sqlite-strategy.md
│       ├── 0003-authentication.md
│       ├── 0004-encryption-at-rest.md
│       ├── 0005-srs-algorithm.md
│       └── 0006-3d-rendering.md
└── .github/
    └── workflows/
        ├── ci.yml
        └── release.yml
```

Inclua no README:

- O que é o produto.
- Tecnologias adotadas e justificativas resumidas.
- Pré-requisitos.
- Como executar localmente.
- Como executar testes.
- Como configurar OAuth de desenvolvimento.
- Como importar conteúdo de teste.
- Como executar Docker Compose.
- Como realizar backup/restauração.
- Limitações conhecidas.

Não coloque credenciais verdadeiras na documentação.

---

# 24. REGRAS DE IMPLEMENTAÇÃO PARA EVITAR ERROS DE PROJETO

- Não implementar tudo em um único arquivo ou classe.
- Não criar controllers gigantes.
- Não colocar regras de SRS na interface.
- Não misturar conteúdo acadêmico com lógica de autenticação.
- Não permitir que o frontend seja a única barreira de autorização.
- Não armazenar arquivos pesados no SQLite sem motivo técnico.
- Não ignorar migrations ou criar schema manualmente em produção.
- Não usar H2 como substituto silencioso do SQLite nos testes de integração; validar com SQLite real.
- Não compartilhar o mesmo arquivo SQLite em múltiplas réplicas independentes.
- Não manter tokens/segredos no localStorage sem análise de risco e justificativa.
- Não logar dados sensíveis.
- Não publicar conteúdo sem fonte/revisão.
- Não gerar diagnósticos ou prescrições para pacientes reais.
- Não usar dependências sem verificar licença, manutenção e segurança.
- Não instalar plugins ou executar comandos externos sem conferir origem e impacto.
- Não reduzir acessibilidade a uma verificação automática isolada.
- Não sacrificar clareza de interface para colocar mais informações em uma tela.
- Não usar dados fictícios sem identificação clara em ambiente de demonstração.
- Não executar refatorações amplas sem testes e checkpoints.
- Não encerrar uma etapa apenas porque a tela visualmente parece pronta.

---

# 25. PRIMEIRA MISSÃO DO CLAUDE CODE

Ao receber este documento, **não comece imediatamente a escrever dezenas de arquivos de código**.

Execute esta sequência:

### Passo 1 — Inspecionar

- Verifique diretório, repositório, branches, arquivos, tecnologias e convenções existentes.
- Não sobrescreva arquivos existentes sem entendê-los.
- Identifique instruções locais do projeto (`CLAUDE.md`, `AGENTS.md`, README, regras de contribuição e skills locais).

### Passo 2 — Preparar as ferramentas

- Verifique Superpowers, Impeccable, Firecrawl, Humanizer e outras skills/plugins úteis.
- Leia suas instruções.
- Confirme quais estão realmente disponíveis.
- Instale/configure apenas pelo método oficial atual e respeitando permissões.
- Faça um pequeno registro de disponibilidade e uso.

### Passo 3 — Planejar

- Use brainstorming e escrita de plano do Superpowers, se disponíveis.
- Transforme esta especificação em backlog organizado por domínio, prioridade e dependência.
- Separe requisitos obrigatórios, decisões abertas e melhorias futuras.
- Faça uma matriz de riscos e uma definição inicial do MVP.
- Compare alternativas de frontend e bibliotecas principais.
- Defina a arquitetura modular e os contratos de API.
- Registre as decisões arquiteturais em ADRs.

### Passo 4 — Validar os riscos técnicos cedo

Antes de construir os módulos complexos, valide por POC:

- Kotlin + Spring Boot + SQLite com o driver/ORM/migrations escolhidos.
- Criptografia em repouso e backup/restauração.
- OAuth2 Google e Apple no tipo de aplicação escolhido.
- Renderização 3D e seleção de estruturas.
- Visualização e anotação de PDF.
- Estratégia de armazenamento de mídia.

### Passo 5 — Implementar verticalmente

Comece por fundação, autenticação, autorização, taxonomia/fontes e flashcards. Entregue cada etapa funcionando de ponta a ponta, com testes e documentação. Depois avance para os outros módulos de acordo com o roadmap.

### Passo 6 — Reportar com transparência

Ao concluir a fase de planejamento, apresente:

1. O que encontrou no repositório.
2. Stack frontend escolhida e alternativas consideradas.
3. Arquitetura proposta.
4. Estratégia SQLite/criptografia.
5. Plano OAuth2/JWT/RBAC.
6. Plano de conteúdo e fontes.
7. Skills/plugins encontrados e utilizados.
8. Riscos e decisões ainda pendentes.
9. Backlog priorizado e critérios de aceite.
10. Próxima fatia vertical a implementar.

Depois, prossiga com a implementação conforme o plano, sem esperar uma nova solicitação para cada pequena tarefa. Faça checkpoints objetivos e não esconda bloqueios reais.

---

# 26. CRITÉRIO FINAL DE SUCESSO

O resultado deve ser uma plataforma de estudo de Fisioterapia que pareça um produto profissional e seja realmente utilizável no cotidiano acadêmico.

O aluno deve conseguir entrar, escolher uma região anatômica, estudar flashcards, revisar no momento adequado, responder provas, assistir demonstrações, explorar estruturas em 3D, organizar conceitos, estudar casos, consultar PDFs, fazer anotações e compreender protocolos de exercícios — com progresso persistente e conteúdo rastreável.

O professor deve conseguir organizar, revisar e publicar materiais sem depender de alterações no código. O administrador deve conseguir controlar usuários, permissões, fontes, auditoria e configurações com segurança.

A plataforma deve ser bonita, mas não apenas bonita; completa, mas não confusa; interativa, mas não superficial; tecnicamente sólida, mas sem complexidade desnecessária; e academicamente responsável em cada informação que apresenta.

**Prioridade máxima: construir uma base confiável, uma experiência de estudo excelente e um sistema de conteúdo que permita crescer à medida que as fontes acadêmicas forem fornecidas.**
