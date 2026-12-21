package br.com.fisiovision.content

import br.com.fisiovision.IntegrationTest
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.hamcrest.Matchers.contains
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.hasItem
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

class ContentApiTest(private val mvc: MockMvc, private val db: DSLContext) : IntegrationTest() {
    @Test
    fun `entrega exatamente as quatro regiões, na ordem, com subdivisões`() {
        mvc.get("/api/v1/regions").andExpect {
            status { isOk() }
            jsonPath("$[*].name", contains("Cabeça e pescoço", "Tronco", "Membros superiores", "Membros inferiores"))
            jsonPath("$[2].children[*].name", hasItem("Cintura escapular"))
        }
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "insert into taxonomy_node (id, kind, name, position) values ('quinta', 'REGIAO', 'Quinta', 5)",
            "delete from taxonomy_node where id = 'tronco'",
        ],
    )
    fun `banco recusa quinta região e recusa apagar uma das quatro`(sql: String) {
        assertThatThrownBy { db.execute(sql) }.hasMessageContaining("As quatro regioes sao fixas")
    }

    @Test
    fun `fonte traz autoria e licença`() {
        mvc.get("/api/v1/sources/z-anatomy-ta2").andExpect {
            status { isOk() }
            jsonPath("$.authors") { value(containsString("Ana Teresa Bigio")) }
            jsonPath("$.rights") { value("LICENCA_ABERTA") }
            jsonPath("$.license") { value("CC BY-SA 4.0") }
        }
    }

    @Test
    fun `fonte inexistente responde 404 com código`() {
        mvc.get("/api/v1/sources/nao-existe").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("FONTE_NAO_ENCONTRADA") }
        }
    }

    @Test
    fun `o que não foi liberado é negado`() {
        mvc.get("/api/v1/qualquer-coisa").andExpect { status { isUnauthorized() } }
        mvc.get("/actuator/env").andExpect { status { isUnauthorized() } }
        mvc.post("/api/v1/sources").andExpect { status { is4xxClientError() } }
    }

    @Test
    fun `saúde responde sem detalhes internos`() {
        mvc.get("/actuator/health/readiness").andExpect {
            status { isOk() }
            jsonPath("$.status") { value("UP") }
            jsonPath("$.components") { doesNotExist() }
        }
    }
}
