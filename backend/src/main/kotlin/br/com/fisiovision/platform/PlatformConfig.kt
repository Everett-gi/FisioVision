package br.com.fisiovision.platform

import org.springframework.boot.context.properties.ConfigurationPropertiesBinding
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.convert.converter.Converter
import org.springframework.stereotype.Component
import java.nio.file.Path
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class PlatformConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()
}

/** Caminho de configuração é caminho de disco. O conversor padrão do Spring o procura antes dentro da aplicação web. */
@Component
@ConfigurationPropertiesBinding
class DiskPathConverter : Converter<String, Path> {
    override fun convert(source: String): Path = Path.of(source)
}
