package br.com.fisiovision.identity.account

import br.com.fisiovision.identity.IdentityProperties
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.mail.SimpleMailMessage
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.util.UUID
import java.util.concurrent.Executors

interface Mailer {
    /** Falso quando não há como enviar. Sem e-mail não há cadastro com senha. */
    val enabled: Boolean

    fun send(to: String, subject: String, text: String)
}

@Component
class DefaultMailer(
    private val properties: IdentityProperties,
    private val smtp: JavaMailSender,
    @Value("\${spring.mail.host}") smtpHost: String,
) : Mailer {
    private val log = LoggerFactory.getLogger(javaClass)
    private val background = Executors.newVirtualThreadPerTaskExecutor()
    private val smtpReady = smtpHost.isNotBlank() && properties.mailFrom.isNotBlank()

    override val enabled = smtpReady || properties.mailOutbox != null

    /** Sai em segundo plano: o tempo de resposta não revela se o e-mail existe na base. */
    override fun send(to: String, subject: String, text: String) {
        background.submit {
            try {
                val outbox = properties.mailOutbox
                if (outbox != null) {
                    Files.createDirectories(outbox)
                    val file = outbox.resolve("${System.currentTimeMillis()}-${UUID.randomUUID()}.txt")
                    Files.writeString(file, "Para: $to\nAssunto: $subject\n\n$text\n")
                } else {
                    smtp.send(
                        SimpleMailMessage().apply {
                            from = properties.mailFrom
                            setTo(to)
                            this.subject = subject
                            this.text = text
                        },
                    )
                }
            } catch (error: Exception) {
                // Sem o destinatário: log não guarda dado pessoal.
                log.error("Falha ao enviar e-mail \"{}\": {}", subject, error.javaClass.simpleName)
            }
        }
    }
}

/** Textos dos e-mails. O token vai depois do `#`: navegador não o manda ao servidor nem no Referer. */
@Component
class AccountMessages(private val mailer: Mailer, properties: IdentityProperties) {
    private val site = properties.publicUrl.trimEnd('/')
    val enabled get() = mailer.enabled

    fun confirmEmail(account: Account, token: String) = mailer.send(
        account.email,
        "Confirme seu e-mail no FisioVision",
        """
        Olá, ${account.name}.

        Para ativar sua conta, abra o link e digite a senha que você criou:
        $site/confirmar-email#$token

        O link vale por 2 dias. Se não foi você, ignore este e-mail: sem a confirmação, a conta é apagada em 7 dias.
        """.trimIndent(),
    )

    fun alreadyRegistered(account: Account, token: String) = mailer.send(
        account.email,
        "Você já tem conta no FisioVision",
        """
        Olá, ${account.name}.

        Alguém tentou criar uma conta com este e-mail, mas ela já existe.
        Se foi você e esqueceu a senha, crie outra:
        $site/redefinir-senha#$token

        O link vale por 1 hora. Se não foi você, ignore este e-mail.
        """.trimIndent(),
    )

    fun resetPassword(account: Account, token: String) = mailer.send(
        account.email,
        "Crie uma nova senha no FisioVision",
        """
        Olá, ${account.name}.

        Para criar uma nova senha, abra o link:
        $site/redefinir-senha#$token

        O link vale por 1 hora. Se você não pediu, ignore este e-mail. Sua senha continua a mesma.
        """.trimIndent(),
    )

    fun passwordChanged(account: Account) = mailer.send(
        account.email,
        "Sua senha do FisioVision mudou",
        """
        Olá, ${account.name}.

        Sua senha foi trocada e os outros aparelhos saíram da conta.
        Se não foi você, crie outra senha agora:
        $site/esqueci-senha
        """.trimIndent(),
    )

    fun confirmNewEmail(account: Account, newEmail: String, token: String) = mailer.send(
        newEmail,
        "Confirme seu novo e-mail no FisioVision",
        """
        Olá, ${account.name}.

        Para usar este e-mail na sua conta, abra o link:
        $site/confirmar-troca#$token

        O link vale por 24 horas. Se não foi você, ignore este e-mail.
        """.trimIndent(),
    )

    fun emailChangeRequested(account: Account) = mailer.send(
        account.email,
        "Pedido de troca de e-mail no FisioVision",
        """
        Olá, ${account.name}.

        Pediram para trocar o e-mail da sua conta. A troca só vale depois de confirmada no endereço novo.
        Se não foi você, troque sua senha:
        $site/esqueci-senha
        """.trimIndent(),
    )
}
