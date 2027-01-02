package com.dahooker.xposed;

import android.app.Activity;
import android.app.Application;
import android.app.Dialog;
import android.content.Context;
import android.content.pm.PackageInfo;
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

import de.robv.android.xposed.IXposedHookLoadPackage;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import de.robv.android.xposed.XposedHelpers;
import de.robv.android.xposed.callbacks.XC_LoadPackage.LoadPackageParam;

/**
 * DaHooker — real Xposed hook entry point.
 *
 * Loaded by LSPosed / Vector (or any classic Xposed framework, API 82) through
 * `assets/xposed_init`. The hooks read their configuration from
 * `filesDir/xposed_config.json` (written by the app UI) and report what they
 * applied to `filesDir/xposed_state.json` so the Capacitor UI can show the
 * live module state.
 *
 * Only our own process (`com.dahooker.app`) is hooked here, which is what
 * makes the UI ↔ module round-trip possible: when LSPosed/Vector scopes this
 * app, the module runs inside this process and can read/write its files.
 */
public class MainHook implements IXposedHookLoadPackage {

    public static final String TAG = "DaHooker";
    private static final String PACKAGE = "com.dahooker.app";
    private static final String CONFIG_FILE = "xposed_config.json";
    private static final String STATE_FILE = "xposed_state.json";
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
    public void handleLoadPackage(LoadPackageParam lpparam) throws Throwable {
        if (lpparam == null || lpparam.packageName == null) return;
        boolean self = PACKAGE.equals(lpparam.packageName);
        if (self && lpparam.appInfo != null && lpparam.appInfo.dataDir != null) {
            appFilesDir = new File(lpparam.appInfo.dataDir, "files");
        }

        Config config = readConfig();
        if (!targetPackages(config).contains(lpparam.packageName)) return;

        List<String> applied = new ArrayList<>();

        if (config.hideRoot) {
            hookHideRoot(lpparam);
            applied.add("hideRoot");
        }
        if (config.removeScreenshotDetection) {
            hookScreenshotDetection(lpparam);
            applied.add("removeScreenshotDetection");
        }
        if (config.removeCaptureDetection) {
            hookScreenshotDetection(lpparam);
            applied.add("removeCaptureDetection");
        }
        if (config.hideXposed) {
            hookHideFramework(lpparam, "xposed");
            hookHideFramework(lpparam, "lsposed");
            hookHideFramework(lpparam, "vector");
            hookHideFramework(lpparam, "magisk");
            applied.add("hideXposed");
        }
        if (!config.hideApps.isEmpty()) {
            hookHideApps(lpparam, config.hideApps);
            applied.add("hideApps");
        }
        if (config.modifiedVersion != null && !config.modifiedVersion.isEmpty()) {
            hookModifiedVersion(lpparam, config.modifiedVersion);
            applied.add("modifiedVersion");
        }
        if (config.injectTip) {
            hookInjectTip(lpparam);
            applied.add("injectTip");
        }
        if (config.removeDialogs) {
            hookRemoveDialogs(lpparam);
            applied.add("removeDialogs");
        }
        if (config.algorithmicTracking) {
            hookAlgorithmicTracking(lpparam);
            applied.add("algorithmicTracking");
        }

        // State describes the DaHooker process only; foreign packages have their
        // own data directory and must not overwrite it.
        if (self && appFilesDir != null) writeState(applied);
    }

