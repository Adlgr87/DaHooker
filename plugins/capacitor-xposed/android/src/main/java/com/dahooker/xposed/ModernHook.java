package com.dahooker.xposed;

import android.app.Activity;
import android.app.Dialog;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.IOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;

import io.github.libxposed.api.XposedInterface;
import io.github.libxposed.api.XposedModule;
import io.github.libxposed.api.XposedModuleInterface.PackageLoadedParam;

/**
 * Modern libxposed API 102 entry point for LSPosed 2.x and Vector.
 *
 * Registered through `META-INF/xposed/java_init.list` (resources, not assets).
 * Mirrors the hooks implemented by {@link MainHook} (legacy API 82) using the
 * type-safe {@link XposedModule} lifecycle.
 */
public class ModernHook extends XposedModule {

    private static final String TAG = "DaHooker102";
    private static final String PACKAGE = "com.dahooker.app";
    private File appFilesDir;
    private final Map<Activity, View> overlays = new WeakHashMap<>();

    private static class Config {
        boolean hideRoot;
        boolean removeScreenshotDetection;
        boolean hideXposed;
        List<String> hideApps = new ArrayList<>();
        String modifiedVersion;
        boolean injectTip;
        boolean removeDialogs;
        boolean removeCaptureDetection;
        boolean algorithmicTracking;
        /** Other packages this module should hook, written by the app UI. */
        List<String> hookTargets = new ArrayList<>();
    }

    @Override
    public void onPackageLoaded(PackageLoadedParam param) {
        if (!param.isFirstPackage()) return;
        boolean self = PACKAGE.equals(param.getPackageName());
        if (self && param.getApplicationInfo() != null) {
            appFilesDir = new File(param.getApplicationInfo().dataDir, "files");
        }

        Config config = readConfig();
        Set<String> targets = targetPackages(config);
        if (!targets.contains(param.getPackageName())) return;

        List<String> applied = new ArrayList<>();
        ClassLoader cl = param.getDefaultClassLoader();

        try {
            if (config.hideRoot) {
                hookHideRoot(cl);
                applied.add("hideRoot");
            }
            if (config.removeScreenshotDetection) {
                hookScreenshot(cl);
                applied.add("removeScreenshotDetection");
            }
            if (config.removeCaptureDetection) {
                hookScreenshot(cl);
                applied.add("removeCaptureDetection");
            }
            if (config.hideXposed) {
                hookHideFramework(cl);
                applied.add("hideXposed");
            }
            if (!config.hideApps.isEmpty()) {
                hookHideApps(cl, config.hideApps);
                applied.add("hideApps");
            }
            if (config.modifiedVersion != null && !config.modifiedVersion.isEmpty()) {
                hookModifiedVersion(cl, config.modifiedVersion);
                applied.add("modifiedVersion");
            }
            if (config.injectTip) {
                hookInjectTip(cl);
                applied.add("injectTip");
            }
            if (config.removeDialogs) {
                hookRemoveDialogs(cl);
                applied.add("removeDialogs");
            }
            if (config.algorithmicTracking) {
                hookTracking(cl);
                applied.add("algorithmicTracking");
            }
        } catch (Throwable t) {
            log(Log.ERROR, TAG, "hook installation failed: " + t.getMessage(), t);
        }

        // State describes the DaHooker process only; foreign packages have their
        // own data directory and must not overwrite it.
        if (self && appFilesDir != null) writeState(applied);
    }

