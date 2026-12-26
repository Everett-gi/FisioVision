package br.com.fisiovision.offline

import br.com.fisiovision.identity.CurrentUser
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** O progresso de quem está logado, indo para o aparelho e voltando dele. O conteúdo fica em `OfflineContentController`. */
@RestController
@RequestMapping("/api/v1/offline")
class OfflineController(private val sync: OfflineSync) {
    @GetMapping("/progress")
    fun progress(user: CurrentUser): ProgressCopy = sync.progress(user.id)

    @PostMapping("/sync")
    @ResponseStatus(HttpStatus.OK)
    fun receive(user: CurrentUser, @Valid @RequestBody body: SyncRequest): SyncAnswer {
        val owner = SecurityContextHolder.getContext().authentication?.authorities.orEmpty()
            .any { it.authority == "conteudo:publicar" }
        return sync.receive(user.id, owner, body)
    }
}
