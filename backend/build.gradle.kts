import net.ltgt.gradle.errorprone.errorprone

buildscript {
    dependencies {
        constraints {
            classpath("org.apache.commons:commons-lang3:3.18.0") {
                because("Spring Boot プラグインの推移依存に CVE-2025-48924 の修正版を使う")
            }
        }
    }
}

plugins {
    java
    id("org.springframework.boot") version "4.2.0"
    id("io.spring.dependency-management") version "1.1.7"
    id("com.diffplug.spotless") version "8.12.0"
    id("net.ltgt.errorprone") version "5.2.0"
}

group = "teiin"
version = "0.0.1-SNAPSHOT"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(25)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:3.2.1")
    runtimeOnly("org.postgresql:postgresql")

    errorprone("com.google.errorprone:error_prone_core:2.53.0")
    errorprone("com.uber.nullaway:nullaway:0.14.4")

    testImplementation("org.springframework.boot:spring-boot-starter-actuator-test")
    testImplementation("org.springframework.boot:spring-boot-starter-flyway-test")
    testImplementation("org.springframework.boot:spring-boot-starter-jdbc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-validation-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    // 警告を残さない。足すときは理由をここに書いて外す。
    options.compilerArgs.addAll(listOf("-Xlint:all,-processing", "-Werror"))
    options.errorprone {
        disableWarningsInGeneratedCode = true
        // null を返しうる所と受け取れる所を型で分ける（JSpecify）。Spring Framework 7 も同じ注釈で書かれている。
        error("NullAway")
        option("NullAway:AnnotatedPackages", "teiin")
        option("NullAway:JSpecifyMode", "true")
    }
}

tasks.named<JavaCompile>("compileTestJava") {
    // テストは null を渡して落ちることを確かめる場面があるので、NullAway は本体だけに効かせる。
    // テストのメソッド名は日本語で書く（何を確かめるかを名前で読ませる）ので、UnicodeInCode もテストでは外す。
    options.errorprone.disable("NullAway", "UnicodeInCode")
}

spotless {
    java {
        // 未使用の import も Palantir が取り除く。
        palantirJavaFormat("2.103.0")
        formatAnnotations()
    }
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    // 手元の時刻帯で通ってしまう日時の不具合を拾うため、テストは UTC で回す。
    systemProperty("user.timezone", "UTC")
    testLogging {
        events("failed")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}

// 出力をキャッシュに含める。別の worktree で復元しても同じ API の契約を書き出せる。
tasks.register<Test>("generateOpenApi") {
    val testSources = sourceSets.test.get()
    testClassesDirs = testSources.output.classesDirs
    classpath = testSources.runtimeClasspath
    filter { includeTestsMatching("teiin.api.OpenApiSpecTests") }
    val generatedSpec = "build/generated/openapi.json"
    systemProperty("teiin.openapi.output", generatedSpec)
    outputs.file(generatedSpec).withPropertyName("openApiSpec")
}

tasks.test {
    // 通常の検査は比較だけ。手で契約を書き換えた場合も回し直す。
    val openApiSpec = "../frontend/src/api/openapi.json"
    inputs.file(openApiSpec).withPathSensitivity(PathSensitivity.NONE)
    systemProperty("teiin.openapi.spec", openApiSpec)
    // 手元のサンプルの募集。いまの表に流せることを SampleDataTests が確かめる。
    inputs.file("../scripts/db/prepare.sql").withPathSensitivity(PathSensitivity.NONE)
    inputs.file("../scripts/seed/sample.sql").withPathSensitivity(PathSensitivity.NONE)
    systemProperty("teiin.seed.sql", "../scripts/seed/sample.sql")
}
