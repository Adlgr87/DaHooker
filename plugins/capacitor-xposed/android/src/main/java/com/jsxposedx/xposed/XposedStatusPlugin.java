package com.jsxposedx.xposed;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Capacitor bridge for the JsxposedX Web Xposed module and device integrations.
 *
 * - detectFrameworks(): scans installed packages for LSPosed / Vector / classic
 *   Xposed / EdXposed / Magisk / KernelSU / APatch / Shizuku / Termux / Frida.
 * - getState()/getConfig()/setConfig(): reads and writes the files the
 *   {@link MainHook} entry point consumes, so the UI can toggle real hooks.
 * - runInTermux(): executes a command inside Termux through its
 *   RunCommandService (requires Termux:Tasker).
 */
@CapacitorPlugin(name = "XposedStatus")
public class XposedStatusPlugin extends Plugin {

    private static final String STATE_FILE = "xposed_state.json";
    private static final String CONFIG_FILE = "xposed_config.json";
    private static final String TERMUX_PACKAGE = "com.termux";
    private static final String TERMUX_SERVICE = "com.termux/com.termux.app.RunCommandService";

    private static final List<String> FRAMEWORK_TOKENS = Arrays.asList(
        "lsposed",
        "vector",
        "xposed",
        "edxposed",
        "magisk",
        "kernelsu",
        "apatch",
        "zygisk",
        "shizuku",
        "termux",
        "frida"
    );

    private static final List<String> FRAMEWORK_LABELS = Arrays.asList(
        "LSPosed", "Vector", "Xposed", "EdXposed", "Magisk", "KernelSU", "APatch", "Zygisk", "Shizuku", "Termux", "Frida"
    );

    @PluginMethod
    public void detectFrameworks(PluginCall call) {
        JSArray result = new JSArray();
        try {
            PackageManager pm = getContext().getPackageManager();
            List<PackageInfo> packages = pm.getInstalledPackages(0);
            for (int i = 0; i < packages.size(); i++) {
                PackageInfo info = packages.get(i);
                String pkg = info.packageName;
                if (pkg == null) continue;
                String lower = pkg.toLowerCase();
                for (int t = 0; t < FRAMEWORK_TOKENS.size(); t++) {
                    if (lower.contains(FRAMEWORK_TOKENS.get(t))) {
                        JSObject entry = new JSObject();
                        entry.put("label", FRAMEWORK_LABELS.get(t));
                        entry.put("package", pkg);
                        entry.put("versionName", info.versionName == null ? "" : info.versionName);
                        entry.put("versionCode", info.versionCode);
                        result.put(entry);
                        break;
                    }
                }
            }
        } catch (Exception e) {
            call.reject("detectFrameworks failed: " + e.getMessage(), e);
            return;
        }
        JSObject response = new JSObject();
        response.put("frameworks", result);
        call.resolve(response);
    }

    @PluginMethod
    public void isPackageInstalled(PluginCall call) {
        String pkg = call.getString("package", "");
        if (pkg.isEmpty()) {
            call.reject("package is required");
            return;
        }
        boolean installed = false;
        String version = null;
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(pkg, 0);
            installed = true;
            version = info.versionName;
        } catch (PackageManager.NameNotFoundException ignored) {
            // not installed
        } catch (Exception e) {
            call.reject("isPackageInstalled failed: " + e.getMessage(), e);
            return;
        }
        JSObject response = new JSObject();
        response.put("package", pkg);
        response.put("installed", installed);
        response.put("versionName", version == null ? "" : version);
        call.resolve(response);
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("package", "");
        if (pkg.isEmpty()) {
            call.reject("package is required");
            return;
        }
        try {
            Intent intent = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            if (intent == null) {
                call.reject("App is not installed or has no launcher activity: " + pkg);
                return;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("openApp failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject state = readFile(STATE_FILE);
        JSObject response = new JSObject();
        if (state == null) {
            response.put("loaded", false);
            response.put("hooks", new JSArray());
        } else {
            response.put("loaded", true);
            response.put("hooks", state.optJSONArray("hooks") != null
                ? state.optJSONArray("hooks") : new JSArray());
            response.put("time", state.optLong("time", 0));
            response.put("module", state.optString("module", ""));
        }
        call.resolve(response);
    }

    @PluginMethod
    public void getConfig(PluginCall call) {
        JSObject config = readFile(CONFIG_FILE);
        JSObject response = new JSObject();
        response.put("config", config != null ? config : new JSObject());
        call.resolve(response);
    }

    @PluginMethod
    public void setConfig(PluginCall call) {
        JSONObject config = call.getObject("config");
        if (config == null) {
            call.reject("config is required");
            return;
        }
        if (!writeFile(CONFIG_FILE, config.toString())) {
            call.reject("Could not write config");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void runInTermux(PluginCall call) {
        String command = call.getString("command", "");
        if (command.isEmpty()) {
            call.reject("command is required");
            return;
        }
        try {
            if (!isInstalled(TERMUX_PACKAGE)) {
                call.reject("Termux is not installed");
                return;
            }
            String base = "/data/data/" + TERMUX_PACKAGE + "/files";
            JSArray arguments = new JSArray();
            arguments.put("-c");
            arguments.put(command);

            Intent intent = new Intent("com.termux.RUN_COMMAND");
            intent.setComponent(ComponentName.unflattenFromString(TERMUX_SERVICE));
            intent.putExtra("RUN_COMMAND_PATH", base + "/usr/bin/bash");
            intent.putExtra("RUN_COMMAND_ARGUMENTS", arguments.toString());
            intent.putExtra("RUN_COMMAND_WORKDIR", base + "/home");
            intent.putExtra("RUN_COMMAND_BACKGROUND", true);
            intent.putExtra("RUN_COMMAND_SESSION_ACTION", "0");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (getContext().checkSelfPermission("com.termux.permission.RUN_COMMAND")
                != PackageManager.PERMISSION_GRANTED) {
                call.reject("Missing permission com.termux.permission.RUN_COMMAND");
                return;
            }

            getContext().startService(intent);
            JSObject response = new JSObject();
            response.put("queued", true);
            call.resolve(response);
        } catch (Exception e) {
            call.reject("runInTermux failed: " + e.getMessage(), e);
        }
    }

    private boolean isInstalled(String pkg) {
        try {
            getContext().getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private JSObject readFile(String name) {
        try {
            File file = new File(getContext().getFilesDir(), name);
            if (!file.exists()) return null;
            StringBuilder builder = new StringBuilder();
            try (FileReader reader = new FileReader(file)) {
                char[] buffer = new char[4096];
                int read;
                while ((read = reader.read(buffer)) != -1) {
                    builder.append(buffer, 0, read);
                }
            }
            return new JSObject(builder.toString());
        } catch (Exception e) {
            return null;
        }
    }

    private boolean writeFile(String name, String content) {
        try {
            File file = new File(getContext().getFilesDir(), name);
            try (FileWriter writer = new FileWriter(file, false)) {
                writer.write(content);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
