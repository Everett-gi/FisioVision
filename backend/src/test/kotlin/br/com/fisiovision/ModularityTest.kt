package br.com.fisiovision

import org.junit.jupiter.api.Test
import org.springframework.modulith.core.ApplicationModules

class ModularityTest {
    @Test
    fun `módulos não têm ciclo nem acessam o interior um do outro`() {
        ApplicationModules.of(FisioVisionApplication::class.java).verify()
    }
}
