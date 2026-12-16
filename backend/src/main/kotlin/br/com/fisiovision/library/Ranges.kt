package br.com.fisiovision.library

import br.com.fisiovision.platform.files.FileVault
import org.springframework.core.io.InputStreamResource
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.channels.Channels
import java.nio.channels.SeekableByteChannel

/**
 * Entrega um arquivo do cofre, decifrado, inteiro ou em pedaços (`Range`): o leitor de PDF baixa só as
 * páginas que mostra, e o vídeo pula para qualquer ponto. Nunca vai para cache compartilhado.
 */
internal object Ranges {
    fun serve(
        vault: FileVault,
        storageId: String,
        type: MediaType,
        fileName: String,
        range: String?,
    ): ResponseEntity<InputStreamResource> {
        val channel = vault.readSeekable(storageId)
        // O canal decifrado só sabe o tamanho depois de ler o primeiro bloco.
        channel.read(ByteBuffer.allocate(1))
        val size = channel.size()
        val headers = HttpHeaders().apply {
            contentType = type
            set(HttpHeaders.ACCEPT_RANGES, "bytes")
            set(HttpHeaders.CACHE_CONTROL, "private, no-store")
            set(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"$fileName\"")
            set("X-Content-Type-Options", "nosniff")
            set("Content-Security-Policy", "sandbox")
        }
        val span = range?.let { parse(it, size) }
        if (range != null && span == null) {
            channel.close()
            headers.set(HttpHeaders.CONTENT_RANGE, "bytes */$size")
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).headers(headers).build()
        }
        val (start, end) = span ?: (0L to size - 1)
        channel.position(start)
        val length = end - start + 1
        headers.contentLength = length
        val body = InputStreamResource(Bounded(Channels.newInputStream(channel), length, channel))
        if (span == null) return ResponseEntity.ok().headers(headers).body(body)
        headers.set(HttpHeaders.CONTENT_RANGE, "bytes $start-$end/$size")
        return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT).headers(headers).body(body)
    }

    /** Um intervalo só: `bytes=a-b`, `bytes=a-` ou `bytes=-n`. Fora do arquivo, nulo. */
    private fun parse(header: String, size: Long): Pair<Long, Long>? {
        val match = Regex("^bytes=(\\d*)-(\\d*)$").matchEntire(header.trim()) ?: return null
        val (a, b) = match.destructured
        val span = when {
            a.isEmpty() && b.isEmpty() -> return null
            a.isEmpty() -> (size - b.toLong()).coerceAtLeast(0) to size - 1
            else -> a.toLong() to (b.toLongOrNull() ?: (size - 1)).coerceAtMost(size - 1)
        }
        return span.takeIf { it.first <= it.second && it.first < size }
    }

    /** Lê no máximo [limit] bytes e fecha o canal decifrado junto. */
    private class Bounded(
        private val input: InputStream,
        private var limit: Long,
        private val channel: SeekableByteChannel,
    ) : InputStream() {
        override fun read(): Int {
            if (limit <= 0) return -1
            val b = input.read()
            if (b >= 0) limit--
            return b
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            if (limit <= 0) return -1
            val n = input.read(buffer, offset, minOf(length.toLong(), limit).toInt())
            if (n > 0) limit -= n
            return n
        }

        override fun close() = channel.close()
    }
}