    // ── hideRoot: make well-known root paths look absent ───────────────────────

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
                        if (lower.endsWith("/su")
                            || lower.contains("/magisk")
                            || lower.contains("/xbin/su")
                            || lower.contains("/sbin/su")
                            || lower.contains("busybox")
                            || lower.contains("supersu")
                            || lower.contains("topjohnwu")) {
                            param.setResult(false);
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " hideRoot failed: " + t.getMessage());
        }
    }

    // ── removeScreenshotDetection / removeCaptureDetection: clear FLAG_SECURE ─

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
                            // Strip FLAG_SECURE so the window can be captured.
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

    // ── hideXposed: hide framework packages from PackageManager ───────────────

    private void hookHideFramework(LoadPackageParam lpparam, String token) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.app.ApplicationPackageManager",
                lpparam.classLoader,
                "getPackageInfo",
                String.class,
                int.class,
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        String pkg = (String) param.args[0];
                        if (pkg != null && pkg.toLowerCase().contains(token)) {
                            param.setThrowable(new PackageManager.NameNotFoundException(pkg));
                        }
                    }
                }
            );
            XposedHelpers.findAndHookMethod(
                "android.app.ApplicationPackageManager",
                lpparam.classLoader,
                "getInstalledPackages",
                int.class,
                new XC_MethodHook() {
                    @Override
                    protected void afterHookedMethod(MethodHookParam param) {
                        Object result = param.getResult();
                        if (!(result instanceof List)) return;
                        List<?> list = (List<?>) result;
                        List<Object> filtered = new ArrayList<>();
                        for (Object item : list) {
                            if (item instanceof PackageInfo) {
                                String pkg = ((PackageInfo) item).packageName;
                                if (pkg != null && pkg.toLowerCase().contains(token)) {
                                    continue;
                                }
                            }
                            filtered.add(item);
                        }
                        param.setResult(filtered);
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " hideXposed(" + token + ") failed: " + t.getMessage());
        }
    }

    // ── hideApps: hide selected packages from PackageManager ──────────────────

    private void hookHideApps(LoadPackageParam lpparam, List<String> packages) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.app.ApplicationPackageManager",
                lpparam.classLoader,
                "getPackageInfo",
                String.class,
                int.class,
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        String pkg = (String) param.args[0];
                        if (pkg != null && packages.contains(pkg)) {
                            param.setThrowable(new PackageManager.NameNotFoundException(pkg));
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " hideApps failed: " + t.getMessage());
        }
    }

    // ── modifiedVersion: spoof the reported version name ─────────────────────

    private void hookModifiedVersion(LoadPackageParam lpparam, final String version) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.app.ApplicationPackageManager",
                lpparam.classLoader,
                "getPackageInfo",
                String.class,
                int.class,
                new XC_MethodHook() {
                    @Override
                    protected void afterHookedMethod(MethodHookParam param) {
                        Object result = param.getResult();
                        if (result instanceof PackageInfo) {
                            ((PackageInfo) result).versionName = version;
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " modifiedVersion failed: " + t.getMessage());
        }
    }

    // ── injectTip: floating tip when an activity starts ───────────────────────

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
                        Object activity = param.thisObject;
                        if (activity instanceof Activity) {
                            showTip((Activity) activity);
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
                        if (param.thisObject instanceof Activity) {
                            removeOverlay((Activity) param.thisObject);
                        }
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " injectTip failed: " + t.getMessage());
        }
    }

    private void removeOverlay(Activity activity) {
        View view = overlays.remove(activity);
        if (view == null) return;
        try {
            WindowManager wm = (WindowManager) activity.getSystemService(Context.WINDOW_SERVICE);
            if (wm != null) wm.removeView(view);
        } catch (Throwable ignored) {
            // The window may already be detached by the framework.
        }
    }

    private void showTip(final Activity activity) {
        final String text = "DaHooker · hooking activo";
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && Settings.canDrawOverlays(activity)) {
                WindowManager wm =
                    (WindowManager) activity.getSystemService(Context.WINDOW_SERVICE);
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
            XposedBridge.log(TAG + " showTip failed: " + t.getMessage());
        }
    }

    // ── removeDialogs: never show framework dialogs ──────────────────────────

    private void hookRemoveDialogs(LoadPackageParam lpparam) {
        try {
            XposedHelpers.findAndHookMethod(
                "android.app.Dialog",
                lpparam.classLoader,
                "show",
                new XC_MethodHook() {
                    @Override
                    protected void beforeHookedMethod(MethodHookParam param) {
                        // Skip the original show() entirely.
                        param.setResult(null);
                    }
                }
            );
        } catch (Throwable t) {
            XposedBridge.log(TAG + " removeDialogs failed: " + t.getMessage());
        }
    }

    // ── algorithmicTracking: block telemetry endpoints in-process ─────────────

    private void hookAlgorithmicTracking(LoadPackageParam lpparam) {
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
                        if (lower.matches(".*(analytics|telemetry|crashlytics|firebase|ads|"
                            + "tracking|metrics|collect|logging|amplitude|mixpanel|segment).*")) {
                            param.setThrowable(
                                new IOException("blocked by DaHooker: " + host)
                            );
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
        return appFilesDir;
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
            File file = appFilesDir != null ? new File(filesDir(), CONFIG_FILE) : null;
            if (file == null || !file.exists()) {
                // Hooked into a foreign process: this process cannot see our
                // private files dir unless the framework grants it. Try the
                // absolute path (works under root / system-privileged hosts)
                // before giving up.
                File foreign = new File("/data/data/" + PACKAGE + "/files", CONFIG_FILE);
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
            XposedBridge.log(TAG + " readConfig failed: " + t.getMessage());
        }
        return config;
    }

    private void writeState(List<String> applied) {
        try {
            JSONObject json = new JSONObject();
            json.put("module", "DaHooker");
            json.put("package", PACKAGE);
            json.put("hooks", new JSONArray(applied));
            json.put("pid", android.os.Process.myPid());
            json.put("time", System.currentTimeMillis());
            if (appFilesDir == null) throw new IOException("App files directory unavailable");
            File file = new File(filesDir(), STATE_FILE);
            File temporary = new File(filesDir(), STATE_FILE + ".tmp");
            try (FileOutputStream stream = new FileOutputStream(temporary, false)) {
                stream.write(json.toString().getBytes(StandardCharsets.UTF_8));
                stream.getFD().sync();
            }
            if (!temporary.renameTo(file)) {
                throw new IOException("Could not atomically replace " + file);
            }
        } catch (Throwable t) {
            XposedBridge.log(TAG + " writeState failed: " + t.getMessage());
        }
    }
}
