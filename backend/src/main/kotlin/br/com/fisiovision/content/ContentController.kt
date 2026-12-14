package br.com.fisiovision.content

import br.com.fisiovision.platform.web.NotFoundException
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/v1")
class ContentController(private val queries: ContentQueries) {
    @GetMapping("/regions")
    fun regions(): List<TaxonomyNodeView> = queries.regions()

    @GetMapping("/sources")
    fun sources(): List<SourceView> = queries.sources()

    @GetMapping("/sources/{id}")
    fun source(@PathVariable id: String): SourceView =
        queries.source(id) ?: throw NotFoundException("FONTE_NAO_ENCONTRADA", "Esta fonte não existe no acervo.")
}
