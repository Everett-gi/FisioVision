-- Tabelas STRICT: o SQLite passa a recusar tipo errado em vez de guardar qualquer coisa.

CREATE TABLE taxonomy_node (
    id         TEXT    NOT NULL PRIMARY KEY,
    parent_id  TEXT    REFERENCES taxonomy_node (id) ON DELETE RESTRICT,
    kind       TEXT    NOT NULL CHECK (kind IN ('REGIAO', 'SUBREGIAO', 'TEMA')),
    name       TEXT    NOT NULL CHECK (length(trim(name)) > 0),
    position   INTEGER NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- Região é sempre raiz; o resto sempre tem pai.
    CHECK ((kind = 'REGIAO') = (parent_id IS NULL))
) STRICT;

CREATE INDEX idx_taxonomy_node_parent ON taxonomy_node (parent_id, position);

-- As quatro regiões são regra do produto (plano mestre, 3.1). O que vem abaixo delas é editável.
INSERT INTO taxonomy_node (id, kind, name, position) VALUES
    ('cabeca-e-pescoco',   'REGIAO', 'Cabeça e pescoço',   1),
    ('tronco',             'REGIAO', 'Tronco',             2),
    ('membros-superiores', 'REGIAO', 'Membros superiores', 3),
    ('membros-inferiores', 'REGIAO', 'Membros inferiores', 4);

CREATE TRIGGER taxonomy_region_no_insert BEFORE INSERT ON taxonomy_node
WHEN NEW.kind = 'REGIAO'
BEGIN SELECT RAISE(ABORT, 'As quatro regioes sao fixas'); END;

CREATE TRIGGER taxonomy_region_no_delete BEFORE DELETE ON taxonomy_node
WHEN OLD.kind = 'REGIAO'
BEGIN SELECT RAISE(ABORT, 'As quatro regioes sao fixas'); END;

CREATE TRIGGER taxonomy_region_no_kind_change BEFORE UPDATE OF kind ON taxonomy_node
WHEN (OLD.kind = 'REGIAO') <> (NEW.kind = 'REGIAO')
BEGIN SELECT RAISE(ABORT, 'As quatro regioes sao fixas'); END;

CREATE TABLE source (
    id             TEXT    NOT NULL PRIMARY KEY,
    type           TEXT    NOT NULL CHECK (type IN ('LIVRO', 'APOSTILA', 'AULA', 'ARTIGO', 'DOCUMENTO', 'MODELO_3D', 'SITE')),
    title          TEXT    NOT NULL CHECK (length(trim(title)) > 0),
    authors        TEXT,
    publisher      TEXT,
    edition        TEXT,
    published_year INTEGER,
    isbn           TEXT,
    doi            TEXT,
    url            TEXT,
    rights         TEXT    NOT NULL CHECK (rights IN ('RESERVADO', 'LICENCA_ABERTA', 'NAO_INFORMADO')),
    license        TEXT,
    editorial_note TEXT,
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (rights <> 'LICENCA_ABERTA' OR license IS NOT NULL)
) STRICT;

-- Uma linha por versão do arquivo: hash novo é versão nova, a antiga continua citável.
CREATE TABLE source_file (
    sha256             TEXT    NOT NULL PRIMARY KEY CHECK (length(sha256) = 64),
    source_id          TEXT    NOT NULL REFERENCES source (id) ON DELETE CASCADE,
    file_name          TEXT    NOT NULL,
    page_count         INTEGER NOT NULL CHECK (page_count > 0),
    pages_without_text INTEGER NOT NULL CHECK (pages_without_text BETWEEN 0 AND page_count),
    registered_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE INDEX idx_source_file_source ON source_file (source_id);

CREATE TABLE anatomy_model (
    id         TEXT    NOT NULL PRIMARY KEY,
    name       TEXT    NOT NULL,
    file_name  TEXT    NOT NULL,
    sha256     TEXT    NOT NULL CHECK (length(sha256) = 64),
    byte_size  INTEGER NOT NULL CHECK (byte_size > 0),
    source_id  TEXT    NOT NULL REFERENCES source (id) ON DELETE RESTRICT,
    position   INTEGER NOT NULL
) STRICT;

-- O conceito ("úmero") é o que se estuda; a estrutura é cada malha dele no modelo.
CREATE TABLE anatomy_concept (
    id             TEXT    NOT NULL PRIMARY KEY,
    name_la        TEXT,
    name_en        TEXT    NOT NULL,
    name_pt        TEXT,
    name_pt_source TEXT    REFERENCES source (id) ON DELETE RESTRICT,
    name_pt_page   INTEGER CHECK (name_pt_page > 0),
    name_pt_state  TEXT    CHECK (name_pt_state IN ('RASCUNHO', 'EM_REVISAO', 'APROVADO', 'PUBLICADO', 'ARQUIVADO')),
    region_id      TEXT    REFERENCES taxonomy_node (id) ON DELETE RESTRICT,
    -- Nome em português só entra com fonte, página e estado editorial.
    CHECK ((name_pt IS NULL) = (name_pt_source IS NULL)
       AND (name_pt IS NULL) = (name_pt_page IS NULL)
       AND (name_pt IS NULL) = (name_pt_state IS NULL))
) STRICT;

CREATE INDEX idx_anatomy_concept_region ON anatomy_concept (region_id);

CREATE TABLE anatomy_structure (
    id         TEXT NOT NULL PRIMARY KEY,
    concept_id TEXT NOT NULL REFERENCES anatomy_concept (id) ON DELETE CASCADE,
    model_id   TEXT NOT NULL REFERENCES anatomy_model (id) ON DELETE CASCADE,
    node_name  TEXT NOT NULL,
    side       TEXT NOT NULL CHECK (side IN ('ESQUERDO', 'DIREITO', 'MEDIANO')),
    UNIQUE (model_id, node_name)
) STRICT;

CREATE INDEX idx_anatomy_structure_concept ON anatomy_structure (concept_id);
