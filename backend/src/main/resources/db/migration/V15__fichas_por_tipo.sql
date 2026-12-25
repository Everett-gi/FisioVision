-- Ficha de todo tipo de estrutura (ADR-0019). O tipo diz que campos a ficha tem; a lista mora no código.
ALTER TABLE content_item ADD COLUMN ficha_type TEXT NOT NULL DEFAULT 'MUSCULO' CHECK (ficha_type IN (
    'MUSCULO', 'NERVO', 'CENTRAL', 'ARTERIA', 'VEIA', 'ORGAO', 'ARTICULACAO', 'OSSO', 'LINFONODO', 'GLANDULA',
    'ENVOLTORIO', 'REGIAO'));

-- Só as estruturas principais viram cartão. As outras ficam para ler.
ALTER TABLE content_item ADD COLUMN makes_cards INTEGER NOT NULL DEFAULT 1 CHECK (makes_cards IN (0, 1));

-- A fonte fala do grupo, e não de cada peça: "discos intervertebrais". Quem lê fica sabendo.
ALTER TABLE content_item ADD COLUMN group_name TEXT CHECK (length(group_name) BETWEEN 1 AND 120);

UPDATE content_item SET ficha_type = 'OSSO' WHERE concept_id LIKE 'skeleton--%';

-- O dia em que a IA comparou esta versão com as fontes. Mudou o texto, a conferência cai.
ALTER TABLE content_version ADD COLUMN ai_checked_on TEXT CHECK (ai_checked_on GLOB '????-??-??');
