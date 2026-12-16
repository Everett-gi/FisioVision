-- Fase 7: mapas mentais e linhas do tempo (ADR-0011).

-- Conteúdo do dono, versionado como a questão: rascunho até publicar, versão publicada não muda.
-- O mapa gerado das fichas guarda uma chave (`inervacao:<região>`) para ser atualizado, não duplicado.
CREATE TABLE diagram (
    id                TEXT NOT NULL PRIMARY KEY,
    kind              TEXT NOT NULL CHECK (kind IN ('MAPA', 'LINHA_DO_TEMPO')),
    origin            TEXT NOT NULL CHECK (origin IN ('MANUAL', 'FICHA')),
    generated_key     TEXT,
    created_at        TEXT NOT NULL,
    created_by        TEXT,
    published_version INTEGER,
    archived_at       TEXT,
    CHECK ((origin = 'FICHA') = (generated_key IS NOT NULL))
) STRICT;

CREATE UNIQUE INDEX idx_diagram_generated ON diagram (generated_key) WHERE generated_key IS NOT NULL;

-- Título, nós e ligações (ou eventos) ficam no `payload`, com fonte e página em cada afirmação.
CREATE TABLE diagram_version (
    diagram_id   TEXT    NOT NULL REFERENCES diagram (id) ON DELETE CASCADE,
    number       INTEGER NOT NULL CHECK (number > 0),
    state        TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
    title        TEXT    NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    description  TEXT    CHECK (description IS NULL OR length(description) <= 2000),
    taxonomy_id  TEXT    REFERENCES taxonomy_node (id) ON DELETE RESTRICT,
    payload      TEXT    NOT NULL CHECK (json_valid(payload)),
    author_id    TEXT,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    published_at TEXT,
    published_by TEXT,
    PRIMARY KEY (diagram_id, number)
) STRICT;

CREATE UNIQUE INDEX idx_diagram_version_open ON diagram_version (diagram_id) WHERE state = 'RASCUNHO';
CREATE UNIQUE INDEX idx_diagram_version_published ON diagram_version (diagram_id) WHERE state = 'PUBLICADO';

CREATE TRIGGER diagram_version_frozen BEFORE UPDATE OF title, description, taxonomy_id, payload ON diagram_version
WHEN OLD.state <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;
