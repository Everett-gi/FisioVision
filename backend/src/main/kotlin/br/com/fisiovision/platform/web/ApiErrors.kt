package br.com.fisiovision.platform.web

import br.com.fisiovision.platform.TooManyRequestsException
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** Erro que o usuário pode entender e resolver. `code` é estável, para o frontend; a mensagem é para gente. */
open class ApiException(val status: HttpStatus, val code: String, message: String) : RuntimeException(message)

class NotFoundException(code: String, message: String) : ApiException(HttpStatus.NOT_FOUND, code, message)

class RuleException(code: String, message: String) : ApiException(HttpStatus.UNPROCESSABLE_CONTENT, code, message)

@RestControllerAdvice
class ApiErrors {
    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler
    fun api(error: ApiException): ProblemDetail = problem(error.status, error.code, error.message)

    @ExceptionHandler
    fun tooMany(error: TooManyRequestsException, request: HttpServletRequest): ProblemDetail {
        log.warn("Limite de tentativas atingido: {} {}", request.method, request.requestURI)
        return problem(HttpStatus.TOO_MANY_REQUESTS, "TENTATIVAS_DEMAIS", error.message)
    }

    private fun problem(status: HttpStatus, code: String, message: String?) =
        ProblemDetail.forStatusAndDetail(status, message).apply { setProperty("code", code) }
}
