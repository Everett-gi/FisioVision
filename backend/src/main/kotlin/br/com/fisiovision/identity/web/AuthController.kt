package br.com.fisiovision.identity.web

import br.com.fisiovision.identity.IdentityProperties
import br.com.fisiovision.identity.account.AccountService
import br.com.fisiovision.identity.privacy.NoticeView
import br.com.fisiovision.identity.privacy.PrivacyNotice
import br.com.fisiovision.identity.session.RefreshResult
import br.com.fisiovision.identity.session.Sessions
import br.com.fisiovision.identity.session.TokenPair
import br.com.fisiovision.platform.web.ApiException
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class AuthOptions(val registrationOpen: Boolean, val providers: List<String>)

data class RegisterRequest(
    @field:NotBlank @field:Size(max = 80) val name: String,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:Size(max = 200) val password: String,
    @field:NotBlank val noticeVersion: String,
)

data class LoginRequest(
    @field:NotBlank @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 200) val password: String,
)

data class ConfirmEmailRequest(
    @field:NotBlank @field:Size(max = 100) val token: String,
    @field:NotBlank @field:Size(max = 200) val password: String,
)

data class EmailRequest(@field:NotBlank @field:Email @field:Size(max = 254) val email: String)

data class ResetPasswordRequest(
    @field:NotBlank @field:Size(max = 100) val token: String,
    @field:Size(max = 200) val password: String,
)

data class TokenRequest(@field:NotBlank @field:Size(max = 100) val token: String)

@RestController
@RequestMapping("/api/v1/auth")
class AuthController(
    private val accounts: AccountService,
    private val sessions: Sessions,
    private val notice: PrivacyNotice,
    private val properties: IdentityProperties,
) {
    @GetMapping("/options")
    fun options() = AuthOptions(
        accounts.registrationOpen,
        listOfNotNull(
            "google".takeIf {
                properties.google.configured
            },
        ),
    )

    @GetMapping("/privacy-notice")
    fun privacyNotice(): NoticeView = notice.current

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun register(@Valid @RequestBody body: RegisterRequest, request: HttpServletRequest) =
        accounts.register(body.name, body.email, body.password, body.noticeVersion, request.remoteAddr)

    @PostMapping("/confirm-email")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun confirmEmail(
        @Valid @RequestBody body: ConfirmEmailRequest,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val tokens = accounts.confirmEmail(body.token, body.password, deviceOf(request), request.remoteAddr)
        replaceSession(request, response, tokens)
    }

    @PostMapping("/login")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun login(@Valid @RequestBody body: LoginRequest, request: HttpServletRequest, response: HttpServletResponse) =
        replaceSession(
            request,
            response,
            accounts.login(body.email, body.password, deviceOf(request), request.remoteAddr),
        )

    @PostMapping("/refresh")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun refresh(request: HttpServletRequest, response: HttpServletResponse) {
        val result = AuthCookies.read(request, AuthCookies.REFRESH)?.let(sessions::refresh) ?: RefreshResult.Refused
        when (result) {
            is RefreshResult.Renewed -> enter(response, result.tokens)

            RefreshResult.Racing -> throw ApiException(
                HttpStatus.CONFLICT,
                "JA_RENOVADA",
                "Outra aba já renovou a sessão.",
            )

            RefreshResult.Refused -> {
                AuthCookies.clear(response)
                throw ApiException(HttpStatus.UNAUTHORIZED, "SESSAO_ENCERRADA", "Sua sessão terminou. Entre de novo.")
            }
        }
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun logout(request: HttpServletRequest, response: HttpServletResponse) {
        AuthCookies.read(request, AuthCookies.REFRESH)?.let(sessions::close)
        AuthCookies.clear(response)
        // Computador compartilhado do laboratório: nada da sessão fica no cache do navegador.
        response.setHeader("Clear-Site-Data", "\"cache\"")
    }

    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun forgotPassword(@Valid @RequestBody body: EmailRequest, request: HttpServletRequest) =
        accounts.forgotPassword(body.email, request.remoteAddr)

    @PostMapping("/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun resetPassword(@Valid @RequestBody body: ResetPasswordRequest) =
        accounts.resetPassword(body.token, body.password)

    @PostMapping("/confirm-email-change")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun confirmEmailChange(@Valid @RequestBody body: TokenRequest) = accounts.confirmEmailChange(body.token)

    private fun enter(response: HttpServletResponse, tokens: TokenPair) = AuthCookies.write(response, tokens)

    /** O cookie novo cobre o antigo; sem isto, a sessão que estava aberta aqui seguiria valendo sem dono. */
    private fun replaceSession(request: HttpServletRequest, response: HttpServletResponse, tokens: TokenPair) {
        AuthCookies.read(request, AuthCookies.REFRESH)?.let(sessions::close)
        enter(response, tokens)
    }
}
