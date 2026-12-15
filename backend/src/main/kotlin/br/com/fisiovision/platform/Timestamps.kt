package br.com.fisiovision.platform

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

private val FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

/** Sempre com três casas: assim a ordem alfabética no SQLite é a ordem do tempo. `Instant.toString()` varia. */
fun Instant.toDb(): String = FORMAT.format(this)
