package com.jsxposedx.privileges;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import rikka.shizuku.Shizuku;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;

/**
 * PrivilegesPlugin — root + Shizuku bridge for JsxposedX Web.
 *
 * Exposes four methods to the Capacitor bridge:
 *   check()                  → { root, shizuku, shizukuRunning, shizukuPermission, sdkInt }
 *   exec({command, args})    → runs a command via Shizuku, root (su) or the normal shell
 *   requestShizukuPermission() → triggers the Shizuku permission dialog
 *   openShizukuApp()         → launches the Shizuku manager app
 *
 * Shizuku is preferred when available: it grants privileged execution without
 * full root. If Shizuku is not installed/running, it falls back to `su`, and
 * finally to a normal (unprivileged) shell so the web UI never crashes.
 */
@CapacitorPlugin(name = "Privileges", requestCodes = { 1001 })
public class PrivilegesPlugin extends Plugin {

    private static final int SHIZUKU_REQUEST_CODE = 1001;
    private static final String SHIZUKU_PACKAGE = "moe.shizuku.privileged.api";

    @PluginMethod
    public void check(PluginCall call) {
        JSObject result = new JSObject();
        result.put("root", isRooted());
        boolean shizukuRunning = isShizukuRunning();
        result.put("shizuku", shizukuRunning);
        result.put("shizukuRunning", shizukuRunning);
        result.put("shizukuPermission", shizukuPermissionState());
        result.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(result);
    }

    @PluginMethod
    public void exec(PluginCall call) {
        String command = call.getString("command", "");
        JSArray args = call.getArray("args", new JSArray());

        if (command == null || command.isEmpty()) {
            call.reject("command is required");
            return;
        }

        final List<String> argList = new ArrayList<>();
        for (int i = 0; i < args.length(); i++) {
            argList.add(args.getString(i));
        }

        new Thread(() -> {
            try {
                Process process;
                String shell;

                if (isShizukuRunning() && shizukuPermissionGranted()) {
                    process = Shizuku.newProcess(buildCommandArray(command, argList), null, null);
                    shell = "shizuku";
                } else if (isRooted()) {
                    String full = argList.isEmpty()
                        ? command
                        : command + " " + String.join(" ", argList);
                    process = new ProcessBuilder("su", "-c", full).start();
                    shell = "root";
                } else {
                    process = new ProcessBuilder(buildCommandArray(command, argList)).start();
                    shell = "normal";
                }

                String stdout = readStream(process.getInputStream());
                String stderr = readStream(process.getErrorStream());
                int exitCode = process.waitFor();

                JSObject result = new JSObject();
                result.put("ok", exitCode == 0);
                result.put("stdout", stdout);
                result.put("stderr", stderr);
                result.put("exitCode", exitCode);
                result.put("shell", shell);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Execution failed: " + e.getMessage(), e);
            }
        }).start();
    }

    @PluginMethod
    public void requestShizukuPermission(PluginCall call) {
        if (!isShizukuInstalled()) {
            JSObject result = new JSObject();
            result.put("granted", false);
            result.put("installed", false);
            call.resolve(result);
            return;
        }
        if (shizukuPermissionGranted()) {
            JSObject result = new JSObject();
            result.put("granted", true);
            result.put("installed", true);
            call.resolve(result);
            return;
        }
        if (!isShizukuRunning()) {
            JSObject result = new JSObject();
            result.put("granted", false);
            result.put("installed", true);
            result.put("running", false);
            call.resolve(result);
            return;
        }
        try {
            Shizuku.requestPermission(SHIZUKU_REQUEST_CODE);
            JSObject result = new JSObject();
            result.put("granted", false);
            result.put("installed", true);
            result.put("running", true);
            result.put("requested", true);
            call.resolve(result);
        } catch (Throwable t) {
            call.reject("Could not request Shizuku permission", t);
        }
    }

    @PluginMethod
    public void openShizukuApp(PluginCall call) {
        try {
            Intent intent = getContext().getPackageManager().getLaunchIntentForPackage(SHIZUKU_PACKAGE);
            if (intent == null) {
                call.reject("Shizuku is not installed");
                return;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open Shizuku: " + e.getMessage(), e);
        }
    }

    private String[] buildCommandArray(String command, List<String> args) {
        String[] array = new String[args.size() + 1];
        array[0] = command;
        for (int i = 0; i < args.size(); i++) {
            array[i + 1] = args.get(i);
        }
        return array;
    }

    private String readStream(InputStream stream) throws Exception {
        StringBuilder builder = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream))) {
            String line;
            while ((line = reader.readLine()) != null) {
                builder.append(line).append('\n');
            }
        }
        return builder.toString();
    }

    private boolean isRooted() {
        String[] paths = {
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/system/sd/xbin/su",
            "/vendor/bin/su",
            "/su/bin/su",
        };
        for (String path : paths) {
            if (new File(path).exists()) {
                return true;
            }
        }
        try {
            Process process = new ProcessBuilder("which", "su")
                .redirectErrorStream(true)
                .start();
            return process.waitFor() == 0;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isShizukuInstalled() {
        try {
            getContext().getPackageManager().getPackageInfo(SHIZUKU_PACKAGE, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private boolean isShizukuRunning() {
        try {
            return Shizuku.pingBinder();
        } catch (Throwable t) {
            return false;
        }
    }

    private boolean shizukuPermissionGranted() {
        try {
            return Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable t) {
            return false;
        }
    }

    private String shizukuPermissionState() {
        if (!isShizukuInstalled() || !isShizukuRunning()) {
            return "unavailable";
        }
        return shizukuPermissionGranted() ? "granted" : "denied";
    }
}
