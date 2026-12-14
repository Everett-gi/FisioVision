package br.com.fisiovision.platform.web

import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** Recurso que não existe. Vira 404 com código estável para o frontend. */
class NotFoundException(val code: String, message: String) : RuntimeException(message)

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler
    fun notFound(error: NotFoundException): ProblemDetail =
        ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, error.message).apply {
            title = "Não encontrado"
            setProperty("code", error.code)
        }
}
