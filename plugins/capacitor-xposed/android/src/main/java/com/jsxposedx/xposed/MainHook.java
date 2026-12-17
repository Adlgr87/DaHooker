package com.jsxposedx.xposed;

import android.app.Activity;
import android.app.ActivityThread;
import android.app.Application;
import android.app.Dialog;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInfoFlags;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.net.URL;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;

import de.robv.android.xposed.IXposedHookLoadPackage;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import de.robv.android.xposed.XposedHelpers;
import de.robv.android.xposed.callbacks.XC_LoadPackage.LoadPackageParam;

/**
 * DaHooker — real Xposed hook entry point (legacy API 82).
 *
 * Loaded by LSPosed / Vector / classic Xposed through `assets/xposed_init`.
 *
 * Scope model: the module runs inside every process of the app's LSPosed scope.
 * It acts on:
 *   - this app's own process (`com.jsxposedx.web`), so the UI can read state;
 *   - any explicit target package configured by the user (T1.1).
 *
 * Configuration is read from `/data/local/tmp/jsxposedx/config.json` (shared
 * between processes, root) falling back to `filesDir/xposed_config.json`.
 */
public class MainHook implements IXposedHookLoadPackage {

    public static final String TAG = "JsxposedXWeb";
    private static final String PACKAGE = "com.jsxposedx.web";
    private static final String SHARED_CONFIG = "/data/local/tmp/jsxposedx/config.json";
    private static final String CONFIG_FILE = "xposed_config.json";
    private static final String STATE_FILE = "xposed_state.json";

    /** Root/manager indicators hidden by {@code hideRoot}. */
    private static final List<String> ROOT_TOKENS = Arrays.asList(
        "magisk", "supersu", "busybox", "topjohnwu", "kernelsu", "apatch", "xposed", "/su");

    /** Framework packages hidden by {@code hideXposed}. */
    private static final List<String> FRAMEWORK_TOKENS = Arrays.asList(
        "xposed", "lsposed", "vector");

    /** Default telemetry hosts blocked by {@code algorithmicTracking}. */
    private static final List<String> DEFAULT_BLOCKED_HOSTS = Arrays.asList(
        "google-analytics.com",
        "firebaseinstallations.googleapis.com",
        "crashlytics.com",
        "app-measurement.com",
        "doubleclick.net",
        "graph.facebook.com");

    /** One overlay view per activity, so repeated launches never stack views. */
    private static final Map<Activity, View> TIPS = new WeakHashMap<>();

    private static class Config {
        boolean hideRoot;
        boolean removeScreenshotDetection;
        boolean removeCaptureDetection;
        boolean hideXposed;
        boolean injectTip;
        boolean removeDialogs;
        boolean removeDialogsStrict;
        boolean algorithmicTracking;
        List<String> hideApps = new ArrayList<>();
        List<String> targets = new ArrayList<>();
        List<String> blockedHosts = new ArrayList<>();
        String modifiedVersion;
    }

    @Override
    public void handleLoadPackage(LoadPackageParam lpparam) throws Throwable {
        if (lpparam == null || lpparam.packageName == null) return;

        Config config = readConfig();
        String pkg = lpparam.packageName;
        boolean isSelf = PACKAGE.equals(pkg);
        boolean isTarget = config.targets.contains(pkg);

        if (!isSelf && !isTarget) return;

        if (isSelf && !isTarget) {
            // Never hide things from our own process: it would break root detection.
            writeState(Collections.emptyList());
            return;
        }

        List<String> applied = new ArrayList<>();

        if (config.hideRoot) {
            hookHideRoot(lpparam);
            applied.add("hideRoot");
        }
        if (config.removeScreenshotDetection || config.removeCaptureDetection) {
            hookScreenshotDetection(lpparam);
            applied.add(config.removeScreenshotDetection && config.removeCaptureDetection
                ? "removeScreenshotDetection+removeCaptureDetection"
                : config.removeScreenshotDetection
                    ? "removeScreenshotDetection"
                    : "removeCaptureDetection");
        }
        if (config.hideXposed || !config.hideApps.isEmpty()
            || (config.modifiedVersion != null && !config.modifiedVersion.isEmpty())) {
            hookPackageManager(lpparam, config);
            applied.add(config.hideXposed ? "hideXposed" : "hideApps/modifiedVersion");
        }
        if (config.injectTip) {
            hookInjectTip(lpparam);
            applied.add("injectTip");
        }
        if (config.removeDialogs) {
            hookRemoveDialogs(lpparam, config.removeDialogsStrict);
            applied.add(config.removeDialogsStrict ? "removeDialogsStrict" : "removeDialogs");
        }
        if (config.algorithmicTracking) {
            hookAlgorithmicTracking(lpparam, config.blockedHosts);
            applied.add("algorithmicTracking");
        }

        writeState(applied);
    }

