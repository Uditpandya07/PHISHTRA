/**
 * PhishGuard Android app module build configuration.
 *
 * AGENT_ANDROID — Sprint 11: Android Gradle project scaffold
 * AGENT_ANDROID — Sprint 11: JNI integration (RustBridge.kt)
 * AGENT_ANDROID — Sprint 11: Room database setup
 * AGENT_ANDROID — Sprint 11: ScannerService
 * AGENT_ANDROID — Sprint 14: Release signing setup (S14-T3)
 */
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

val isReleaseTask = gradle.startParameter.taskNames.any { it.contains("Release", ignoreCase = true) }

// Address of the licensing service. A release without the right one could not activate any license.
val licensingServiceUrl = System.getenv("LICENSING_SERVICE_URL").orEmpty().trimEnd('/')
if (isReleaseTask && !licensingServiceUrl.startsWith("https://")) {
    throw GradleException("Release build requires LICENSING_SERVICE_URL, the https:// address of the licensing service.")
}

android {
    namespace = "com.phishguard"
    compileSdk = 35
    ndkVersion = "30.0.14904198"

    defaultConfig {
        applicationId = "com.phishguard"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "0.2.0-rc1"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // NDK ABI filters for the Rust .so library
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64", "x86")
        }

        buildConfigField("String", "LICENSING_SERVICE_URL", "\"$licensingServiceUrl\"")
    }

    // ── Signing configuration (S14-T3) ────────────────────────────────────────
    signingConfigs {
        create("release") {
            val ksPath = System.getenv("PHISHGUARD_KEYSTORE_PATH")
            val ksPass = System.getenv("PHISHGUARD_KEYSTORE_PASSWORD")
            val ksAlias = System.getenv("PHISHGUARD_KEY_ALIAS")
            val ksKeyPass = System.getenv("PHISHGUARD_KEY_PASSWORD")

            if (isReleaseTask && (ksPath.isNullOrBlank() || ksPass.isNullOrBlank() || ksAlias.isNullOrBlank() || ksKeyPass.isNullOrBlank())) {
                throw GradleException(
                    "Release build requires PHISHGUARD_KEYSTORE_PATH, PHISHGUARD_KEYSTORE_PASSWORD, PHISHGUARD_KEY_ALIAS, and PHISHGUARD_KEY_PASSWORD environment variables."
                )
            }

            if (!ksPath.isNullOrBlank()) {
                val ksFile = file(ksPath)
                if (isReleaseTask && !ksFile.exists()) {
                    throw GradleException("Release keystore file not found at PHISHGUARD_KEYSTORE_PATH=$ksPath")
                }
                if (ksFile.exists()) {
                    storeFile = ksFile
                    storePassword = ksPass
                    keyAlias = ksAlias
                    keyPassword = ksKeyPass
                }
            }
        }
    }

    // ── Build flavors: debug + release ───────────────────────────────────────
    buildTypes {
        debug {
            isMinifyEnabled = false
            isDebuggable = true
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            buildConfigField("String", "LICENSING_SERVICE_URL", "\"${licensingServiceUrl.ifEmpty { "http://10.0.2.2:8080" }}\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("release")
        }
    }

    // ── Compile options ──────────────────────────────────────────────────────
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    // ── Unit test configuration ──────────────────────────────────────────────
    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            it.maxHeapSize = "2g"
        }
    }

    // ── Build features ───────────────────────────────────────────────────────
    buildFeatures {
        compose = true
        buildConfig = true
    }


    // ── Source sets ──────────────────────────────────────────────────────────
    sourceSets {
        getByName("main") {
            jniLibs.srcDirs("src/main/jniLibs")
        }
    }

    // ── Packaging ────────────────────────────────────────────────────────────
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
        // Exclude Rust WASM artifacts from Android build
        jniLibs {
            useLegacyPackaging = true
        }
    }
}

// ── Dependencies ─────────────────────────────────────────────────────────────
dependencies {
    // ── Compose BOM ──────────────────────────────────────────────────────────
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    // Compose UI
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.compose.ui:ui-text-google-fonts") // UI Enhancement: Inter font
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")

    // Activity Compose
    implementation("androidx.activity:activity-compose:1.9.3")

    // Lifecycle + ViewModel
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")

    // Navigation Compose
    implementation("androidx.navigation:navigation-compose:2.8.5")

    // ── Room Database ────────────────────────────────────────────────────────
    val roomVersion = "2.6.1"
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // ── Kotlin Coroutines ────────────────────────────────────────────────────
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")

    // ── JSON serialization ───────────────────────────────────────────────────
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")

    // ── Core KTX ─────────────────────────────────────────────────────────────
    implementation("androidx.core:core-ktx:1.15.0")

    // ── WorkManager (for background scanning) ────────────────────────────────
    implementation("androidx.work:work-runtime-ktx:2.10.0")

    // ── CameraX (for QR scanner — S12-T2) ────────────────────────────────────
    val cameraXVersion = "1.5.0"
    implementation("androidx.camera:camera-core:$cameraXVersion")
    implementation("androidx.camera:camera-camera2:$cameraXVersion")
    implementation("androidx.camera:camera-lifecycle:$cameraXVersion")
    implementation("androidx.camera:camera-view:$cameraXVersion")

    // ── Guava (required by CameraX/ML Kit) ──────────────────────────────────
    implementation("com.google.guava:guava:33.4.0-android")

    // ── ML Kit Barcode Scanning (offline model — S12-T2) ─────────────────────
    implementation("com.google.mlkit:barcode-scanning:17.3.0")

    // ── Coil (for gallery image loading — S12-T2) ────────────────────────────
    implementation("io.coil-kt:coil-compose:2.7.0")

    // ── LeakCanary (memory leak detection — debug only, S14-T1) ──────────────
    debugImplementation("com.squareup.leakcanary:leakcanary-android:2.14")

    // ── Testing ──────────────────────────────────────────────────────────────
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    testImplementation("app.cash.turbine:turbine:1.2.0")
    testImplementation("io.mockk:mockk:1.13.14")
    testImplementation("org.mockito:mockito-core:5.16.1")
    testImplementation("org.mockito.kotlin:mockito-kotlin:5.4.0")
    testImplementation("androidx.test.ext:junit-ktx:1.2.1")
    testImplementation("androidx.test:core-ktx:1.6.1")
    testImplementation("org.robolectric:robolectric:4.14.1")


    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")

    // ── Material Components (for XML layouts) ──────────────────────────────
    implementation("com.google.android.material:material:1.12.0")
}

// ── Task: Build Rust native libraries for Android ───────────────────────────
// This task invokes cargo-ndk to cross-compile pg-ffi for all Android targets.
// Requires: cargo install cargo-ndk, Android NDK installed.
// Usage: ./gradlew buildRustLibraries
tasks.register<Exec>("buildRustLibraries") {
    description = "Cross-compile Rust native libraries for Android via cargo-ndk"
    workingDir = file("../../")

    val ndkDir = android.ndkDirectory.absolutePath
    environment("ANDROID_NDK_HOME", ndkDir)

    commandLine(
        "cargo", "ndk",
        "--target", "arm64-v8a",
        "--target", "armeabi-v7a",
        "--target", "x86_64",
        "--target", "x86",
        "--output-dir", "${projectDir}/src/main/jniLibs",
        "--", "build", "--release", "-p", "pg-ffi", "--features", "android"
    )
}
