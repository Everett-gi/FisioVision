-- Arquivo guardado no servidor (cifrado em disco). Linha sem storage_id: fonte só citada, arquivo fora daqui.
ALTER TABLE source_file ADD COLUMN storage_id TEXT;
ALTER TABLE source_file ADD COLUMN byte_size INTEGER CHECK (byte_size > 0);
ALTER TABLE source_file ADD COLUMN uploaded_by TEXT;
CREATE UNIQUE INDEX idx_source_file_storage ON source_file (storage_id) WHERE storage_id IS NOT NULL;

-- Texto de cada página, para busca e para extrair rascunhos. Página sem texto fica vazia, não inventada.
CREATE TABLE source_page (
    file_sha256 TEXT    NOT NULL REFERENCES source_file (sha256) ON DELETE CASCADE,
    page        INTEGER NOT NULL CHECK (page > 0),
    text        TEXT    NOT NULL,
    PRIMARY KEY (file_sha256, page)
) STRICT;

-- Segredos que a aplicação gera para si (a chave dos arquivos). Ficam aqui porque o banco é cifrado;
-- trocar a chave do banco não obriga a recifrar os arquivos.
CREATE TABLE app_secret (
    id         TEXT NOT NULL PRIMARY KEY,
    value      BLOB NOT NULL,
    created_at TEXT NOT NULL
) STRICT;

-- Autor e revisor sem chave estrangeira: o registro editorial sobrevive à exclusão da conta.
CREATE TABLE content_item (
    id                TEXT    NOT NULL PRIMARY KEY,
    kind              TEXT    NOT NULL CHECK (kind IN ('FICHA_ANATOMICA')),
    concept_id        TEXT    REFERENCES anatomy_concept (id) ON DELETE RESTRICT,
    created_at        TEXT    NOT NULL,
    created_by        TEXT,
    published_version INTEGER,
    archived_at       TEXT,
    UNIQUE (kind, concept_id)
) STRICT;

CREATE TABLE content_version (
    item_id      TEXT    NOT NULL REFERENCES content_item (id) ON DELETE CASCADE,
    number       INTEGER NOT NULL CHECK (number > 0),
    state        TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'EM_REVISAO', 'APROVADO', 'PUBLICADO', 'ARQUIVADO')),
    origin       TEXT    NOT NULL CHECK (origin IN ('MANUAL', 'EXTRACAO')),
    payload      TEXT    NOT NULL CHECK (json_valid(payload)),
    author_id    TEXT,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    submitted_at TEXT,
    reviewer_id  TEXT,
    reviewed_at  TEXT,
    review_note  TEXT,
    published_at TEXT,
    PRIMARY KEY (item_id, number)
) STRICT;

-- No máximo uma versão em trabalho e uma publicada por item.
CREATE UNIQUE INDEX idx_content_version_open ON content_version (item_id)
    WHERE state IN ('RASCUNHO', 'EM_REVISAO', 'APROVADO');
CREATE UNIQUE INDEX idx_content_version_published ON content_version (item_id) WHERE state = 'PUBLICADO';
CREATE INDEX idx_content_version_state ON content_version (state, updated_at);

-- Texto só muda em rascunho. Versão enviada, aprovada ou publicada fica como foi revisada.
CREATE TRIGGER content_version_frozen BEFORE UPDATE OF payload ON content_version
WHEN OLD.state <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;

CREATE TABLE content_reference (
    item_id    TEXT    NOT NULL,
    number     INTEGER NOT NULL,
    field      TEXT    NOT NULL,
    source_id  TEXT    NOT NULL REFERENCES source (id) ON DELETE RESTRICT,
    page_start INTEGER NOT NULL CHECK (page_start > 0),
    page_end   INTEGER NOT NULL,
    PRIMARY KEY (item_id, number, field, source_id, page_start),
    FOREIGN KEY (item_id, number) REFERENCES content_version (item_id, number) ON DELETE CASCADE,
    CHECK (page_end >= page_start)
) STRICT;

CREATE TRIGGER content_reference_frozen_insert BEFORE INSERT ON content_reference
WHEN (SELECT state FROM content_version WHERE item_id = NEW.item_id AND number = NEW.number) <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;

CREATE TRIGGER content_reference_frozen_delete BEFORE DELETE ON content_reference
WHEN (SELECT state FROM content_version WHERE item_id = OLD.item_id AND number = OLD.number) <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;
