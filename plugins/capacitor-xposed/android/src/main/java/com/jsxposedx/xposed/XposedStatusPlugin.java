package com.jsxposedx.xposed;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;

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
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.security.SecureRandom;

/**
 * Capacitor bridge for the DaHooker Xposed module and device integrations.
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
    private static final String TERMUX_RUN_PERMISSION = "com.termux.permission.RUN_COMMAND";
    private static final int TERMUX_PERMISSION_REQUEST_CODE = 1002;
    private static final String TERMUX_RESULT_ACTION = "com.jsxposedx.web.TERMUX_RESULT";
    private static final String TERMUX_EXTRA_ID = "execution_id";
    private static final String TERMUX_EXTRA_TOKEN = "result_token";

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

    private PluginCall pendingTermuxCall;
    private String pendingTermuxCommand;
    private String pendingTermuxOperationId;
    private boolean pendingTermuxWait;
    private int pendingTermuxTimeout;
    private final Map<String, TermuxExecution> termuxExecutions = new HashMap<>();
    private BroadcastReceiver termuxReceiver;
    private int termuxExecutionId = 2000;
    private final SecureRandom termuxRandom = new SecureRandom();

    private static class TermuxExecution {
        PluginCall call;
        String token;
        String operationId;
        String pidFile;
        Handler handler;
        Runnable timeout;
    }

    private void ensureTermuxReceiver() {
        if (termuxReceiver != null) return;
        termuxReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String id = intent.getStringExtra(TERMUX_EXTRA_ID);
                TermuxExecution execution = id == null ? null : termuxExecutions.get(id);
                if (execution == null) return;
                String token = intent.getStringExtra(TERMUX_EXTRA_TOKEN);
                if (token == null || !token.equals(execution.token)) return;
                termuxExecutions.remove(id);
                execution.handler.removeCallbacks(execution.timeout);
                Bundle result = intent.getBundleExtra("result");
                if (result == null) {
                    execution.call.reject("Termux returned no result bundle");
                    return;
                }
                int err = result.getInt("err", -1);
                if (err != 0) {
                    execution.call.reject("Termux error: " + result.getString("errmsg", "unknown error"));
                    return;
                }
                String stdout = result.getString("stdout", "");
                String stderr = result.getString("stderr", "");
                JSObject response = new JSObject();
                response.put("queued", false);
                response.put("stdout", stdout);
                response.put("stderr", stderr);
                response.put("exitCode", result.getInt("exitCode", -1));
                response.put("stdoutTruncated", bundleLength(result, "stdout_original_length") > (stdout == null ? 0 : stdout.length()));
                response.put("stderrTruncated", bundleLength(result, "stderr_original_length") > (stderr == null ? 0 : stderr.length()));
                execution.call.resolve(response);
            }
        };
        IntentFilter filter = new IntentFilter(TERMUX_RESULT_ACTION);
        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(termuxReceiver, filter, Context.RECEIVER_EXPORTED);
        } else {
            getContext().registerReceiver(termuxReceiver, filter);
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (termuxReceiver != null) {
            try {
                getContext().unregisterReceiver(termuxReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered.
            }
            termuxReceiver = null;
        }
        for (TermuxExecution execution : termuxExecutions.values()) {
            execution.handler.removeCallbacks(execution.timeout);
            queueTermuxKill(execution.pidFile);
            execution.call.reject("DaHooker closed before Termux returned");
        }
        termuxExecutions.clear();
        pendingTermuxCall = null;
        pendingTermuxCommand = null;
        pendingTermuxOperationId = null;
        super.handleOnDestroy();
    }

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
        if (state == null || state.optInt("pid", 0) != Process.myPid()) {
            response.put("loaded", false);
            response.put("hooks", new JSArray());
            response.put("stale", state != null);
        } else {
            response.put("loaded", true);
            response.put("hooks", state.optJSONArray("hooks") != null
                ? state.optJSONArray("hooks") : new JSArray());
            response.put("pid", state.optInt("pid", 0));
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
        boolean waitForResult = call.getBoolean("waitForResult", true);
        String executionId = call.getString("executionId", "");
        if (executionId == null || executionId.isEmpty()) {
            executionId = "termux-" + (termuxExecutionId++);
        }
        int timeoutMs = Math.max(1_000, Math.min(600_000, call.getInt("timeoutMs", 120_000)));
        String operationId = call.getString("operationId");
        if (operationId == null || operationId.isEmpty()) {
            operationId = "termux-" + java.util.UUID.randomUUID();
        } else if (!operationId.matches("[A-Za-z0-9_-]{1,128}")) {
            call.reject("Invalid operationId");
            return;
        }
        for (TermuxExecution execution : termuxExecutions.values()) {
            if (operationId.equals(execution.operationId)) {
                call.reject("A Termux execution with this operationId is already active");
                return;
            }
        }
        try {
            if (!isInstalled(TERMUX_PACKAGE)) {
                call.reject("Termux is not installed");
                return;
            }
            if (getContext().checkSelfPermission(TERMUX_RUN_PERMISSION)
                != PackageManager.PERMISSION_GRANTED) {
                if (pendingTermuxCall != null) {
                    call.reject("Another Termux permission request is pending");
                    return;
                }
                pendingTermuxCall = call;
                pendingTermuxCommand = command;
                pendingTermuxOperationId = operationId;
                pendingTermuxWait = waitForResult;
                pendingTermuxTimeout = timeoutMs;
                getActivity().runOnUiThread(() ->
                    getActivity().requestPermissions(
                        new String[] { TERMUX_RUN_PERMISSION },
                        TERMUX_PERMISSION_REQUEST_CODE
                    )
                );
                return;
            }
            startTermuxCommand(call, command, waitForResult, timeoutMs, operationId);
        } catch (Exception e) {
            call.reject("runInTermux failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void cancelTermux(PluginCall call) {
        String executionId = call.getString("executionId", "");
        if (executionId == null || executionId.isEmpty()) {
            call.reject("executionId is required");
            return;
        }
        TermuxExecution execution = termuxExecutions.remove(executionId);
        if (execution != null) {
            execution.handler.removeCallbacks(execution.timeout);
            execution.call.reject("Termux command cancelled");
        }
        if (executionId.equals(pendingTermuxExecutionId) && pendingTermuxCall != null) {
            pendingTermuxCall.reject("Termux command cancelled");
            pendingTermuxCall = null;
            pendingTermuxCommand = null;
            pendingTermuxExecutionId = null;
        }
        call.resolve();
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void handleRequestPermissionsResult(
        int requestCode,
        String[] permissions,
        int[] grantResults
    ) {
        if (requestCode != TERMUX_PERMISSION_REQUEST_CODE) {
            super.handleRequestPermissionsResult(requestCode, permissions, grantResults);
            return;
        }
        PluginCall call = pendingTermuxCall;
        String command = pendingTermuxCommand;
        String operationId = pendingTermuxOperationId;
        boolean waitForResult = pendingTermuxWait;
        int timeoutMs = pendingTermuxTimeout;
        pendingTermuxCall = null;
        pendingTermuxCommand = null;
        pendingTermuxOperationId = null;
        if (call == null) return;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (!granted) {
            call.reject("Termux denied the RUN_COMMAND permission");
            return;
        }
        startTermuxCommand(call, command, waitForResult, timeoutMs, operationId);
    }

    private void startTermuxCommand(
        PluginCall call,
        String command,
        boolean waitForResult,
        int timeoutMs,
        String operationId
    ) {
        Integer startedId = null;
        TermuxExecution startedExecution = null;
        try {
            String base = "/data/data/" + TERMUX_PACKAGE + "/files";
            String pidFile = waitForResult && operationId != null ? termuxPidFile(operationId) : null;
            String effectiveCommand = pidFile != null ? wrapTermuxCommand(command, pidFile) : command;
            String[] arguments = { "-c", effectiveCommand };

            Intent intent = new Intent("com.termux.RUN_COMMAND");
            intent.setComponent(ComponentName.unflattenFromString(TERMUX_SERVICE));
            intent.putExtra("RUN_COMMAND_PATH", base + "/usr/bin/bash");
            intent.putExtra("RUN_COMMAND_ARGUMENTS", arguments);
            intent.putExtra("RUN_COMMAND_WORKDIR", base + "/home");
            intent.putExtra("RUN_COMMAND_BACKGROUND", true);
            intent.putExtra("RUN_COMMAND_SESSION_ACTION", "0");
            intent.putExtra("RUN_COMMAND_COMMAND_LABEL", "DaHooker");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            if (waitForResult) {
                ensureTermuxReceiver();
                int requestCode = termuxExecutionId++;
                String token = Long.toHexString(termuxRandom.nextLong());
                Intent resultIntent = new Intent(TERMUX_RESULT_ACTION)
                    .setPackage(getContext().getPackageName())
                    .putExtra(TERMUX_EXTRA_ID, executionId)
                    .putExtra(TERMUX_EXTRA_TOKEN, token);
                int mutableFlag = Build.VERSION.SDK_INT >= 31
                    ? PendingIntent.FLAG_MUTABLE : 0;
                PendingIntent pendingIntent = PendingIntent.getBroadcast(
                    getContext(),
                    requestCode,
                    resultIntent,
                    PendingIntent.FLAG_ONE_SHOT | mutableFlag
                );
                intent.putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pendingIntent);

                TermuxExecution execution = new TermuxExecution();
                execution.call = call;
                execution.token = token;
                execution.operationId = operationId;
                execution.pidFile = pidFile;
                execution.handler = new Handler(Looper.getMainLooper());
                termuxExecutions.put(executionId, execution);
                startedId = executionId;
                startedExecution = execution;
                execution.timeout = () -> {
                    if (termuxExecutions.remove(id) != null) {
                        queueTermuxKill(pidFile);
                        call.reject("Termux command timed out after " + timeoutMs + " ms");
                    }
                };
                execution.handler.postDelayed(execution.timeout, timeoutMs);
            }

            getContext().startService(intent);
            if (!waitForResult && call != null) {
                JSObject response = new JSObject();
                response.put("queued", true);
                call.resolve(response);
            }
        } catch (Exception e) {
            if (startedId != null && startedExecution != null) {
                termuxExecutions.remove(startedId);
                startedExecution.handler.removeCallbacks(startedExecution.timeout);
            }
            if (call != null) call.reject("runInTermux failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void cancelOperation(PluginCall call) {
        String operationId = call.getString("operationId", "");
        if (pendingTermuxCall != null && operationId.equals(pendingTermuxOperationId)) {
            PluginCall pending = pendingTermuxCall;
            pendingTermuxCall = null;
            pendingTermuxCommand = null;
            pendingTermuxOperationId = null;
            pending.reject("Termux command cancelled before permission returned");
            call.resolve();
            return;
        }
        for (Map.Entry<Integer, TermuxExecution> entry : termuxExecutions.entrySet()) {
            TermuxExecution execution = entry.getValue();
            if (execution.operationId == null || !execution.operationId.equals(operationId)) continue;
            termuxExecutions.remove(entry.getKey());
            execution.handler.removeCallbacks(execution.timeout);
            queueTermuxKill(execution.pidFile);
            execution.call.reject("Termux command cancelled");
            call.resolve();
            return;
        }
        call.reject("Unknown operationId");
    }

    private static String termuxPidFile(String operationId) {
        return "/data/data/" + TERMUX_PACKAGE + "/files/home/.dahooker/termux/" + operationId + ".pid";
    }

    private static String wrapTermuxCommand(String command, String pidFile) {
        return "__dahooker_pid_file=" + shellQuote(pidFile) + "\n"
            + "mkdir -p \"$(dirname \"$__dahooker_pid_file\")\"\n"
            + "printf '%s\\n' \"$$\" > \"$__dahooker_pid_file\"\n"
            + "trap 'rm -f \"$__dahooker_pid_file\"' EXIT\n"
            + command;
    }

    private void queueTermuxKill(String pidFile) {
        if (pidFile == null) return;
        String script = "i=0\n"
            + "while [ ! -f " + shellQuote(pidFile) + " ] && [ \"$i\" -lt 20 ]; do sleep 0.1; i=$((i + 1)); done\n"
            + "if [ -f " + shellQuote(pidFile) + " ]; then\n"
            + "  pid=$(cat " + shellQuote(pidFile) + " 2>/dev/null || true)\n"
            + "  case \"$pid\" in ''|*[!0-9]*) ;; *)\n"
            + "    kill_tree() ( parent=\"$1\"; for stat in /proc/[0-9]*/stat; do "
            + "[ -r \"$stat\" ] || continue; line=$(cat \"$stat\" 2>/dev/null) || continue; "
            + "rest=${line##*) }; set -- $rest; "
            + "[ \"$2\" = \"$parent\" ] || continue; child=${stat#/proc/}; child=${child%/stat}; "
            + "kill_tree \"$child\"; done; kill -TERM \"$parent\" 2>/dev/null || true; "
            + "kill -KILL \"$parent\" 2>/dev/null || true; )\n"
            + "    kill_tree \"$pid\"\n"
            + "  ;; esac\n"
            + "  rm -f " + shellQuote(pidFile) + "\n"
            + "fi";
        startTermuxCommand(null, script, false, 1_000, null);
    }

    private static int bundleLength(Bundle bundle, String key) {
        try {
            String value = bundle.getString(key, "0");
            return value == null ? 0 : Integer.parseInt(value);
        } catch (RuntimeException ignored) {
            return 0;
        }
    }

    private static String shellQuote(String value) {
        return "'" + value.replace("'", "'\\''") + "'";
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
            if (!file.exists() || file.length() > 1024 * 1024) return null;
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
        File directory = getContext().getFilesDir();
        File file = new File(directory, name);
        File temporary = new File(directory, name + ".tmp");
        try {
            try (FileWriter writer = new FileWriter(temporary, false)) {
                writer.write(content);
            }
            try {
                Files.move(
                    temporary.toPath(),
                    file.toPath(),
                    StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING
                );
                return true;
            } catch (java.nio.file.AtomicMoveNotSupportedException e) {
                return Files.move(
                    temporary.toPath(),
                    file.toPath(),
                    StandardCopyOption.REPLACE_EXISTING
                ) != null;
            }
        } catch (Exception e) {
            temporary.delete();
            return false;
        }
    }
}
