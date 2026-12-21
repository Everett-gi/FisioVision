package br.com.fisiovision.clinical

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/**
 * Casos clínicos e protocolos para quem estuda: o percurso de decisões em cada caso e as fases de protocolo
 * já estudadas. O conteúdo vem da `ClinicalShelf`, só publicado e com revisão registrada.
 */
@PackageInfo
@ApplicationModule(allowedDependencies = ["platform", "platform :: *", "identity", "content"])
class ClinicalModule
