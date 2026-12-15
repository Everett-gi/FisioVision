package br.com.fisiovision.platform

import com.github.benmanes.caffeine.cache.Caffeine
import com.github.benmanes.caffeine.cache.Ticker
import java.time.Clock
import java.time.Duration
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Conta tentativas por chave numa janela que começa na primeira. Vive na memória:
 * há uma instância só (ADR-0002), e reiniciar zera a contagem, o que é aceitável.
 */
class RateLimiter(private val limit: Int, window: Duration, clock: Clock) {
    private val counts = Caffeine.newBuilder()
        .expireAfterWrite(window)
        .ticker(Ticker { TimeUnit.MILLISECONDS.toNanos(clock.millis()) })
        .maximumSize(100_000)
        .build<String, AtomicInteger>()

    fun hit(key: String) {
        if (counts.get(key) { AtomicInteger() }.incrementAndGet() > limit) throw TooManyRequestsException()
    }

    /** Para limites que só contam erro: confere antes, soma depois com [hit]. */
    fun check(key: String) {
        if ((counts.getIfPresent(key)?.get() ?: 0) >= limit) throw TooManyRequestsException()
    }

    fun reset(key: String) = counts.invalidate(key)
}

class TooManyRequestsException : RuntimeException("Tentativas demais. Espere alguns minutos.")
