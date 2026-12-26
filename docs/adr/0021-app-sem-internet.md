# ADR-0021: O app que funciona sem internet

26/12/2026 · aceita. Muda o parágrafo da Fase 11 do [ROADMAP](../ROADMAP.md) sobre o APK e completa a [ADR-0004](0004-criptografia-em-repouso.md).

## Contexto

O dono quer estudar no celular e no tablet sem depender de internet: o progresso vai para o servidor quando há conexão; sem ela, fica no aparelho e é enviado depois. Para baixar, só uma setinha no cabeçalho, à esquerda de "Sair". E tudo com a segurança que der.

O site mora no notebook dele, que às vezes está desligado. Para quem estuda, isso é igual a estar sem internet.

## Decisão

1. **O app é o próprio site, instalado pelo navegador.** A setinha pede a instalação; vira ícone, abre em janela própria e se atualiza junto com o site. No Android, o Chrome gera e instala o pacote sozinho. No iPhone, a pessoa usa "Adicionar à Tela de Início".
2. **O servidor continua mandando.** Com internet, quem responde é ele, como antes. Sem internet, ou com o notebook desligado, o aparelho responde os mesmos endereços da API com a cópia que tem (`frontend/src/offline`). As telas não sabem de onde veio a resposta.
3. **O progresso é a cópia do servidor mais uma fila.** Cada resposta tem identificador próprio, criado no aparelho. Reenviar não conta duas vezes. Quando a conexão volta, a fila vai primeiro, e só depois as telas perguntam de novo ao servidor.
4. **O servidor confere tudo de novo.** Ele acerta o relógio do aparelho, recalcula a próxima revisão e corrige a prova com o gabarito dele. Nota mandada pelo aparelho não é lida. Dois aparelhos no mesmo cartão: as duas respostas contam, na ordem do tempo.
5. **O que fica no aparelho fica cifrado.** Detalhes abaixo.
6. **Só guarda quem baixou.** Visitante e quem só usa o site não ganham cofre, nem guardião de telas, nem cache nosso.

## Segurança

| Risco | O que segura |
|---|---|
| Ler os arquivos do navegador | AES-256-GCM, com um número novo a cada gravação. A chave nasce no aparelho e o navegador não a entrega nem ao nosso código |
| Trocar uma caixa de lugar, ou pôr a de uma pessoa na conta de outra | O lugar e a conta entram na conta da cifra: a abertura falha |
| Aparelho dividido | Sair apaga a chave e as caixas. Outra pessoa entrou: o cofre da anterior se tranca, e some quando não há nada por enviar |
| Celular perdido | "Aparelhos conectados", em Minha conta, encerra a sessão. No primeiro contato com o servidor, o cofre se tranca, e só a mesma conta o reabre |
| Resposta da API guardada em claro | O guardião das telas (`sw.ts`) não guarda nada da API, a não ser os modelos 3D, que são públicos |
| Progresso inventado | O dono de tudo é quem está logado; horas fora da janela são trazidas para dentro; versão de questão que nunca foi ao ar é recusada; listas têm limite |
| Outro site mandar pedidos em nome da pessoa | CSRF em todo pedido que muda dado. Estava desligado para quem tinha entrado: ver "Achado" |
| Abuso do pacote de conteúdo | Pede conta, e são até 30 downloads inteiros por hora por conta; quem já tem recebe só "não mudou" |

**O que isto não faz.** Não protege de quem usa o aparelho desbloqueado, com a conta aberta: isso é da senha do aparelho. A chave fica no perfil do navegador; quem controla o aparelho inteiro consegue usá-la. Os nomes das caixas, como "cartão" e "tentativa", não são cifrados.

**Achado.** O Spring dispensa do CSRF todo pedido que traz token de acesso, porque espera o token num cabeçalho. O nosso vem em cookie. A conferência só valia para quem não tinha entrado, e quem segurava o resto era o `SameSite=Strict`. Agora vale para todos, com teste.

## Consequências

- São uns 20 MB no celular: 4,5 das telas, 10 dos modelos 3D leves e menos de 1 do resto, que vai comprimido.
- A mesma regra vive em dois lugares: fila de cartões, correção e casos existem em Kotlin e em TypeScript. `contrato.json` e a bateria do FSRS são conferidos pelos dois lados, e mudar um sem o outro derruba o teste.
- O gabarito das questões vai para o aparelho. Quem quiser colar numa prova consegue; a prova é para a própria pessoa.
- Sem internet não há: entrar na conta, sair, mudar dados da conta, administração, vídeos e busca no texto do PDF. PDF abre se já foi aberto uma vez no aparelho.
- O desempenho sem internet usa as últimas 100 tentativas e a nota das mais antigas.

## Alternativas descartadas

- **APK solto para baixar.** O Android avisa que a fonte é desconhecida, e o Google passou a pedir pacote registrado no Brasil, com conta de desenvolvedor e, na conta grátis, até 50 aparelhos. Também não serve para iPhone. O pacote que o Chrome gera não tem nada disso. Se um dia for preciso um arquivo, um APK fino que abre este mesmo app aproveita tudo.
- **App nativo.** Seria outro app para escrever e manter, com o laboratório 3D junto.
- **Guardar as respostas da API no guardião das telas.** É o caminho comum, mais simples e errado aqui: dado pessoal em claro, e nada funciona além de ler.
- **Senha ou digital só para o app.** Protegeria mais o aparelho desbloqueado, mas esquecer a senha perderia o que não foi enviado. Fica como opção para depois.
