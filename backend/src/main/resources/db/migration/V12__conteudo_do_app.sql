-- Fase 10: o que já entrou de `content/` (fichas, questões e o que vier depois). Cada item entra uma vez.
-- A linha fica mesmo que o dono descarte o rascunho: é ela que impede o item de voltar na próxima subida.
CREATE TABLE shipped_draft (
    kind        TEXT NOT NULL,
    id          TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    PRIMARY KEY (kind, id)
) STRICT;
