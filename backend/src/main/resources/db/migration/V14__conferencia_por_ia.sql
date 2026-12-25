-- Quem conferiu a versão com as fontes: uma pessoa ou uma inteligência artificial (ADR-0017). Quem estuda lê
-- isso no selo. A revisão da IA vem de `content/conferencia-clinica.json`, com `reviewer_id` 'ia'.
ALTER TABLE clinical_review ADD COLUMN method TEXT NOT NULL DEFAULT 'PESSOA' CHECK (method IN ('PESSOA', 'IA'));
