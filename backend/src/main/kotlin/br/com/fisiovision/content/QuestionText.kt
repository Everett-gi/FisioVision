package br.com.fisiovision.content

import java.text.Normalizer

/** Comparação de texto de questão: sem acento, sem caixa, sem pontuação, espaços únicos. */
object QuestionText {
    private val marks = Regex("\\p{M}+")
    private val separators = Regex("[^\\p{L}\\p{N}]+")

    fun normalize(text: String): String = Normalizer.normalize(text, Normalizer.Form.NFD).replace(marks, "").lowercase()
        .replace(separators, " ").trim()
}
