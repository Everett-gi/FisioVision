-- Fase 6: vídeos curtos com legenda, transcrição e capítulos (ADR-0010).

-- O vídeo é conteúdo do dono: só vai ao ar com origem, licença ou autorização, arquivo e legenda
-- (ou a marca de que não tem fala). O arquivo fica cifrado no disco, como os PDFs.
CREATE TABLE video (
    id           TEXT    NOT NULL PRIMARY KEY,
    title        TEXT    NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    description  TEXT    CHECK (description IS NULL OR length(description) <= 2000),
    objective    TEXT    CHECK (objective IS NULL OR length(objective) <= 1000),
    taxonomy_id  TEXT    REFERENCES taxonomy_node (id) ON DELETE RESTRICT,
    concept_id   TEXT    REFERENCES anatomy_concept (id) ON DELETE RESTRICT,
    origin       TEXT    CHECK (origin IS NULL OR length(origin) <= 500),
    license      TEXT    CHECK (license IS NULL OR length(license) <= 300),
    source_id    TEXT    REFERENCES source (id) ON DELETE RESTRICT,
    page_start   INTEGER CHECK (page_start > 0),
    page_end     INTEGER,
    storage_id   TEXT,
    mime         TEXT    CHECK (mime IN ('video/mp4', 'video/webm')),
    byte_size    INTEGER CHECK (byte_size > 0),
    duration_ms  INTEGER CHECK (duration_ms > 0),
    no_speech    INTEGER NOT NULL DEFAULT 0 CHECK (no_speech IN (0, 1)),
    state        TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
    created_at   TEXT    NOT NULL,
    created_by   TEXT,
    updated_at   TEXT    NOT NULL,
    published_at TEXT,
    published_by TEXT,
    CHECK ((source_id IS NULL) = (page_start IS NULL)),
    CHECK (page_end IS NULL OR page_end >= page_start),
    CHECK ((storage_id IS NULL) = (mime IS NULL))
) STRICT;

CREATE INDEX idx_video_state ON video (state, published_at);

-- Legenda em WebVTT, uma por idioma. A transcrição pesquisável sai dela.
CREATE TABLE video_track (
    video_id TEXT NOT NULL REFERENCES video (id) ON DELETE CASCADE,
    lang     TEXT NOT NULL CHECK (length(lang) BETWEEN 2 AND 12),
    label    TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 60),
    vtt      TEXT NOT NULL CHECK (vtt LIKE 'WEBVTT%' AND length(vtt) <= 500000),
    PRIMARY KEY (video_id, lang)
) STRICT;

CREATE TABLE video_chapter (
    video_id TEXT    NOT NULL REFERENCES video (id) ON DELETE CASCADE,
    start_ms INTEGER NOT NULL CHECK (start_ms >= 0),
    title    TEXT    NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
    PRIMARY KEY (video_id, start_ms)
) STRICT;

-- De onde a pessoa parou e se marcou como favorito.
CREATE TABLE video_progress (
    user_id     TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    video_id    TEXT    NOT NULL REFERENCES video (id) ON DELETE CASCADE,
    position_ms INTEGER NOT NULL DEFAULT 0 CHECK (position_ms >= 0),
    completed   INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    favorite    INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
    updated_at  TEXT    NOT NULL,
    PRIMARY KEY (user_id, video_id)
) STRICT, WITHOUT ROWID;

-- Anotação ligada a um momento do vídeo. O identificador vem do navegador: reenviar não duplica.
CREATE TABLE video_note (
    id         TEXT    NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
    user_id    TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    video_id   TEXT    NOT NULL REFERENCES video (id) ON DELETE CASCADE,
    at_ms      INTEGER NOT NULL CHECK (at_ms >= 0),
    text       TEXT    NOT NULL CHECK (length(trim(text)) BETWEEN 1 AND 2000),
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL
) STRICT;

CREATE INDEX idx_video_note_user ON video_note (user_id, video_id, at_ms);
