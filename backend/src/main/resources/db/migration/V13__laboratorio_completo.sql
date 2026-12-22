-- Laboratório com todos os sistemas. Tudo aqui vem inteiro de content/anatomia/catalogo.json a cada subida.

CREATE TABLE anatomy_landmark (
    id          TEXT    NOT NULL PRIMARY KEY,
    concept_id  TEXT    NOT NULL REFERENCES anatomy_concept (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL CHECK (length(trim(name)) > 0),
    name_source TEXT    NOT NULL REFERENCES source (id) ON DELETE RESTRICT,
    name_page   INTEGER NOT NULL CHECK (name_page > 0),
    position    INTEGER NOT NULL,
    -- Ponto no modelo 3D e a direção de onde se vê. Sem os dois, o modelo não marca este acidente.
    x           REAL,
    y           REAL,
    z           REAL,
    view_x      REAL,
    view_y      REAL,
    view_z      REAL,
    CHECK ((x IS NULL) = (y IS NULL) AND (x IS NULL) = (z IS NULL)
       AND (x IS NULL) = (view_x IS NULL) AND (x IS NULL) = (view_y IS NULL) AND (x IS NULL) = (view_z IS NULL))
) STRICT;

CREATE INDEX idx_anatomy_landmark_concept ON anatomy_landmark (concept_id, position);

-- Só ajuda a achar ("ligamento colateral medial do joelho" para o tibial). O nome que a tela mostra é o citado.
CREATE TABLE anatomy_other_name (
    concept_id TEXT NOT NULL REFERENCES anatomy_concept (id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (length(trim(name)) > 0),
    PRIMARY KEY (concept_id, name)
) STRICT;

-- Partes do corpo do estudo por região, da principal para as outras. As quatro regiões do app continuam em region_id.
CREATE TABLE anatomy_concept_area (
    concept_id TEXT    NOT NULL REFERENCES anatomy_concept (id) ON DELETE CASCADE,
    area       TEXT    NOT NULL CHECK (area IN ('cabeca', 'pescoco', 'torax', 'dorso', 'abdome', 'pelve',
                                                'membro-superior', 'membro-inferior')),
    position   INTEGER NOT NULL,
    PRIMARY KEY (concept_id, area)
) STRICT;

-- Onde um músculo se prende num osso, pela área pintada no modelo. A área tem o mesmo id do nó no arquivo de fixações.
CREATE TABLE anatomy_attachment (
    id        TEXT NOT NULL,
    muscle_id TEXT NOT NULL REFERENCES anatomy_concept (id) ON DELETE CASCADE,
    bone_id   TEXT NOT NULL REFERENCES anatomy_concept (id) ON DELETE CASCADE,
    side      TEXT NOT NULL CHECK (side IN ('ESQUERDO', 'DIREITO', 'MEDIANO')),
    x         REAL NOT NULL,
    y         REAL NOT NULL,
    z         REAL NOT NULL,
    PRIMARY KEY (id, muscle_id)
) STRICT;

CREATE INDEX idx_anatomy_attachment_muscle ON anatomy_attachment (muscle_id);
CREATE INDEX idx_anatomy_attachment_bone ON anatomy_attachment (bone_id);

-- De onde vem a peça, quando não é da fonte do modelo inteiro.
ALTER TABLE anatomy_concept ADD COLUMN model_source TEXT REFERENCES source (id) ON DELETE RESTRICT;

-- Versão com menos triângulos, para celular e computador fraco.
ALTER TABLE anatomy_model ADD COLUMN light_file_name TEXT;
ALTER TABLE anatomy_model ADD COLUMN light_sha256 TEXT;
ALTER TABLE anatomy_model ADD COLUMN light_byte_size INTEGER;
