-- Fase 4: cartões e revisão espaçada (ADR-0005).

-- O cartão nasce de um campo de uma ficha publicada. A pergunta é um modelo fixo no código; a resposta
-- é o texto publicado da ficha, com a fonte e a página dela. Nenhum texto acadêmico é copiado para cá:
-- corrigir a ficha corrige o cartão.
CREATE TABLE flashcard (
    id               TEXT    NOT NULL PRIMARY KEY,
    item_id          TEXT    NOT NULL REFERENCES content_item (id) ON DELETE RESTRICT,
    field            TEXT    NOT NULL CHECK (field IN ('origem', 'insercao', 'acao', 'inervacao')),
    state            TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
    -- Sobe quando quem publica a ficha marca a edição como mudança de conteúdo: o cartão volta a ser novo
    -- para todos, e o histórico antigo fica guardado.
    content_revision INTEGER NOT NULL DEFAULT 1 CHECK (content_revision > 0),
    created_at       TEXT    NOT NULL,
    created_by       TEXT,
    updated_at       TEXT    NOT NULL,
    published_at     TEXT,
    published_by     TEXT,
    UNIQUE (item_id, field)
) STRICT;

CREATE INDEX idx_flashcard_state ON flashcard (state);

-- Configuração do agendador. Cada revisão aponta para a linha que a calculou; linha usada não muda.
-- Trocar parâmetros é inserir uma linha nova e ativá-la.
CREATE TABLE srs_parameters (
    id         TEXT    NOT NULL PRIMARY KEY,
    algorithm  TEXT    NOT NULL,
    config     TEXT    NOT NULL CHECK (json_valid(config)),
    active     INTEGER NOT NULL CHECK (active IN (0, 1)),
    created_at TEXT    NOT NULL
) STRICT;

CREATE UNIQUE INDEX idx_srs_parameters_active ON srs_parameters (active) WHERE active = 1;

CREATE TRIGGER srs_parameters_frozen BEFORE UPDATE OF algorithm, config ON srs_parameters
BEGIN SELECT RAISE(ABORT, 'Parametros usados nao mudam'); END;

-- Padrões da implementação de referência (py-fsrs 6.3.4).
INSERT INTO srs_parameters (id, algorithm, config, active, created_at) VALUES (
    'fsrs6-padrao-2026-12', 'FSRS-6',
    '{"parameters":[0.212,1.2931,2.3065,8.2956,6.4133,0.8334,3.0194,0.001,1.8722,0.1666,0.796,1.4835,0.0614,0.2629,1.6483,0.6014,1.8729,0.5425,0.0912,0.0658,0.1542],"desiredRetention":0.9,"learningStepsSeconds":[60,600],"relearningStepsSeconds":[600],"maximumInterval":36500,"fuzz":true}',
    1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);

-- Uma linha por resposta, nunca alterada. O identificador vem do navegador: o mesmo envio repetido
-- encontra a linha e não conta de novo. `ordinal` é a posição da resposta desde o último recomeço do
-- cartão; duas abas respondendo juntas não gravam a mesma posição.
CREATE TABLE card_review (
    id               TEXT    NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
    user_id          TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    card_id          TEXT    NOT NULL REFERENCES flashcard (id) ON DELETE RESTRICT,
    session_id       TEXT    NOT NULL CHECK (length(session_id) BETWEEN 8 AND 64),
    content_revision INTEGER NOT NULL,
    ordinal          INTEGER NOT NULL CHECK (ordinal > 0),
    rating           INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
    reviewed_at      TEXT    NOT NULL,
    -- Dia de estudo no fuso do aluno, virando às 4h.
    study_day        TEXT    NOT NULL,
    duration_ms      INTEGER CHECK (duration_ms BETWEEN 0 AND 600000),
    parameters_id    TEXT    NOT NULL REFERENCES srs_parameters (id) ON DELETE RESTRICT,
    draw             REAL    NOT NULL CHECK (draw >= 0 AND draw < 1),
    retrievability   REAL,
    phase_before     TEXT    NOT NULL CHECK (phase_before IN ('NOVO', 'APRENDENDO', 'REVISAO', 'REAPRENDENDO')),
    phase_after      TEXT    NOT NULL CHECK (phase_after IN ('APRENDENDO', 'REVISAO', 'REAPRENDENDO')),
    step_after       INTEGER,
    stability_after  REAL    NOT NULL,
    difficulty_after REAL    NOT NULL,
    due_after        TEXT    NOT NULL,
    UNIQUE (user_id, card_id, content_revision, ordinal)
) STRICT;

CREATE INDEX idx_card_review_day ON card_review (user_id, study_day);
CREATE INDEX idx_card_review_card ON card_review (user_id, card_id, content_revision, ordinal);
CREATE INDEX idx_card_review_session ON card_review (user_id, session_id);

CREATE TRIGGER card_review_frozen BEFORE UPDATE ON card_review
BEGIN SELECT RAISE(ABORT, 'Revisao registrada nao muda'); END;

-- Estado atual de cada cartão para cada aluno. Resumo do histórico: pode ser recalculado de card_review.
CREATE TABLE card_progress (
    user_id          TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    card_id          TEXT    NOT NULL REFERENCES flashcard (id) ON DELETE RESTRICT,
    content_revision INTEGER NOT NULL,
    reviews          INTEGER NOT NULL CHECK (reviews > 0),
    lapses           INTEGER NOT NULL CHECK (lapses >= 0),
    phase            TEXT    NOT NULL CHECK (phase IN ('APRENDENDO', 'REVISAO', 'REAPRENDENDO')),
    step             INTEGER,
    stability        REAL    NOT NULL CHECK (stability > 0),
    difficulty       REAL    NOT NULL CHECK (difficulty BETWEEN 1 AND 10),
    due_at           TEXT    NOT NULL,
    last_review_at   TEXT    NOT NULL,
    PRIMARY KEY (user_id, card_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_card_progress_due ON card_progress (user_id, due_at);

CREATE TABLE study_settings (
    user_id         TEXT    NOT NULL PRIMARY KEY REFERENCES user_account (id) ON DELETE CASCADE,
    new_per_day     INTEGER NOT NULL CHECK (new_per_day BETWEEN 0 AND 200),
    reviews_per_day INTEGER NOT NULL CHECK (reviews_per_day BETWEEN 10 AND 2000),
    updated_at      TEXT    NOT NULL
) STRICT;
