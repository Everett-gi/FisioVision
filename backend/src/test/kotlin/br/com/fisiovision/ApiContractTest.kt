package br.com.fisiovision

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files

/**
 * O frontend gera seus tipos de `frontend/openapi.json`. Se a API mudar sem atualizar o arquivo, falha aqui.
 * Para atualizar: `./gradlew test --tests '*ApiContractTest' -DupdateContract=true`
 */
class ApiContractTest(private val mvc: MockMvc, private val json: JsonMapper) : IntegrationTest() {
    @Test
    fun `contrato publicado é o contrato servido`() {
        val served = mvc.get("/v3/api-docs").andExpect {
            status { isOk() }
        }.andReturn().response.getContentAsString(Charsets.UTF_8)
        val pretty =
            json.writer().with(SerializationFeature.INDENT_OUTPUT, SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
                .writeValueAsString(json.readValue(served, Map::class.java)).replace("\r\n", "\n") + "\n"
        val contract = repoRoot.resolve("frontend/openapi.json")
        if (System.getProperty("fisiovision.update-contract").toBoolean()) {
            Files.createDirectories(contract.parent)
            Files.writeString(contract, pretty)
        }
        assertThat(contract).exists()
        assertThat(Files.readString(contract).replace("\r\n", "\n")).isEqualTo(pretty)
    }
}
