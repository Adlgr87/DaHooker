# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# JsxposedX Web local Capacitor plugins (registered through packageClassList)
-keep class com.jsxposedx.privileges.** { *; }
-keep class com.jsxposedx.xposed.** { *; }

# libxposed API 102: keep the module entry class and rewrite its resource list
# when R8 obfuscates the class name. Required for the api102 release variant.
-keep,allowoptimization,allowobfuscation public class * extends io.github.libxposed.api.XposedModule {
    public <init>();
}
-adaptresourcefilecontents META-INF/xposed/java_init.list

# Xposed APIs are provided by the active framework at runtime.
-dontwarn de.robv.android.xposed.**
-dontwarn io.github.libxposed.api.**
-dontwarn io.github.libxposed.annotation.**

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
