package br.com.fisiovision.anatomy

import br.com.fisiovision.platform.web.NotFoundException
import org.springframework.core.io.FileSystemResource
import org.springframework.core.io.Resource
import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Duration

@RestController
@RequestMapping("/api/v1/anatomy")
class AnatomyController(private val queries: AnatomyQueries) {
    @GetMapping("/catalog")
    fun catalog(): AnatomyCatalogView = queries.catalog()

    /** A versão na URL muda quando o arquivo muda, então o navegador pode guardar para sempre. */
    @GetMapping("/models/{id}/{version}.glb", produces = ["model/gltf-binary"])
    fun model(@PathVariable id: String, @PathVariable version: String): ResponseEntity<Resource> {
        val file = queries.modelFile(id, version)
            ?: throw NotFoundException("MODELO_INDISPONIVEL", "O arquivo deste modelo 3D não está no servidor.")
        return ResponseEntity.ok()
            .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
            .contentType(MediaType.parseMediaType("model/gltf-binary"))
            .body(FileSystemResource(file))
    }
}
