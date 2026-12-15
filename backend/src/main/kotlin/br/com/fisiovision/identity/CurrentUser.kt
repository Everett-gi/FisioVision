package br.com.fisiovision.identity

import org.springframework.core.MethodParameter
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken
import org.springframework.stereotype.Component
import org.springframework.web.bind.support.WebDataBinderFactory
import org.springframework.web.context.request.NativeWebRequest
import org.springframework.web.method.support.HandlerMethodArgumentResolver
import org.springframework.web.method.support.ModelAndViewContainer
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer

/** Quem faz o pedido. Declare como parâmetro de um endpoint; os outros módulos só precisam disto. */
data class CurrentUser(val id: String, val sessionId: String)

@Component
class CurrentUserResolver :
    HandlerMethodArgumentResolver,
    WebMvcConfigurer {
    init {
        // Vem do token, não do pedido: não aparece no contrato da API.
        org.springdoc.core.utils.SpringDocUtils.getConfig().addRequestWrapperToIgnore(CurrentUser::class.java)
    }

    override fun addArgumentResolvers(resolvers: MutableList<HandlerMethodArgumentResolver>) {
        resolvers.add(this)
    }

    override fun supportsParameter(parameter: MethodParameter) = parameter.parameterType == CurrentUser::class.java

    override fun resolveArgument(
        parameter: MethodParameter,
        container: ModelAndViewContainer?,
        request: NativeWebRequest,
        binder: WebDataBinderFactory?,
    ): CurrentUser {
        val token = SecurityContextHolder.getContext().authentication as? JwtAuthenticationToken
            ?: error("Endpoint com CurrentUser precisa exigir login")
        return CurrentUser(token.token.subject!!, token.token.getClaimAsString("sid")!!)
    }
}
