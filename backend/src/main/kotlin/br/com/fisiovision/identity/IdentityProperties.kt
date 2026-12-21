package br.com.fisiovision.identity

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.bind.DefaultValue
import java.nio.file.Path

@ConfigurationProperties("fisiovision.identity")
data class IdentityProperties(
    /** Endereço que vai nos links dos e-mails. Vem da configuração, nunca do cabeçalho Host. */
    val publicUrl: String,
    @DefaultValue("") val firstAdminEmail: String,
    @DefaultValue("") val mailFrom: String,
    val mailOutbox: Path?,
    val devPassword: String?,
    @DefaultValue val google: Provider,
    @DefaultValue val argon2: Argon2,
    @DefaultValue val requests: Requests,
) {
    data class Provider(@DefaultValue("") val clientId: String, @DefaultValue("") val clientSecret: String) {
        val configured get() = clientId.isNotBlank() && clientSecret.isNotBlank()

        override fun toString() = "Provider(clientId=$clientId, clientSecret=***)"
    }

    /** Piso da OWASP: 19 MiB e 2 passagens. Subir aqui atualiza cada senha no próximo login. */
    data class Argon2(@DefaultValue("19456") val memoryKib: Int, @DefaultValue("2") val iterations: Int)

    /** Teto de pedidos à API por minuto (ver RequestLimits). Uma turma inteira pode sair pelo mesmo endereço. */
    data class Requests(
        @DefaultValue("1200") val accountPerMinute: Int,
        @DefaultValue("6000") val visitorPerMinute: Int,
    )

    override fun toString() = "IdentityProperties(publicUrl=$publicUrl)"
}

@ConfigurationProperties("fisiovision.privacy")
data class PrivacyProperties(@DefaultValue("") val controller: String, @DefaultValue("") val contact: String) {
    /** Sem controlador e contato não há aviso de privacidade válido, e sem aviso não se abre conta. */
    val configured get() = controller.isNotBlank() && contact.isNotBlank()
}
