package br.com.fisiovision.identity

import br.com.fisiovision.identity.account.Accounts
import br.com.fisiovision.identity.account.Passwords
import br.com.fisiovision.identity.privacy.PrivacyNotice
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.context.annotation.Profile
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component

/** Três contas para testar à mão, só no perfil dev. A senha está em `application.yml`. */
@Component
@Profile("dev")
@Order(10)
class DevAccounts(
    private val accounts: Accounts,
    private val passwords: Passwords,
    private val notice: PrivacyNotice,
    private val properties: IdentityProperties,
) : ApplicationRunner {
    override fun run(args: ApplicationArguments) {
        val password = properties.devPassword ?: return
        val hash by lazy { passwords.hash(password) }
        listOf(
            "aluno" to setOf("ALUNO"),
            "professor" to setOf("PROFESSOR"),
            "admin" to setOf("ADMIN"),
        ).forEach { (who, roles) ->
            val email = "$who@exemplo.test"
            if (accounts.byEmail(email) != null) return@forEach
            val account = accounts.create(
                email,
                who.replaceFirstChar(Char::uppercase),
                hash,
                verified = true,
                notice.current.version,
            )!!
            accounts.setRoles(account.id, roles)
        }
    }
}