    // ── hideRoot ──────────────────────────────────────────────────────────────

    private void hookHideRoot(LoadPackageParam lpparam) {
        try {
            XposedHelpers.findAndHookMethod(
                File.class,
                "exists",
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        Object target = param.thisObject;
                        if (!(target instanceof File)) return;
                        String path = ((File) target).getAbsolutePath();
                        if (path == null) return;
                        String lower = path.toLowerCase();

                        // Never hide our own sandbox: legitimate paths live there.
                        if (lower.startsWith("/data/data/" + PACKAGE)
                            || lower.startsWith("/data/user/0/" + PACKAGE)) {
                            return;
                        }

                        if (isRootPath(lower)) {
                            param.setResult(false);
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " hideRoot failed: " + t.getMessage());
        }
    }

    private boolean isRootPath(String lower) {
        for (String token : ROOT_TOKENS) {
            if (lower.contains(token)) return true;
        }
        return lower.endsWith("/su") || lower.endsWith("/su.bin");
    }

    // ── screenshot / capture detection ────────────────────────────────────────

    private void hookScreenshotDetection(LoadPackageParam lpparam) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.view.Window",
                lpparam.classLoader,
                "setFlags",
                int.class,
                int.class,
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        int flags = (int) param.args[0];
                        int mask = (int) param.args[1];
                        if ((mask & WindowManager.LayoutParams.FLAG_SECURE) != 0) {
                            param.args[0] = flags & ~WindowManager.LayoutParams.FLAG_SECURE;
                        }
                    }
                }
            );
            XposedBridge.hookAllMethods(
                XposedHelpers.findClass("android.view.Window", lpparam.classLoader),
                "addFlags",
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        int flags = (int) param.args[0];
                        param.args[0] = flags & ~WindowManager.LayoutParams.FLAG_SECURE;
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " screenshot hook failed: " + t.getMessage());
        }
    }

    // ── PackageManager: one hook for hideXposed + hideApps + modifiedVersion ──

    private void hookPackageManager(LoadPackageParam lpparam, Config config) {
        final Set<String> tokens = new HashSet<>();
        if (config.hideXposed) {
            tokens.addAll(FRAMEWORK_TOKENS);
        }
        final Set<String> hiddenPackages = new HashSet<>(config.hideApps);
        final String version = config.modifiedVersion;

        XC_MethodHook infoHook = new XC_MethodHook() {
            @Override
            protected void beforeHookedMethod(MethodHookParam param) {
                String pkg = (String) param.args[0];
                if (pkg == null) return;
                String lower = pkg.toLowerCase();
                if (hiddenPackages.contains(pkg)
                    || containsToken(lower, tokens)) {
                    param.setThrowable(new PackageManager.NameNotFoundException(pkg));
                }
            }

            @Override
            protected void afterHookedMethod(MethodHookParam param) {
                if (version == null || version.isEmpty()) return;
                Object result = param.getResult();
                if (result instanceof PackageInfo) {
                    ((PackageInfo) result).versionName = version;
                }
            }
        };

        try {
            XposedHelpers.findAndHookMethod(
                "android.app.ApplicationPackageManager", lpparam.classLoader,
                "getPackageInfo", String.class, int.class, infoHook);
        } catch (Throwable t) {
            XposedBridge.log(TAG + " getPackageInfo(int) failed: " + t.getMessage());
        }

        if (Build.VERSION.SDK_INT >= 33) {
            try {
                XposedHelpers.findAndHookMethod(
                    "android.app.ApplicationPackageManager", lpparam.classLoader,
                    "getPackageInfo", String.class, PackageInfoFlags.class, infoHook);
            } catch (Throwable t) {
                XposedBridge.log(TAG + " getPackageInfo(flags) failed: " + t.getMessage());
            }
        }

        XC_MethodHook listHook = new XC_MethodHook() {
            @Override
            protected void afterHookedMethod(MethodHookParam param) {
                Object result = param.getResult();
                if (!(result instanceof List)) return;
                List<?> list = (List<?>) result;
                List<Object> filtered = new ArrayList<>();
                for (Object item : list) {
                    if (item instanceof PackageInfo) {
                        String pkg = ((PackageInfo) item).packageName;
                        if (pkg != null && (hiddenPackages.contains(pkg)
                            || containsToken(pkg.toLowerCase(), tokens))) {
                            continue;
                        }
                    }
                    filtered.add(item);
                }
                param.setResult(filtered);
            }
        };

        try {
            XposedHelpers.findAndHookMethod(
                "android.app.ApplicationPackageManager", lpparam.classLoader,
                "getInstalledPackages", int.class, listHook);
        } catch (Throwable t) {
            XposedBridge.log(TAG + " getInstalledPackages(int) failed: " + t.getMessage());
        }

        if (Build.VERSION.SDK_INT >= 33) {
            try {
                XposedHelpers.findAndHookMethod(
                    "android.app.ApplicationPackageManager", lpparam.classLoader,
                    "getInstalledPackages", PackageInfoFlags.class, listHook);
            } catch (Throwable t) {
                XposedBridge.log(TAG + " getInstalledPackages(flags) failed: " + t.getMessage());
            }
        }
    }

    private boolean containsToken(String lower, Set<String> tokens) {
        for (String token : tokens) {
            if (lower.contains(token)) return true;
        }
        return false;
    }

    // ── injectTip ─────────────────────────────────────────────────────────────

    private void hookInjectTip(LoadPackageParam lpparam) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.app.Activity",
                lpparam.classLoader,
                "onCreate",
                Bundle.class,
                new XC_MethodHook() {
                    @Override
                    protected void afterHookedMethod(MethodHookParam param) {
                        Object self = param.thisObject;
                        if (self instanceof Activity) {
                            showTip((Activity) self);
                        }
                    }
                }
            );
            XposedHelpers.findAndHookMethod(
                "android.app.Activity",
                lpparam.classLoader,
                "onDestroy",
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        Object self = param.thisObject;
                        if (self instanceof Activity) {
                            removeTip((Activity) self);
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " injectTip failed: " + t.getMessage());
        }
    }

    private void showTip(final Activity activity) {
        final String text = "DaHooker · hooking activo";
        try {
            // Permission is checked against the DaHooker context, not the hooked activity.
            Application app = (Application) ActivityThread.currentApplication();
            if (app != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && Settings.canDrawOverlays(app)) {
                WindowManager wm = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
                if (wm != null) {
                    TextView view = new TextView(app);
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
                    TIPS.put(activity, view);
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
            XposedBridge.log(TAG + " showTip failed: " + t.getMessage());
        }
    }

    private void removeTip(Activity activity) {
        View view = TIPS.remove(activity);
        if (view == null) return;
        try {
            if (view.isAttachedToWindow()) {
                Application app = (Application) ActivityThread.currentApplication();
                if (app != null) {
                    WindowManager wm = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
                    if (wm != null) {
                        wm.removeView(view);
                    }
                }
            }
        } catch (Throwable t) {
            XposedBridge.log(TAG + " removeTip failed: " + t.getMessage());
        }
    }

    // ── removeDialogs ─────────────────────────────────────────────────────────

    private void hookRemoveDialogs(LoadPackageParam lpparam, final boolean strict) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.app.Dialog",
                lpparam.classLoader,
                "show",
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        if (strict) {
                            param.setResult(null);
                            return;
                        }
                        // Default: keep user-facing alerts (permissions, errors, WebView).
                        Object self = param.thisObject;
                        if (self instanceof Dialog) {
                            String name = self.getClass().getName().toLowerCase();
                            if (name.contains("alertdialog") || name.contains("alert")) {
                                return;
                            }
                        }
                        param.setResult(null);
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " removeDialogs failed: " + t.getMessage());
        }
    }

    // ── algorithmicTracking ───────────────────────────────────────────────────

    private void hookAlgorithmicTracking(LoadPackageParam lpparam, List<String> hosts) {
        final List<String> blocked = new ArrayList<>();
        if (hosts != null) {
            for (String host : hosts) {
                if (host != null && !host.trim().isEmpty()) {
                    blocked.add(host.trim().toLowerCase());
                }
            }
        }
        if (blocked.isEmpty()) {
            blocked.addAll(DEFAULT_BLOCKED_HOSTS);
        }
        try {
            XposedHelpers.findAndHookMethod(
                "java.net.URL",
                lpparam.classLoader,
                "openConnection",
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        Object target = param.thisObject;
                        if (!(target instanceof URL)) return;
                        String host = ((URL) target).getHost();
                        if (host == null) return;
                        String lower = host.toLowerCase();
                        for (String blockedHost : blocked) {
                            if (lower.equals(blockedHost) || lower.endsWith("." + blockedHost)) {
                                param.setThrowable(
                                    new IOException("blocked by DaHooker: " + host));
                                return;
                            }
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " algorithmicTracking failed: " + t.getMessage());
        }
    }

    // ── config / state persistence ────────────────────────────────────────────

    private File filesDir() {
        Application app = (Application) ActivityThread.currentApplication();
        return app.getFilesDir();
    }

    private Config readConfig() {
        Config config = new Config();
        String json = readSharedConfig();
        if (json == null) {
            json = readFile(new File(filesDir(), CONFIG_FILE));
        }
        if (json == null) return config;
        try {
            JSONObject object = new JSONObject(json);
            config.hideRoot = object.optBoolean("hideRoot", false);
            config.removeScreenshotDetection = object.optBoolean("removeScreenshotDetection", false);
            config.hideXposed = object.optBoolean("hideXposed", false);
            config.injectTip = object.optBoolean("injectTip", false);
            config.removeDialogs = object.optBoolean("removeDialogs", false);
            config.removeDialogsStrict = object.optBoolean("removeDialogsStrict", false);
            config.removeCaptureDetection = object.optBoolean("removeCaptureDetection", false);
            config.algorithmicTracking = object.optBoolean("algorithmicTracking", false);
            config.modifiedVersion = object.optString("modifiedVersion", null);
            config.hideApps = toStringList(object.optJSONArray("hideApps"));
            config.targets = toStringList(object.optJSONArray("targets"));
            config.blockedHosts = toStringList(object.optJSONArray("blockedHosts"));
        } catch (Throwable t) {
            XposedBridge.log(TAG + " readConfig failed: " + t.getMessage());
        }
        return config;
    }

    private List<String> toStringList(JSONArray array) {
        List<String> list = new ArrayList<>();
        if (array == null) return list;
        for (int i = 0; i < array.length(); i++) {
            list.add(array.optString(i, ""));
        }
        return list;
    }

    private String readSharedConfig() {
        try {
            return readFile(new File(SHARED_CONFIG));
        } catch (Throwable t) {
            return null;
        }
    }

    private String readFile(File file) {
        try {
            if (!file.exists()) return null;
            StringBuilder builder = new StringBuilder();
            try (FileReader reader = new FileReader(file)) {
                char[] buffer = new char[4096];
                int read;
                while ((read = reader.read(buffer)) != -1) {
                    builder.append(buffer, 0, read);
                }
            }
            return builder.toString();
        } catch (Throwable t) {
            return null;
        }
    }

    private void writeState(List<String> applied) {
        try {
            JSONObject json = new JSONObject();
            json.put("module", "DaHooker");
            json.put("package", PACKAGE);
            json.put("hooks", new JSONArray(applied));
            json.put("time", System.currentTimeMillis());
            File file = new File(filesDir(), STATE_FILE);
            try (FileWriter writer = new FileWriter(file, false)) {
                writer.write(json.toString());
            }
        } catch (Throwable t) {
            XposedBridge.log(TAG + " writeState failed: " + t.getMessage());
        }
    }
}
