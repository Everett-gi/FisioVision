-- Plano de estudo de cada conta (ADR-0014). Sem linha, a conta está no plano grátis. A linha só existe
-- enquanto alguém tem ou teve plano pago; depois de `paid_until`, a conta volta a ser grátis sozinha.
CREATE TABLE user_plan (
    user_id    TEXT NOT NULL PRIMARY KEY REFERENCES user_account (id) ON DELETE CASCADE,
    plan       TEXT NOT NULL CHECK (plan IN ('PAGO')),
    paid_until TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    -- Quem mudou: identificador, como na auditoria. Sem chave estrangeira, para sobreviver à exclusão dessa conta.
    updated_by TEXT
) STRICT;
