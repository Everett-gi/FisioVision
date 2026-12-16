package br.com.fisiovision.assessment

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/**
 * Questionários e simulados de quem estuda: tentativas, respostas, correção e desempenho. As questões vêm
 * do banco do conteúdo, só as publicadas; a correção usa o gabarito da versão que a tentativa mostrou.
 */
@PackageInfo
@ApplicationModule(allowedDependencies = ["platform", "platform :: *", "identity", "content"])
class AssessmentModule
