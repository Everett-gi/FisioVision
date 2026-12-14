# ADR-0004: cifrar o próprio arquivo SQLite

Aceita em 14/12/2026

## Opções

1. Cifrar o disco do servidor. Simples, mas o arquivo copiado sai em claro, e depende de como cada servidor foi montado.
2. Cifrar o banco. A proteção acompanha o arquivo, inclusive o backup.

## Decisão

Opção 2, com `io.github.willena:sqlite-jdbc`: o driver JDBC padrão do SQLite ligado ao SQLite3MultipleCiphers. Formato SQLCipher 4 (AES-256 em CBC com HMAC por página), chave crua de 256 bits vinda do ambiente. Licença Apache 2.0, mesma versão de SQLite que o Spring Boot 4.2 adota.

O formato SQLCipher 4 foi escolhido, em vez do ChaCha20 padrão da biblioteca, porque outras ferramentas o abrem se este driver for abandonado.

O driver comum do SQLite é excluído do build. Os dois têm as mesmas classes, e o errado criaria o banco em claro sem avisar.

## Evidência

`DatabaseTest` confere, com arquivo real:

- cabeçalho ilegível; abrir sem chave ou com chave errada falha;
- texto gravado não aparece em claro nem no banco nem no WAL;
- migrations, leitura e escrita funcionam;
- backup com o banco em uso sai cifrado e restaura os dados.

## Limites

- Protege arquivo roubado. Não protege de quem já entrou no processo ou lê as variáveis de ambiente.
- Perder a chave é perder tudo.
- Falta o procedimento de troca de chave (fase 2).
- PDFs e vídeos privados ficarão fora do banco e precisam de cifra própria na fase 6.
