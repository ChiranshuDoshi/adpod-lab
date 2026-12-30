plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// 10.0.2.2 is the host machine seen from the emulator. For a real TV:
//   gradle assembleDebug -PlabUrl=http://192.168.1.20:8080
val labUrl = (findProperty("labUrl") as String?) ?: "http://10.0.2.2:8080"

android {
    namespace = "lab.adpod.tv"
    compileSdk = 36

    defaultConfig {
        applicationId = "lab.adpod.tv"
        minSdk = 23
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("String", "LAB_URL", "\"$labUrl\"")
    }
    buildFeatures { buildConfig = true }
    lint {
        // Media3 ships a notification helper. This app never posts notifications.
        disable += "NotificationPermission"
    }
    compileOptions {
        // The IMA SDK needs desugared Java APIs on older TVs.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { jvmToolchain(17) }

dependencies {
    val media3 = "1.8.0"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-exoplayer-ima:$media3")
    implementation("androidx.media3:media3-ui:$media3")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
    testImplementation("junit:junit:4.13.2")
}
