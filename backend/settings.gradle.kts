// O Maven Central devolve 429 (pedidos demais) para as máquinas compartilhadas do CI.
// O espelho do Google vem primeiro; o Central e o portal de plugins ficam de reserva.
pluginManagement {
    repositories {
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        gradlePluginPortal()
    }
}

rootProject.name = "fisiovision-backend"
