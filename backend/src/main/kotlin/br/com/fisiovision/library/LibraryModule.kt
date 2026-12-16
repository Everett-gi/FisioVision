package br.com.fisiovision.library

import org.springframework.modulith.ApplicationModule
import org.springframework.modulith.PackageInfo

/**
 * Leitura dos PDFs do acervo no app e as marcações de cada pessoa. O que pode ser lido vem do conteúdo
 * (`Shelf`): quem estuda só vê fonte com leitura liberada pelo dono.
 */
@PackageInfo
@ApplicationModule(allowedDependencies = ["platform", "platform :: *", "identity", "content"])
class LibraryModule
