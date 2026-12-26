package br.com.fisiovision.offline

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/**
 * O app sem internet (ADR-0021): entrega a cada pessoa a cópia do progresso dela e recebe depois o que foi feito sem
 * conexão. As regras de cada assunto continuam no módulo dele; aqui só se acerta o relógio e se junta tudo.
 */
@PackageInfo
@ApplicationModule(
    allowedDependencies = [
        "platform", "platform :: *", "identity", "content", "study", "study :: fsrs", "assessment", "clinical",
        "library",
    ],
)
class OfflineModule
