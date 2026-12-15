CREATE TABLE user_account (
    id                TEXT NOT NULL PRIMARY KEY,
    email             TEXT NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND email LIKE '%_@_%'),
    email_verified_at TEXT,
    -- Nulo em conta que só entra por provedor externo.
    password_hash     TEXT CHECK (password_hash LIKE '$argon2id$%'),
    display_name      TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 80),
    timezone          TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    status            TEXT NOT NULL DEFAULT 'ATIVA' CHECK (status IN ('ATIVA', 'BLOQUEADA')),
    created_at        TEXT NOT NULL
) STRICT;

CREATE TABLE role (
    id          TEXT NOT NULL PRIMARY KEY,
    description TEXT NOT NULL
) STRICT;

CREATE TABLE permission (
    id          TEXT NOT NULL PRIMARY KEY,
    description TEXT NOT NULL
) STRICT;

CREATE TABLE role_permission (
    role_id       TEXT NOT NULL REFERENCES role (id) ON DELETE CASCADE,
    permission_id TEXT NOT NULL REFERENCES permission (id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE user_role (
    user_id TEXT NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    role_id TEXT NOT NULL REFERENCES role (id) ON DELETE RESTRICT,
    PRIMARY KEY (user_id, role_id)
) STRICT, WITHOUT ROWID;

INSERT INTO role (id, description) VALUES
    ('ALUNO',     'Estuda e acompanha o próprio desempenho'),
    ('PROFESSOR', 'Cria conteúdo e questionários'),
    ('REVISOR',   'Revisa e publica conteúdo'),
    ('ADMIN',     'Gerencia usuários, papéis e auditoria');

INSERT INTO permission (id, description) VALUES
    ('conteudo:ler-rascunho', 'Ver conteúdo ainda não publicado'),
    ('conteudo:criar',        'Criar e editar conteúdo'),
    ('conteudo:revisar',      'Aprovar ou devolver conteúdo'),
    ('conteudo:publicar',     'Publicar e arquivar conteúdo'),
    ('questionario:criar',    'Criar questões e questionários'),
    ('desempenho:ver-turma',  'Ver desempenho de alunos das próprias turmas'),
    ('usuario:gerenciar',     'Ver usuários, trocar papéis e bloquear contas'),
    ('auditoria:ler',         'Consultar a trilha de auditoria');

-- ALUNO não tem linha aqui: o que é do próprio usuário não depende de permissão, depende de dono.
INSERT INTO role_permission (role_id, permission_id) VALUES
    ('PROFESSOR', 'conteudo:ler-rascunho'),
    ('PROFESSOR', 'conteudo:criar'),
    ('PROFESSOR', 'questionario:criar'),
    ('PROFESSOR', 'desempenho:ver-turma'),
    ('REVISOR',   'conteudo:ler-rascunho'),
    ('REVISOR',   'conteudo:revisar'),
    ('REVISOR',   'conteudo:publicar'),
    ('ADMIN',     'conteudo:ler-rascunho'),
    ('ADMIN',     'conteudo:criar'),
    ('ADMIN',     'conteudo:revisar'),
    ('ADMIN',     'conteudo:publicar'),
    ('ADMIN',     'questionario:criar'),
    ('ADMIN',     'usuario:gerenciar'),
    ('ADMIN',     'auditoria:ler');

CREATE TABLE external_login (
    provider  TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
    subject   TEXT NOT NULL,
    user_id   TEXT NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    linked_at TEXT NOT NULL,
    PRIMARY KEY (provider, subject),
    UNIQUE (user_id, provider)
) STRICT, WITHOUT ROWID;

-- Uma sessão por aparelho. Guarda o tipo de aparelho, nunca o IP.
CREATE TABLE user_session (
    id           TEXT NOT NULL PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    device       TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    last_used_at TEXT NOT NULL,
    expires_at   TEXT NOT NULL,
    revoked_at   TEXT
) STRICT;

CREATE INDEX idx_user_session_user ON user_session (user_id);

-- Só o hash. Token usado fica registrado: se voltar, alguém o copiou.
CREATE TABLE refresh_token (
    token_hash TEXT NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),
    session_id TEXT NOT NULL REFERENCES user_session (id) ON DELETE CASCADE,
    issued_at  TEXT NOT NULL,
    used_at    TEXT
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_refresh_token_session ON refresh_token (session_id);

-- Links de uso único enviados por e-mail.
CREATE TABLE account_token (
    token_hash TEXT NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),
    user_id    TEXT NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    purpose    TEXT NOT NULL CHECK (purpose IN ('CONFIRMAR_EMAIL', 'REDEFINIR_SENHA', 'TROCAR_EMAIL')),
    new_email  TEXT,
    expires_at TEXT NOT NULL,
    CHECK ((purpose = 'TROCAR_EMAIL') = (new_email IS NOT NULL))
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_account_token_user ON account_token (user_id);

-- Prova de que a pessoa viu o aviso de privacidade, e qual versão dele.
CREATE TABLE privacy_acknowledgement (
    user_id         TEXT NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    notice_version  TEXT NOT NULL,
    acknowledged_at TEXT NOT NULL,
    PRIMARY KEY (user_id, notice_version)
) STRICT, WITHOUT ROWID;

-- Sem chave estrangeira de propósito: o registro sobrevive à exclusão da conta,
-- e o identificador sozinho deixa de apontar para alguém.
CREATE TABLE audit_event (
    id          INTEGER PRIMARY KEY,
    occurred_at TEXT NOT NULL,
    actor_id    TEXT,
    action      TEXT NOT NULL,
    target_id   TEXT,
    outcome     TEXT NOT NULL CHECK (outcome IN ('OK', 'NEGADO')),
    detail      TEXT
) STRICT;

CREATE INDEX idx_audit_event_actor ON audit_event (actor_id, id);

CREATE TRIGGER audit_event_no_update BEFORE UPDATE ON audit_event
BEGIN SELECT RAISE(ABORT, 'Auditoria nao se altera'); END;

-- Só sai o que passou do prazo de retenção (1 ano).
CREATE TRIGGER audit_event_no_early_delete BEFORE DELETE ON audit_event
WHEN OLD.occurred_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-365 days')
BEGIN SELECT RAISE(ABORT, 'Auditoria dentro do prazo de retencao'); END;
