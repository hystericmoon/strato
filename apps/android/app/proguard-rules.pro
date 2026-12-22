# Strato Production R8 / ProGuard Configuration

-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Moshi Codegen Adapters & DTOs
-keep @com.squareup.moshi.JsonClass class app.strato.** { *; }
-keep class app.strato.data.remote.*JsonAdapter {
    public <init>(com.squareup.moshi.Moshi);
}
-keepclassmembers class * extends com.squareup.moshi.JsonAdapter {
    public <init>(com.squareup.moshi.Moshi);
}
-dontwarn com.squareup.moshi.kotlin.reflect.**

# WorkManager Worker & Lifecycle
-keep class app.strato.sync.SyncWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Room Database & Generated Implementations
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class app.strato.data.local.** { *; }
-dontwarn androidx.room.paging.**

# Tink (security-crypto) refers to compile-time only annotations
-dontwarn com.google.errorprone.annotations.**

# OkHttp / Conscrypt optional platform classes
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Strip verbose/debug logs in minified release builds
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
}
