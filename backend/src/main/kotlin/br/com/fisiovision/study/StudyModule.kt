package br.com.fisiovision.study

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/**
 * Revisão espaçada: o progresso de cada pessoa em cada cartão, o histórico de respostas e as estatísticas.
 * Os cartões vêm do conteúdo, só os publicados; o agendador (FSRS) fica em `fsrs`, sem Spring nem banco.
 */
@PackageInfo
@ApplicationModule(allowedDependencies = ["platform", "platform :: *", "identity", "content"])
class StudyModule
