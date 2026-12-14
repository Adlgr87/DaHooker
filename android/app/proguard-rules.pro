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

# Capacitor plugins: reflection by class name
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public <methods>;
}

# DaHooker local Capacitor plugins (registered through packageClassList)
-keep class com.jsxposedx.privileges.** { *; }
-keep class com.jsxposedx.xposed.** { *; }

# Xposed module entry point (referenced by assets/xposed_init / java_init.list)
-keep class com.jsxposedx.xposed.MainHook { *; }
-keep class com.jsxposedx.xposed.ModernHook { *; }

# Shizuku
-keep class rikka.shizuku.** { *; }

# JSON used through reflection
-keep class org.json.** { *; }

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
