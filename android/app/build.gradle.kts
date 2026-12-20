plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.spadaval.lor"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.spadaval.lor"
        minSdk = 31
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    defaultConfig { buildConfigField("boolean", "NOTE_REHEARSAL", "false") }
    buildTypes {
        create("noteRehearsal") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".noterehearsal"
            versionNameSuffix = "-note-rehearsal"
            buildConfigField("boolean", "NOTE_REHEARSAL", "true")
            matchingFallbacks += listOf("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation(project(":homecore"))
    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.10.0")
    implementation("androidx.work:work-runtime-ktx:2.11.2")
    implementation("androidx.health.connect:connect-client:1.1.0")
    // The T3 Code WebSocket (t3 package).
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // Scanning T3's pairing QR code: Play services' own scanner screen, so no camera permission.
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")

    testImplementation("org.robolectric:robolectric:4.16.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
    // Virtual time for LoR's reader loop (LorReadsTest).
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}

// Read the server contract vectors directly; both build scripts transfer this fixture.
android.sourceSets.getByName("test").resources.srcDir("../../tests/note-capture")

// Tests must not discover the operator's LoR env, settings or HOME on the build host.
tasks.withType<Test>().configureEach {
    val fixtureHome = temporaryDir.resolve("private-home")
    doFirst {
        fixtureHome.mkdirs()
        fixtureHome.setReadable(false, false)
        fixtureHome.setWritable(false, false)
        fixtureHome.setExecutable(false, false)
        fixtureHome.setReadable(true, true)
        fixtureHome.setWritable(true, true)
        fixtureHome.setExecutable(true, true)
        environment = mapOf("HOME" to fixtureHome.absolutePath, "PATH" to (System.getenv("PATH") ?: "/usr/bin:/bin"),
            "LOR_ENV_FILE" to "/dev/null", "LOR_NO_JOBS" to "1", "LOR_TEST_SKIP_BOOT" to "1")
        systemProperty("user.home", fixtureHome.absolutePath)
    }
}
