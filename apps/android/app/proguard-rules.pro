# Strato Production R8 / ProGuard Configuration

-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Moshi Codegen Adapters & DTOs
-keep @com.squareup.moshi.JsonClass class com.example.data.remote.** { *; }
-keep class com.example.data.remote.*JsonAdapter {
    public <init>(com.squareup.moshi.Moshi);
}
-keepclassmembers class * extends com.squareup.moshi.JsonAdapter {
    public <init>(com.squareup.moshi.Moshi);
}
-dontwarn com.squareup.moshi.kotlin.reflect.**

# WorkManager Worker & Lifecycle
-keep class com.example.sync.SyncWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Room Database & Generated Implementations
-keep class * extends androidx.room.RoomDatabase
-keep @androidx.room.Entity class com.example.data.local.** { *; }
-dontwarn androidx.room.paging.**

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
