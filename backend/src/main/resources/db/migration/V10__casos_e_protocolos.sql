-- Fase 8: casos clínicos e protocolos de exercícios (ADR-0012).

-- Conteúdo do dono, versionado como a questão e o mapa. O que muda aqui é a revisão: sem ela registrada, a
-- versão não vai ao ar, e quem garante é o banco.
CREATE TABLE clinical_item (
    id                TEXT NOT NULL PRIMARY KEY,
    kind              TEXT NOT NULL CHECK (kind IN ('CASO', 'PROTOCOLO')),
    created_at        TEXT NOT NULL,
    created_by        TEXT,
    published_version INTEGER,
    archived_at       TEXT
) STRICT;

-- Etapas, decisões, fases e exercícios ficam no `payload`, com fonte e página em cada afirmação.
CREATE TABLE clinical_version (
    item_id      TEXT    NOT NULL REFERENCES clinical_item (id) ON DELETE CASCADE,
    number       INTEGER NOT NULL CHECK (number > 0),
    state        TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
    title        TEXT    NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    summary      TEXT    CHECK (summary IS NULL OR length(summary) <= 1000),
    objective    TEXT    CHECK (objective IS NULL OR length(objective) <= 1000),
    taxonomy_id  TEXT    REFERENCES taxonomy_node (id) ON DELETE RESTRICT,
    payload      TEXT    NOT NULL CHECK (json_valid(payload)),
    author_id    TEXT,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    published_at TEXT,
    published_by TEXT,
    PRIMARY KEY (item_id, number)
) STRICT;

CREATE UNIQUE INDEX idx_clinical_version_open ON clinical_version (item_id) WHERE state = 'RASCUNHO';
CREATE UNIQUE INDEX idx_clinical_version_published ON clinical_version (item_id) WHERE state = 'PUBLICADO';

-- Quem conferiu esta versão, quando, e com quais páginas (`sources`: fonte, título e páginas na hora da
-- conferência). Sem chave estrangeira para a conta, como na auditoria: o registro sobrevive à exclusão dela.
CREATE TABLE clinical_review (
    item_id        TEXT    NOT NULL,
    number         INTEGER NOT NULL,
    reviewer_id    TEXT    NOT NULL,
    reviewed_at    TEXT    NOT NULL,
    sources        TEXT    NOT NULL CHECK (json_valid(sources) AND json_array_length(sources) > 0),
    no_real_person INTEGER NOT NULL CHECK (no_real_person IN (0, 1)),
    note           TEXT    CHECK (note IS NULL OR length(note) <= 1000),
    PRIMARY KEY (item_id, number),
    FOREIGN KEY (item_id, number) REFERENCES clinical_version (item_id, number) ON DELETE CASCADE
) STRICT;

CREATE TRIGGER clinical_version_frozen
    BEFORE UPDATE OF title, summary, objective, taxonomy_id, payload ON clinical_version
WHEN OLD.state <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;

-- Mudou o rascunho, a conferência anterior não vale mais.
CREATE TRIGGER clinical_version_edited
    AFTER UPDATE OF title, summary, objective, taxonomy_id, payload ON clinical_version
WHEN OLD.title <> NEW.title OR OLD.summary IS NOT NEW.summary OR OLD.objective IS NOT NEW.objective
    OR OLD.taxonomy_id IS NOT NEW.taxonomy_id OR OLD.payload <> NEW.payload
BEGIN DELETE FROM clinical_review WHERE item_id = NEW.item_id AND number = NEW.number; END;

CREATE TRIGGER clinical_version_starts_as_draft BEFORE INSERT ON clinical_version
WHEN NEW.state <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao nova comeca como rascunho'); END;

CREATE TRIGGER clinical_version_reviewed BEFORE UPDATE OF state ON clinical_version
WHEN NEW.state = 'PUBLICADO'
    AND NOT EXISTS (SELECT 1 FROM clinical_review r WHERE r.item_id = NEW.item_id AND r.number = NEW.number)
BEGIN SELECT RAISE(ABORT, 'Sem revisao registrada nao publica'); END;

-- Depois de publicada, a revisão é registro: não muda nem some.
CREATE TRIGGER clinical_review_frozen_update BEFORE UPDATE ON clinical_review
WHEN (SELECT state FROM clinical_version WHERE item_id = OLD.item_id AND number = OLD.number) <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Revisao publicada nao muda'); END;

CREATE TRIGGER clinical_review_frozen_delete BEFORE DELETE ON clinical_review
WHEN (SELECT state FROM clinical_version WHERE item_id = OLD.item_id AND number = OLD.number) <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Revisao publicada nao muda'); END;

-- Percurso de quem estuda num caso. Prende a versão, como a tentativa de questionário.
CREATE TABLE case_run (
    id          TEXT    NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
    user_id     TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    item_id     TEXT    NOT NULL,
    number      INTEGER NOT NULL,
    started_at  TEXT    NOT NULL,
    finished_at TEXT,
    FOREIGN KEY (item_id, number) REFERENCES clinical_version (item_id, number) ON DELETE RESTRICT
) STRICT;

CREATE INDEX idx_case_run_user ON case_run (user_id, item_id, started_at);

-- Uma linha por etapa vencida. Etapa sem decisão guarda a lista vazia. A resposta fica como foi dada: é o
-- caminho de decisão que a pessoa revê no fim.
CREATE TABLE case_answer (
    run_id      TEXT NOT NULL REFERENCES case_run (id) ON DELETE CASCADE,
    step_id     TEXT NOT NULL,
    choices     TEXT NOT NULL CHECK (json_valid(choices)),
    answered_at TEXT NOT NULL,
    PRIMARY KEY (run_id, step_id)
) STRICT, WITHOUT ROWID;

CREATE TRIGGER case_answer_frozen BEFORE UPDATE ON case_answer
BEGIN SELECT RAISE(ABORT, 'Resposta de caso nao muda'); END;

-- Fase de protocolo que a pessoa marcou como estudada, e em que versão.
CREATE TABLE protocol_progress (
    user_id    TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    item_id    TEXT    NOT NULL REFERENCES clinical_item (id) ON DELETE CASCADE,
    phase_id   TEXT    NOT NULL,
    number     INTEGER NOT NULL,
    studied_at TEXT    NOT NULL,
    PRIMARY KEY (user_id, item_id, phase_id)
) STRICT, WITHOUT ROWID;
