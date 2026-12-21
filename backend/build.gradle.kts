import org.flywaydb.core.Flyway
import org.jooq.codegen.GenerationTool
import org.jooq.meta.jaxb.Configuration as JooqConfiguration
import org.jooq.meta.jaxb.Database
import org.jooq.meta.jaxb.ForcedType
import org.jooq.meta.jaxb.Generate
import org.jooq.meta.jaxb.Generator
import org.jooq.meta.jaxb.Jdbc
import org.jooq.meta.jaxb.Target
import org.springframework.boot.gradle.tasks.bundling.BootJar

buildscript {
    repositories {
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
    dependencies {
        classpath("org.flywaydb:flyway-core:12.11.0")
        classpath("org.jooq:jooq-codegen:3.21.10")
        classpath("io.github.willena:sqlite-jdbc:3.53.4.0")
    }
}

plugins {
    id("org.springframework.boot") version "4.2.1"
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.spring") version "2.4.21"
    id("com.diffplug.spotless") version "8.12.0"
}

group = "br.com.fisiovision"
version = "0.1.0-SNAPSHOT"

val sqliteVersion = "3.53.4.0"

java { toolchain { languageVersion = JavaLanguageVersion.of(25) } }

kotlin {
    compilerOptions {
        freeCompilerArgs.add("-Xjsr305=strict")
        allWarningsAsErrors = true
    }
}

repositories {
    maven("https://maven-central.storage-download.googleapis.com/maven2/")
    mavenCentral()
}

configurations.all {
    // O driver cifrado é um fork do mesmo pacote org.sqlite. Os dois juntos no classpath
    // deixariam ao acaso qual biblioteca nativa carrega, e o banco poderia nascer em claro.
    exclude(group = "org.xerial", module = "sqlite-jdbc")
}

dependencies {
    implementation(platform("org.springframework.boot:spring-boot-dependencies:4.2.1"))
    implementation(platform("org.springframework.modulith:spring-modulith-bom:2.2.0"))

    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-security-oauth2-client")
    implementation("org.springframework.boot:spring-boot-starter-security-oauth2-resource-server")
    implementation("org.springframework.boot:spring-boot-starter-mail")
    implementation("com.github.ben-manes.caffeine:caffeine")
    implementation("org.bouncycastle:bcprov-jdk18on:1.87") // Argon2id do Spring Security
    implementation("org.apache.pdfbox:pdfbox:3.0.8")
    implementation("com.google.crypto.tink:tink:1.24.0")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-jooq")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.modulith:spring-modulith-starter-core")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-api:3.3.0")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    implementation("io.github.willena:sqlite-jdbc:$sqliteVersion")

    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-security-test")
    testImplementation("org.springframework.modulith:spring-modulith-starter-test")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// Aplica as migrations reais num SQLite temporário e gera as classes jOOQ a partir dele.
// Se uma consulta divergir do schema, a compilação quebra.
val generateJooq = tasks.register("generateJooq") {
    val migrations = layout.projectDirectory.dir("src/main/resources/db/migration")
    val output = layout.buildDirectory.dir("generated/jooq")
    val workDir = layout.buildDirectory.dir("tmp/jooq")
    inputs.dir(migrations).withPathSensitivity(PathSensitivity.RELATIVE)
    outputs.dir(output)
    outputs.cacheIf { true }
    doLast {
        val dir = workDir.get().asFile.apply { deleteRecursively(); mkdirs() }
        val url = "jdbc:sqlite:${dir.resolve("schema.db").invariantSeparatorsPath}"
        Flyway.configure().dataSource(url, null, null)
            .locations("filesystem:${migrations.asFile.invariantSeparatorsPath}").load().migrate()
        GenerationTool.generate(
            JooqConfiguration()
                .withJdbc(Jdbc().withDriver("org.sqlite.JDBC").withUrl(url))
                .withGenerator(
                    Generator()
                        .withName("org.jooq.codegen.KotlinGenerator")
                        .withDatabase(
                            Database().withName("org.jooq.meta.sqlite.SQLiteDatabase")
                                .withExcludes("flyway_schema_history|sqlite_.*")
                                // REAL do SQLite tem 8 bytes; o padrão do jOOQ (Float) perderia casas da estabilidade.
                                .withForcedTypes(ForcedType().withName("DOUBLE").withIncludeTypes("REAL")),
                        )
                        .withGenerate(
                            Generate().withKotlinNotNullRecordAttributes(true)
                                // Junções implícitas não são usadas e geram nome repetido na árvore de taxonomia.
                                .withImplicitJoinPathsToOne(false)
                                .withImplicitJoinPathsToMany(false)
                                .withImplicitJoinPathsManyToMany(false),
                        )
                        .withTarget(
                            Target().withPackageName("br.com.fisiovision.platform.persistence.schema")
                                .withDirectory(output.get().asFile.path),
                        ),
                ),
        )
    }
}

sourceSets.main { kotlin.srcDir(generateJooq) }

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // O driver SQLite carrega biblioteca nativa; o JDK 25 avisa se isso não for declarado.
    jvmArgs("--enable-native-access=ALL-UNNAMED")
    systemProperty("fisiovision.repo-root", layout.projectDirectory.dir("..").asFile.path)
    systemProperty("fisiovision.update-contract", providers.systemProperty("updateContract").getOrElse("false"))
    // Pasta com os PDFs reais, para a conferência local `RealSourcesCheck`. Sem ela, o teste não roda.
    providers.systemProperty("fontes").orNull?.let { systemProperty("fontes", file(it).absolutePath) }
    inputs.files(layout.projectDirectory.file("../frontend/openapi.json"))
    inputs.dir(layout.projectDirectory.dir("../content")).withPathSensitivity(PathSensitivity.RELATIVE)
}

tasks.named<org.springframework.boot.gradle.tasks.run.BootRun>("bootRun") {
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

tasks.named<BootJar>("bootJar") {
    archiveFileName = "fisiovision.jar"
    manifest { attributes("Enable-Native-Access" to "ALL-UNNAMED") }
}

springBoot { buildInfo() }

spotless {
    kotlin {
        target("src/**/*.kt")
        ktlint("1.8.0")
    }
}
