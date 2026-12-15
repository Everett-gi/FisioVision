package br.com.fisiovision.study

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/**
 * O dia de estudo vira às 4h no fuso de quem estuda (ADR-0005): revisar à 1h da manhã ainda conta para
 * o dia anterior. Em dia de horário de verão, a hora que não existe é empurrada para a seguinte.
 */
object StudyDays {
    private val ROLLOVER: LocalTime = LocalTime.of(4, 0)

    fun of(at: Instant, zone: ZoneId): LocalDate {
        val local = at.atZone(zone)
        return if (local.toLocalTime() < ROLLOVER) local.toLocalDate().minusDays(1) else local.toLocalDate()
    }

    fun start(day: LocalDate, zone: ZoneId): Instant = day.atTime(ROLLOVER).atZone(zone).toInstant()

    /** Quando acaba o dia de estudo em que [at] cai. */
    fun end(at: Instant, zone: ZoneId): Instant = start(of(at, zone).plusDays(1), zone)
}
