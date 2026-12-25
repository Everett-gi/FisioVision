# ADR-0012: Casos clínicos e protocolos de exercícios

21/12/2026 · aceita. A [ADR-0017](0017-conferencia-clinica-por-ia.md) muda os itens 2 e 12: a revisão pode ser feita por IA, e o selo diz.

## Contexto

A fase 8 pede casos clínicos interativos e protocolos de exercícios (plano mestre, seções 8 e 10). Critério: caso e protocolo mostram o aviso educacional e só publicam com revisão registrada. O app é ambiente de estudo: nada de diagnóstico ou prescrição para paciente real, e caso é fictício ou tirado de relato publicado.

Este é o conteúdo mais arriscado do app. Uma origem de músculo errada custa uma questão de prova; uma carga ou uma contraindicação errada pode parar num paciente. Por isso o ciclo do mapa (rascunho, publicação, versão nova) ganha um passo a mais.

As diretrizes já estão no acervo como referência, mas sem PDF enviado. Sem página não há citação, e por isso nenhum caso ou protocolo real veio junto com o código.

## Decisão

1. **Um ciclo, dois tipos.** `clinical_item` e `clinical_version` guardam casos e protocolos, com o corpo em JSON por versão, como o mapa. Autoria em `content`; o que é de quem estuda (percurso, fases estudadas) no módulo novo `clinical`, que lê o conteúdo pela interface `ClinicalShelf`.
2. **Revisão registrada, garantida pelo banco.** `clinical_review` guarda quem conferiu, quando e a lista de páginas conferidas, com o título da fonte naquele dia. O servidor só aceita a revisão se toda página citada na versão foi marcada. Mudar o rascunho apaga a revisão (gatilho). Passar a versão para publicada sem revisão é recusado por gatilho, mesmo por fora da API. Depois de publicada, a revisão não muda nem some.
3. **Aviso educacional vem do servidor.** Todo endpoint de caso, percurso e protocolo devolve o texto do aviso, e a tela o mostra no alto, sem botão para fechar.
4. **Tudo que é afirmação cita página.** Informação de etapa, comentário de cada opção, cada parâmetro de exercício, contraindicação, critério para avançar e força da evidência. A única exceção é o dado inventado de caso fictício ("pessoa de 30 anos"), que aparece marcado como fictício. Caso tirado de relato não pode ter dado inventado e cita o relato.
5. **O que a fonte não diz é dito.** Fase sem critério para avançar e protocolo sem contraindicação só publicam se o dono marcar que conferiu e a fonte não traz. O exercício mostra o que falta da dose ("sem registro aqui: carga, progressão").
6. **Força da evidência obrigatória**, no protocolo e em cada exercício: alta, moderada, baixa, conflitante, opinião de especialistas, falta evidência, ou "a fonte não classifica". Só alta e moderada aparecem sem alerta. O selo "Evidência limitada" da lista só aparece quando a fonte diz isso, e não quando ela não classifica. O grau pode ser escrito como a fonte escreve.
7. **O caso se revela por etapas, no servidor.** A resposta traz só as etapas vencidas e a atual. Avaliação, comentário e fechamento não saem antes da hora. A decisão confirmada não muda: é o caminho que a pessoa revê no fim.
8. **Sem nota.** Cada opção é adequada, parcialmente adequada ou inadequada, com a rubrica escrita na tela. O fim conta as escolhas de cada tipo, sem porcentagem: uma decisão pode ter mais de uma resposta aceitável.
9. **Percurso prende a versão**, como a tentativa de questionário. Caso que sai do ar continua legível para quem o começou.
10. **Pede conta.** Fichas e mapas são abertos; caso e protocolo, não. O caso guarda o percurso. O protocolo aberto na internet seria lido como receita por quem não estuda.
11. **Reaproveitamento.** Etapa e exercício apontam para estruturas (laboratório 3D, com a ficha ao lado). Exercício aponta para vídeo. Caso e protocolo apontam para questões, mapas e um para o outro; em caso, isso só aparece no fim, para não entregar a resposta. As questões ligadas abrem uma prática só com elas.
12. **O que vem com o app entra como rascunho** (22/12/2026). `content/casos` e `content/protocolos` entram ao subir, um item por arquivo, com `ShippedDrafts`, como as fichas e as questões. Os protocolos vêm antes dos casos, e os dois vêm depois das questões e dos mapas, porque apontam para eles. Item com defeito fica de fora e vira aviso no log. A revisão registrada continua obrigatória para publicar.

## Consequências

- Publicar dá mais trabalho, de propósito: um protocolo com 20 páginas citadas pede 20 conferências.
- A revisão é de uma pessoa só (ADR-0008). O registro mostra o que ela conferiu; não garante que conferiu bem.
- O servidor não sabe se a página diz o que o texto afirma. Para fonte sem PDF enviado, também não sabe se a página existe.
- Quem estuda vê a data e as páginas conferidas, e "responsável pelo app" no lugar do nome. O nome fica na administração.
- As fases têm identificador que sobrevive às versões. Se a fase estudada mudou de versão, a tela avisa para reler.

## Alternativas descartadas

- **Um campo por parâmetro de exercício (séries, carga, descanso).** Cada diretriz usa parâmetros diferentes, e campo vazio pareceria erro. A lista só tem o que a fonte traz.
- **Assinatura por resumo criptográfico do conteúdo.** O gatilho que apaga a revisão quando o rascunho muda dá a mesma garantia com menos peças.
- **Ramificar a história conforme a escolha.** Multiplica o conteúdo a conferir. A consequência simulada de cada opção mostra o efeito da escolha sem criar caminhos paralelos.
- **Transformar decisão em questão do banco.** O banco só tem certo e errado; aqui existe "parcialmente adequada".
