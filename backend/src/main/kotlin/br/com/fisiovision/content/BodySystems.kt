package br.com.fisiovision.content

/** O sistema do corpo de cada arquivo 3D. Alguns arquivos são parte de um sistema, como em `lab/systems.ts`. */
object BodySystems {
    private val parts = mapOf(
        "tegumentar-feminino" to "tegumentar",
        "muscular-envoltorios" to "muscular",
        "fixacoes" to "muscular",
        "respiratorio-segmentos" to "respiratorio",
        "respiratorio-interno" to "respiratorio",
    )

    fun of(modelId: String): String = parts[modelId] ?: modelId
}
