package br.com.fisiovision.platform.persistence

import org.sqlite.SQLiteConfig
import org.sqlite.mc.SQLiteMCConfig
import org.sqlite.mc.SQLiteMCSqlCipherConfig
import java.nio.file.Path
import java.util.HexFormat
import java.util.Properties

/** Como abrir o banco cifrado (formato SQLCipher 4, AES-256). Único lugar que conhece a chave. */
class EncryptedSqlite(private val path: Path, hexKey: String) {
    private val key: ByteArray

    init {
        require(hexKey.length == KEY_HEX_LENGTH) {
            "FISIOVISION_DB_KEY precisa ter $KEY_HEX_LENGTH caracteres hexadecimais (256 bits)"
        }
        key = HexFormat.of().parseHex(hexKey)
    }

    val url: String = "jdbc:sqlite:${path.toAbsolutePath().normalize().toString().replace('\\', '/')}"

    fun connectionProperties(readOnly: Boolean = false): Properties {
        val builder: SQLiteMCConfig.Builder = SQLiteMCSqlCipherConfig.getV4Defaults().withRawUnsaltedKey(key)
        return builder.build().apply {
            enforceForeignKeys(true)
            setJournalMode(SQLiteConfig.JournalMode.WAL)
            // Com WAL, NORMAL não corrompe; numa queda de energia pode perder o último commit.
            // Estudo do aluno não pode sumir, então fica FULL.
            setSynchronous(SQLiteConfig.SynchronousMode.FULL)
            setBusyTimeout(BUSY_TIMEOUT_MS)
            // Escrita pega a trava já no BEGIN: com DEFERRED, ler e depois escrever falha sem esperar.
            // Leitura não pode pedir essa trava; em DEFERRED ela lê uma foto estável do WAL.
            setTransactionMode(
                if (readOnly) SQLiteConfig.TransactionMode.DEFERRED else SQLiteConfig.TransactionMode.IMMEDIATE,
            )
        }.toProperties()
    }

    companion object {
        const val KEY_HEX_LENGTH = 64
        const val DEV_KEY = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
        private const val BUSY_TIMEOUT_MS = 5_000
    }
}
