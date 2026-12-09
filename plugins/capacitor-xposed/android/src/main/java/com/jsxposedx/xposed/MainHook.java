package com.jsxposedx.xposed;

import android.app.ActivityThread;
import android.app.Application;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.view.WindowManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.util.ArrayList;
import java.util.List;

import de.robv.android.xposed.IXposedHookLoadPackage;
import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import de.robv.android.xposed.XposedHelpers;
import de.robv.android.xposed.callbacks.XC_LoadPackage.LoadPackageParam;

/**
 * JsxposedX Web — real Xposed hook entry point.
 *
 * Loaded by LSPosed / Vector (or any classic Xposed framework, API 82) through
 * `assets/xposed_init`. The hooks read their configuration from
 * `filesDir/xposed_config.json` (written by the app UI) and report what they
 * applied to `filesDir/xposed_state.json` so the Capacitor UI can show the
 * live module state.
 *
 * Only our own process (`com.jsxposedx.web`) is hooked here, which is what
 * makes the UI ↔ module round-trip possible: when LSPosed/Vector scopes this
 * app, the module runs inside this process and can read/write its files.
 */
public class MainHook implements IXposedHookLoadPackage {

    public static final String TAG = "JsxposedXWeb";
    private static final String PACKAGE = "com.jsxposedx.web";
    private static final String CONFIG_FILE = "xposed_config.json";
    private static final String STATE_FILE = "xposed_state.json";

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
    }

    @Override
    public void handleLoadPackage(LoadPackageParam lpparam) throws Throwable {
        if (lpparam == null || lpparam.packageName == null) return;
        if (!PACKAGE.equals(lpparam.packageName)) return;

        Config config = readConfig();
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

        writeState(applied);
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

    // ── config / state persistence ────────────────────────────────────────────

    private File filesDir() {
        Application app = (Application) ActivityThread.currentApplication();
        return app.getFilesDir();
    }

    private Config readConfig() {
        Config config = new Config();
        try {
            File file = new File(filesDir(), CONFIG_FILE);
            if (!file.exists()) return config;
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
        } catch (Throwable t) {
            XposedBridge.log(TAG + " readConfig failed: " + t.getMessage());
        }
        return config;
    }

    private void writeState(List<String> applied) {
        try {
            JSONObject json = new JSONObject();
            json.put("module", "JsxposedX Web");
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
