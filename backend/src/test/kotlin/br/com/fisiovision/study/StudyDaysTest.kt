package br.com.fisiovision.study

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class StudyDaysTest {
    private val saoPaulo = ZoneId.of("America/Sao_Paulo")
    private val newYork = ZoneId.of("America/New_York")

    @Test
    fun `o dia vira às 4h no fuso de quem estuda`() {
        // 06:59 UTC = 03:59 em São Paulo (UTC-3): ainda é o dia anterior.
        assertThat(
            StudyDays.of(Instant.parse("2026-12-16T06:59:00Z"), saoPaulo),
        ).isEqualTo(LocalDate.parse("2026-12-15"))
        assertThat(
            StudyDays.of(Instant.parse("2026-12-16T07:00:00Z"), saoPaulo),
        ).isEqualTo(LocalDate.parse("2026-12-16"))
        assertThat(
            StudyDays.end(Instant.parse("2026-12-15T12:00:00Z"), saoPaulo),
        ).isEqualTo(Instant.parse("2026-12-16T07:00:00Z"))
    }

    @Test
    fun `horário de verão não quebra a virada`() {
        // Nova York adianta o relógio em 8/3/2026, às 2h: a virada das 4h já é em horário de verão (UTC-4).
        assertThat(
            StudyDays.start(LocalDate.parse("2026-03-08"), newYork),
        ).isEqualTo(Instant.parse("2026-03-08T08:00:00Z"))
        assertThat(
            StudyDays.start(LocalDate.parse("2026-03-07"), newYork),
        ).isEqualTo(Instant.parse("2026-03-07T09:00:00Z"))
        // O dia do adiantamento tem 23 horas.
        val day = java.time.Duration.between(
            StudyDays.start(LocalDate.parse("2026-03-08"), newYork),
            StudyDays.start(LocalDate.parse("2026-03-09"), newYork),
        )
        assertThat(day.toHours()).isEqualTo(24)
        assertThat(
            java.time.Duration.between(
                StudyDays.start(LocalDate.parse("2026-03-07"), newYork),
                StudyDays.start(LocalDate.parse("2026-03-08"), newYork),
            ).toHours(),
        ).isEqualTo(23)
    }
}
