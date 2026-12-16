-- Fase 6: leitura dos PDFs no app e marcações de cada pessoa (ADR-0010).

-- O PDF só abre para quem estuda quando o dono libera a leitura e diz por que pode (licença aberta,
-- autorização de quem tem o direito). Fechada é o padrão: material de terceiro não é servido sem isso.
ALTER TABLE source ADD COLUMN reading TEXT NOT NULL DEFAULT 'FECHADA' CHECK (reading IN ('FECHADA', 'LIBERADA'));
ALTER TABLE source ADD COLUMN reading_basis TEXT;
ALTER TABLE source ADD COLUMN reading_changed_at TEXT;
ALTER TABLE source ADD COLUMN reading_changed_by TEXT;

CREATE TRIGGER source_reading_needs_basis BEFORE UPDATE OF reading, reading_basis ON source
WHEN NEW.reading = 'LIBERADA' AND (NEW.reading_basis IS NULL OR length(trim(NEW.reading_basis)) = 0)
BEGIN SELECT RAISE(ABORT, 'Leitura liberada precisa de motivo'); END;

-- Destaque de trecho ou marcador de página, de uma pessoa, num arquivo. O trecho é guardado pelo texto
-- (citação, um pouco antes e um pouco depois) e pela posição no texto da página: a tela redesenha o
-- destaque em qualquer largura. O identificador vem do navegador: reenviar não duplica.
CREATE TABLE pdf_mark (
    id           TEXT    NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
    user_id      TEXT    NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    file_sha256  TEXT    NOT NULL REFERENCES source_file (sha256) ON DELETE CASCADE,
    page         INTEGER NOT NULL CHECK (page > 0),
    kind         TEXT    NOT NULL CHECK (kind IN ('DESTAQUE', 'MARCADOR')),
    color        TEXT    CHECK (color IN ('AMARELO', 'VERDE', 'AZUL', 'ROSA')),
    quote        TEXT    CHECK (quote IS NULL OR length(quote) BETWEEN 1 AND 2000),
    prefix       TEXT    CHECK (prefix IS NULL OR length(prefix) <= 64),
    suffix       TEXT    CHECK (suffix IS NULL OR length(suffix) <= 64),
    start_offset INTEGER CHECK (start_offset >= 0),
    end_offset   INTEGER,
    note         TEXT    CHECK (note IS NULL OR length(note) <= 2000),
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    CHECK (kind = 'MARCADOR' OR (quote IS NOT NULL AND color IS NOT NULL AND start_offset IS NOT NULL
                                 AND end_offset > start_offset)),
    CHECK (kind = 'DESTAQUE' OR (quote IS NULL AND start_offset IS NULL))
) STRICT;

CREATE INDEX idx_pdf_mark_user_file ON pdf_mark (user_id, file_sha256, page);
