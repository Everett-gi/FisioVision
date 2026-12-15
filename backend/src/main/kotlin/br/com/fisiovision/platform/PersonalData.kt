package br.com.fisiovision.platform

/**
 * Todo módulo que guarda dado de uma pessoa implementa isto, para a exportação da LGPD sair completa.
 * `PersonalDataTest` varre o banco e falha se uma tabela ligada a `user_account` não estiver em [tables].
 */
interface PersonalData {
    val tables: Set<String>

    /** Seção do arquivo exportado: nome legível e conteúdo. */
    fun export(userId: String): Map<String, Any?>
}
