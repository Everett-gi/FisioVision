-- Fase 5: banco de questões, simulados e tentativas (ADR-0009).

-- A questão é conteúdo como a ficha: o dono escreve (ou gera da ficha publicada), cita fonte e página e
-- publica. Questão gerada guarda de que estrutura e campo veio; uma por par.
CREATE TABLE question (
    id                TEXT NOT NULL PRIMARY KEY,
    origin            TEXT NOT NULL CHECK (origin IN ('MANUAL', 'FICHA')),
    concept_id        TEXT REFERENCES anatomy_concept (id) ON DELETE RESTRICT,
    field             TEXT CHECK (field IN ('origem', 'insercao', 'acao', 'inervacao')),
    created_at        TEXT NOT NULL,
    created_by        TEXT,
    published_version INTEGER,
    archived_at       TEXT,
    CHECK ((origin = 'FICHA') = (field IS NOT NULL)),
    CHECK (origin = 'MANUAL' OR concept_id IS NOT NULL)
) STRICT;

CREATE UNIQUE INDEX idx_question_from_ficha ON question (concept_id, field) WHERE origin = 'FICHA';

-- Uma linha por versão. O texto e o gabarito ficam no `payload`; versão fora de rascunho não muda, e a
-- tentativa aponta para a versão que mostrou.
CREATE TABLE question_version (
    question_id  TEXT    NOT NULL REFERENCES question (id) ON DELETE CASCADE,
    number       INTEGER NOT NULL CHECK (number > 0),
    state        TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
    type         TEXT    NOT NULL CHECK (type IN ('ESCOLHA_UNICA', 'ESCOLHA_MULTIPLA', 'VERDADEIRO_FALSO',
                                                  'ORDENACAO', 'ASSOCIACAO', 'RESPOSTA_CURTA')),
    payload      TEXT    NOT NULL CHECK (json_valid(payload)),
    concept_id   TEXT    REFERENCES anatomy_concept (id) ON DELETE RESTRICT,
    taxonomy_id  TEXT    REFERENCES taxonomy_node (id) ON DELETE RESTRICT,
    difficulty   TEXT    CHECK (difficulty IN ('FACIL', 'MEDIA', 'DIFICIL')),
    author_id    TEXT,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    published_at TEXT,
    published_by TEXT,
    PRIMARY KEY (question_id, number)
) STRICT;

CREATE UNIQUE INDEX idx_question_version_open ON question_version (question_id) WHERE state = 'RASCUNHO';
CREATE UNIQUE INDEX idx_question_version_published ON question_version (question_id) WHERE state = 'PUBLICADO';
CREATE INDEX idx_question_version_state ON question_version (state, updated_at);

CREATE TRIGGER question_version_frozen BEFORE UPDATE OF type, payload, concept_id, taxonomy_id, difficulty
    ON question_version
WHEN OLD.state <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;

CREATE TABLE question_reference (
    question_id TEXT    NOT NULL,
    number      INTEGER NOT NULL,
    source_id   TEXT    NOT NULL REFERENCES source (id) ON DELETE RESTRICT,
    page_start  INTEGER NOT NULL CHECK (page_start > 0),
    page_end    INTEGER NOT NULL,
    PRIMARY KEY (question_id, number, source_id, page_start),
    FOREIGN KEY (question_id, number) REFERENCES question_version (question_id, number) ON DELETE CASCADE,
    CHECK (page_end >= page_start)
) STRICT;

CREATE TRIGGER question_reference_frozen_insert BEFORE INSERT ON question_reference
WHEN (SELECT state FROM question_version WHERE question_id = NEW.question_id AND number = NEW.number) <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;

CREATE TRIGGER question_reference_frozen_delete BEFORE DELETE ON question_reference
WHEN (SELECT state FROM question_version WHERE question_id = OLD.question_id AND number = OLD.number) <> 'RASCUNHO'
BEGIN SELECT RAISE(ABORT, 'Versao fora de rascunho nao muda'); END;

-- Simulado montado pelo dono: lista fixa de questões, sempre em modo prova.
CREATE TABLE quiz (
    id             TEXT    NOT NULL PRIMARY KEY,
    title          TEXT    NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    description    TEXT    CHECK (description IS NULL OR length(description) <= 1000),
    time_limit_min INTEGER CHECK (time_limit_min BETWEEN 1 AND 600),
    state          TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
    created_at     TEXT    NOT NULL,
    created_by     TEXT,
    updated_at     TEXT    NOT NULL,
    published_at   TEXT,
    published_by   TEXT
) STRICT;

CREATE TABLE quiz_question (
    quiz_id     TEXT    NOT NULL REFERENCES quiz (id) ON DELETE CASCADE,
    position    INTEGER NOT NULL CHECK (position > 0),
    question_id TEXT    NOT NULL REFERENCES question (id) ON DELETE RESTRICT,
    PRIMARY KEY (quiz_id, position),
    UNIQUE (quiz_id, question_id)
) STRICT;

-- Tentativa de quem estuda. O identificador vem do navegador: repetir o início não cria outra.
CREATE TABLE quiz_attempt (
    id            TEXT    NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
    user_id       TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    quiz_id       TEXT    REFERENCES quiz (id) ON DELETE RESTRICT,
    title         TEXT    NOT NULL,
    mode          TEXT    NOT NULL CHECK (mode IN ('ESTUDO', 'PROVA')),
    filters       TEXT    CHECK (filters IS NULL OR json_valid(filters)),
    started_at    TEXT    NOT NULL,
    deadline_at   TEXT,
    finished_at   TEXT,
    finish_reason TEXT    CHECK (finish_reason IN ('ALUNO', 'TEMPO')),
    correct       INTEGER CHECK (correct >= 0),
    total         INTEGER NOT NULL CHECK (total > 0),
    CHECK ((finished_at IS NULL) = (correct IS NULL)),
    CHECK ((finished_at IS NULL) = (finish_reason IS NULL))
) STRICT;

CREATE INDEX idx_quiz_attempt_user ON quiz_attempt (user_id, started_at);

-- Finalizada, a tentativa não muda mais: finalizar de novo não mexe na nota.
CREATE TRIGGER quiz_attempt_frozen BEFORE UPDATE ON quiz_attempt
WHEN OLD.finished_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'Tentativa finalizada nao muda'); END;

-- Cada questão da tentativa aponta para a versão mostrada; a correção usa o gabarito dessa versão.
-- `layout` é a ordem das alternativas que esta pessoa viu.
CREATE TABLE attempt_question (
    attempt_id  TEXT    NOT NULL REFERENCES quiz_attempt (id) ON DELETE CASCADE,
    position    INTEGER NOT NULL CHECK (position > 0),
    question_id TEXT    NOT NULL,
    number      INTEGER NOT NULL,
    layout      TEXT    NOT NULL CHECK (json_valid(layout)),
    answer      TEXT    CHECK (answer IS NULL OR json_valid(answer)),
    answered_at TEXT,
    correct     INTEGER CHECK (correct IN (0, 1)),
    PRIMARY KEY (attempt_id, position),
    UNIQUE (attempt_id, question_id),
    FOREIGN KEY (question_id, number) REFERENCES question_version (question_id, number) ON DELETE RESTRICT,
    CHECK ((answer IS NULL) = (answered_at IS NULL))
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_attempt_question_question ON attempt_question (question_id);

CREATE TRIGGER attempt_question_frozen BEFORE UPDATE ON attempt_question
WHEN (SELECT finished_at FROM quiz_attempt WHERE id = OLD.attempt_id) IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'Tentativa finalizada nao muda'); END;