    private void hookHideRoot(ClassLoader cl) throws Exception {
        hook(cl.loadClass("java.io.File").getDeclaredMethod("exists"))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                Object self = chain.getThisObject();
                if (!(self instanceof File)) return chain.proceed();
                String path = ((File) self).getAbsolutePath();
                if (path == null) return chain.proceed();
                String lower = path.toLowerCase();
                if (lower.endsWith("/su")
                    || lower.contains("/magisk")
                    || lower.contains("/xbin/su")
                    || lower.contains("/sbin/su")
                    || lower.contains("busybox")
                    || lower.contains("supersu")
                    || lower.contains("topjohnwu")) {
                    return false;
                }
                return chain.proceed();
            });
    }

    private void hookScreenshot(ClassLoader cl) throws Exception {
        hook(cl.loadClass("android.view.Window")
                .getDeclaredMethod("setFlags", int.class, int.class))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                int flags = (int) chain.getArg(0);
                int mask = (int) chain.getArg(1);
                if ((mask & WindowManager.LayoutParams.FLAG_SECURE) != 0) {
                    chain.getArgs().set(0, flags & ~WindowManager.LayoutParams.FLAG_SECURE);
                }
                return chain.proceed();
            });
    }

    private void hookHideFramework(ClassLoader cl) throws Exception {
        hook(cl.loadClass("android.app.ApplicationPackageManager")
                .getDeclaredMethod("getPackageInfo", String.class, int.class))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                String pkg = (String) chain.getArg(0);
                if (pkg != null && (pkg.toLowerCase().contains("xposed")
                    || pkg.toLowerCase().contains("lsposed")
                    || pkg.toLowerCase().contains("vector")
                    || pkg.toLowerCase().contains("magisk"))) {
                    throw new PackageManager.NameNotFoundException(pkg);
                }
                return chain.proceed();
            });
    }

    private void hookHideApps(ClassLoader cl, List<String> packages) throws Exception {
        hook(cl.loadClass("android.app.ApplicationPackageManager")
                .getDeclaredMethod("getPackageInfo", String.class, int.class))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                String pkg = (String) chain.getArg(0);
                if (pkg != null && packages.contains(pkg)) {
                    throw new PackageManager.NameNotFoundException(pkg);
                }
                return chain.proceed();
            });
    }

    private void hookModifiedVersion(ClassLoader cl, final String version) throws Exception {
        hook(cl.loadClass("android.app.ApplicationPackageManager")
                .getDeclaredMethod("getPackageInfo", String.class, int.class))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                Object info = chain.proceed();
                if (info instanceof PackageInfo) {
                    ((PackageInfo) info).versionName = version;
                }
                return info;
            });
    }

    private void hookInjectTip(ClassLoader cl) throws Exception {
        hook(cl.loadClass("android.app.Activity")
                .getDeclaredMethod("onCreate", Bundle.class))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                Object result = chain.proceed();
                Object self = chain.getThisObject();
                if (self instanceof Activity) {
                    showTip((Activity) self);
                }
                return result;
            });

        hook(cl.loadClass("android.app.Activity").getDeclaredMethod("onDestroy"))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                Object self = chain.getThisObject();
                if (self instanceof Activity) {
                    removeOverlay((Activity) self);
                }
                return chain.proceed();
            });
    }

    private void removeOverlay(Activity activity) {
        View view = overlays.remove(activity);
        if (view == null) return;
        try {
            WindowManager wm = (WindowManager) activity.getSystemService(android.content.Context.WINDOW_SERVICE);
            if (wm != null) wm.removeView(view);
        } catch (Throwable ignored) {
            // The window may already be detached by the framework.
        }
    }

    private void hookRemoveDialogs(ClassLoader cl) throws Exception {
        hook(cl.loadClass("android.app.Dialog").getDeclaredMethod("show"))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> null);
    }

    private void hookTracking(ClassLoader cl) throws Exception {
        hook(cl.loadClass("java.net.URL").getDeclaredMethod("openConnection"))
            .setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE)
            .intercept(chain -> {
                Object self = chain.getThisObject();
                if (!(self instanceof URL)) return chain.proceed();
                String host = ((URL) self).getHost();
                if (host == null) return chain.proceed();
                String lower = host.toLowerCase();
                if (lower.matches(".*(analytics|telemetry|crashlytics|firebase|ads|"
                    + "tracking|metrics|collect|logging|amplitude|mixpanel|segment).*")) {
                    throw new IOException("blocked by DaHooker: " + host);
                }
                return chain.proceed();
            });
    }

    private void showTip(final Activity activity) {
        final String text = "DaHooker · hooking activo";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && Settings.canDrawOverlays(activity)) {
                WindowManager wm =
                    (WindowManager) activity.getSystemService(android.content.Context.WINDOW_SERVICE);
                if (wm != null) {
                    removeOverlay(activity);
                    TextView view = new TextView(activity);
                    view.setText(text);
                    view.setTextColor(0xFFFFFFFF);
                    view.setBackgroundColor(0xCC1976D2);
                    view.setPadding(32, 24, 32, 24);
                    WindowManager.LayoutParams params = new WindowManager.LayoutParams();
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        params.type = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
                    } else {
                        params.type = WindowManager.LayoutParams.TYPE_PHONE;
                    }
                    params.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
                    params.width = WindowManager.LayoutParams.WRAP_CONTENT;
                    params.height = WindowManager.LayoutParams.WRAP_CONTENT;
                    wm.addView(view, params);
                    overlays.put(activity, view);
                    return;
                }
            }
            activity.runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Toast.makeText(activity, text, Toast.LENGTH_SHORT).show();
                    } catch (Throwable ignored) {
                        // Activity may be gone
                    }
                }
            });
        } catch (Throwable t) {
            log(Log.ERROR, TAG, "showTip failed: " + t.getMessage(), t);
        }
    }

    // ── config / state persistence ────────────────────────────────────────────

    private File filesDir() {
        return appFilesDir != null
            ? appFilesDir
            : new File("/data/data/" + PACKAGE + "/files");
    }

    /**
     * Packages the module should touch: DaHooker itself (always, so the UI ↔
     * module round-trip keeps working) plus whatever the user listed as targets.
     */
    private static Set<String> targetPackages(Config config) {
        Set<String> targets = new HashSet<>();
        targets.add(PACKAGE);
        if (config != null && config.hookTargets != null) {
            for (String target : config.hookTargets) {
                if (target != null && !target.trim().isEmpty()) {
                    targets.add(target.trim());
                }
            }
        }
        return targets;
    }

    private Config readConfig() {
        Config config = new Config();
        try {
            File file = appFilesDir != null ? new File(filesDir(), "xposed_config.json") : null;
            if (file == null || !file.exists()) {
                // Hooked into a foreign process; see MainHook.readConfig().
                File foreign = new File("/data/data/" + PACKAGE + "/files", "xposed_config.json");
                if (foreign.exists()) file = foreign;
            }
            if (file == null || !file.exists()) return config;
            StringBuilder builder = new StringBuilder();
            try (FileReader reader = new FileReader(file)) {
                char[] buffer = new char[4096];
                int read;
                while ((read = reader.read(buffer)) != -1) {
                    builder.append(buffer, 0, read);
                }
            }
            JSONObject json = new JSONObject(builder.toString());
            config.hideRoot = json.optBoolean("hideRoot", false);
            config.removeScreenshotDetection = json.optBoolean("removeScreenshotDetection", false);
            config.hideXposed = json.optBoolean("hideXposed", false);
            config.injectTip = json.optBoolean("injectTip", false);
            config.removeDialogs = json.optBoolean("removeDialogs", false);
            config.removeCaptureDetection = json.optBoolean("removeCaptureDetection", false);
            config.algorithmicTracking = json.optBoolean("algorithmicTracking", false);
            config.modifiedVersion = json.optString("modifiedVersion", null);
            JSONArray apps = json.optJSONArray("hideApps");
            if (apps != null) {
                for (int i = 0; i < apps.length(); i++) {
                    config.hideApps.add(apps.getString(i));
                }
            }
            JSONArray targets = json.optJSONArray("hookTargets");
            if (targets != null) {
                for (int i = 0; i < targets.length(); i++) {
                    config.hookTargets.add(targets.getString(i));
                }
            }
        } catch (Throwable t) {
            log(Log.ERROR, TAG, "readConfig failed: " + t.getMessage(), t);
        }
        return config;
    }

    private void writeState(List<String> applied) {
        try {
            JSONObject json = new JSONObject();
            json.put("module", "DaHooker (API 102)");
            json.put("package", PACKAGE);
            json.put("hooks", new JSONArray(applied));
            json.put("pid", android.os.Process.myPid());
            json.put("time", System.currentTimeMillis());
            File file = new File(filesDir(), "xposed_state.json");
            File temporary = new File(filesDir(), "xposed_state.json.tmp");
            try (FileOutputStream stream = new FileOutputStream(temporary, false)) {
                stream.write(json.toString().getBytes(StandardCharsets.UTF_8));
                stream.getFD().sync();
            }
            if (!temporary.renameTo(file)) {
                throw new IOException("Could not atomically replace " + file);
            }
        } catch (Throwable t) {
            log(Log.ERROR, TAG, "writeState failed: " + t.getMessage(), t);
        }
    }
}
