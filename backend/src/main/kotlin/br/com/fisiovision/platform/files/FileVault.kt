package br.com.fisiovision.platform.files

import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.APP_SECRET
import br.com.fisiovision.platform.toDb
import com.google.crypto.tink.InsecureSecretKeyAccess
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.StreamingAead
import com.google.crypto.tink.TinkProtoKeysetFormat
import com.google.crypto.tink.streamingaead.PredefinedStreamingAeadParameters
import com.google.crypto.tink.streamingaead.StreamingAeadConfig
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import java.io.InputStream
import java.nio.channels.SeekableByteChannel
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption.CREATE_NEW
import java.nio.file.StandardOpenOption.READ
import java.nio.file.StandardOpenOption.WRITE
import java.time.Clock
import java.util.UUID

/**
 * Arquivos privados (PDFs de terceiros) cifrados em disco com AES-256-GCM em blocos de 1 MB (Tink).
 * Em blocos porque o leitor de PDF da fase 6 vai pedir pedaços do arquivo sem decifrar tudo.
 * A chave vive no banco, que já é cifrado. O nome do arquivo entra como dado associado:
 * trocar dois arquivos de lugar no disco faz a leitura falhar em vez de servir o errado.
 */
@Component
class FileVault(
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
    private val properties: FisioVisionProperties,
    private val clock: Clock,
) {
    private val aead: StreamingAead by lazy {
        StreamingAeadConfig.register()
        TinkProtoKeysetFormat.parseKeyset(keyset(), InsecureSecretKeyAccess.get(), RegistryConfiguration.get())
            .getPrimitive(RegistryConfiguration.get(), StreamingAead::class.java)
    }

    /** Cifra e guarda; devolve o identificador. O nome original não chega ao disco. */
    fun store(plain: Path): String {
        val id = UUID.randomUUID().toString()
        val target = Files.createDirectories(dir()).resolve("$id.fve")
        aead.newEncryptingStream(Files.newOutputStream(target, CREATE_NEW, WRITE), id.toByteArray()).use {
            Files.copy(plain, it)
        }
        return id
    }

    fun read(id: String): InputStream = aead.newDecryptingStream(Files.newInputStream(file(id)), id.toByteArray())

    fun readSeekable(id: String): SeekableByteChannel =
        aead.newSeekableDecryptingChannel(Files.newByteChannel(file(id), READ), id.toByteArray())

    fun delete(id: String) = Files.deleteIfExists(file(id))

    private fun file(id: String): Path {
        require(ID.matches(id)) { "Identificador de arquivo inválido" }
        return dir().resolve("$id.fve")
    }

    private fun dir() = properties.mediaDir.resolve("fontes")

    private fun keyset(): ByteArray = transactions.execute {
        db.fetchOne(APP_SECRET, APP_SECRET.ID.eq(KEY_ID))?.value ?: run {
            val generated = TinkProtoKeysetFormat.serializeKeyset(
                KeysetHandle.generateNew(
                    PredefinedStreamingAeadParameters.AES256_GCM_HKDF_1MB,
                    RegistryConfiguration.get(),
                ),
                InsecureSecretKeyAccess.get(),
                RegistryConfiguration.get(),
            )
            db.insertInto(APP_SECRET).values(KEY_ID, generated, clock.instant().toDb()).execute()
            generated
        }
    }!!

    private companion object {
        const val KEY_ID = "arquivos"
        val ID = Regex("[0-9a-f-]{36}")
    }
}
