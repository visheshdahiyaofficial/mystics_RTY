plugins {
    java
    id("com.gradleup.shadow") version "8.3.5"
}

group = "dev.mystics"
version = "0.1.0"

repositories {
    mavenCentral()
    maven("https://repo.papermc.io/repository/maven-public/")
}

dependencies {
    // Paper API also provides Gson at runtime, so nothing else needs shading.
    compileOnly("io.papermc.paper:paper-api:1.21.4-R0.1-SNAPSHOT")
}

java {
    toolchain.languageVersion.set(JavaLanguageVersion.of(21))
}

tasks.withType<JavaCompile> {
    options.encoding = "UTF-8"
    options.release.set(21)
}

tasks.processResources {
    filesMatching("plugin.yml") { expand("version" to project.version) }
}

tasks.shadowJar {
    archiveClassifier.set("")
    archiveFileName.set("SmartNPC-${project.version}.jar")
}

tasks.build { dependsOn(tasks.shadowJar) }
