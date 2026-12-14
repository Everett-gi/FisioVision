package br.com.fisiovision

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.ConfigurationPropertiesScan
import org.springframework.boot.runApplication
import org.springframework.scheduling.annotation.EnableScheduling

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
class FisioVisionApplication

fun main(args: Array<String>) {
    runApplication<FisioVisionApplication>(*args)
}
