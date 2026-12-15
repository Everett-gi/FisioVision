-- Decisão de 15/12/2026: não há professor nem revisor. Quem estuda é aluno; o dono do app (ADMIN)
-- cadastra as fontes, confere o que foi extraído e publica.

-- Ninguém perde acesso ao que estuda: quem tinha só um desses papéis passa a ser aluno.
INSERT OR IGNORE INTO user_role (user_id, role_id)
SELECT user_id, 'ALUNO' FROM user_role WHERE role_id IN ('PROFESSOR', 'REVISOR');
DELETE FROM user_role WHERE role_id IN ('PROFESSOR', 'REVISOR');
DELETE FROM role WHERE id IN ('PROFESSOR', 'REVISOR');

-- Sem turma, não há desempenho de turma para ver.
DELETE FROM permission WHERE id = 'desempenho:ver-turma';

-- Sem revisão por outra pessoa: o que estava em revisão ou aprovado volta a rascunho, para o dono conferir.
UPDATE content_version SET state = 'RASCUNHO' WHERE state IN ('EM_REVISAO', 'APROVADO');
