package com.jsxposedx.privileges;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import rikka.shizuku.Shizuku;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Root + Shizuku bridge with bounded, timeout-aware process execution.
 *
 * Shizuku is preferred when available and permission has been granted. Root
 * is verified by executing `id` through the device's supported `su` syntax;
 * the normal shell is the final fallback.
 */
@CapacitorPlugin(name = "Privileges", requestCodes = { 1001 })
public class PrivilegesPlugin extends Plugin {

    private static final int SHIZUKU_REQUEST_CODE = 1001;
    private static final String SHIZUKU_PACKAGE = "moe.shizuku.privileged.api";
    private static final int DEFAULT_TIMEOUT_MS = 30_000;
    private static final int MAX_TIMEOUT_MS = 600_000;
    private static final int DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;
    private static final int MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

    private static final class ActiveExecution {
        volatile Process process;
        volatile String shell;
        volatile String[] rootPrefix;
        volatile boolean cancelled;
        boolean terminating;
    }

    private PluginCall pendingPermissionCall;
    private final Map<String, ActiveExecution> activeExecutions = new ConcurrentHashMap<>();
    private final Set<ActiveExecution> allExecutions = ConcurrentHashMap.newKeySet();
    private volatile String[] cachedRootPrefix;
    private volatile long cachedRootPrefixAtNanos;
    private static final long ROOT_PREFIX_CACHE_NS = 5_000_000_000L;

    private final Shizuku.OnRequestPermissionResultListener permissionListener =
        (requestCode, grantResult) -> {
            if (requestCode != SHIZUKU_REQUEST_CODE || pendingPermissionCall == null) return;
            PluginCall call = pendingPermissionCall;
            pendingPermissionCall = null;
            JSObject result = new JSObject();
            result.put("granted", grantResult == PackageManager.PERMISSION_GRANTED);
            result.put("installed", true);
            result.put("running", true);
            result.put("requested", true);
            call.resolve(result);
        };

    @Override
    public void load() {
        super.load();
        try {
            Shizuku.addRequestPermissionResultListener(permissionListener);
        } catch (Throwable ignored) {
            // Older Shizuku clients may not expose the listener API.
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            Shizuku.removeRequestPermissionResultListener(permissionListener);
        } catch (Throwable ignored) {
            // Nothing to clean up on older clients.
        }
        if (pendingPermissionCall != null) {
            pendingPermissionCall.reject("DaHooker closed before Shizuku permission returned");
            pendingPermissionCall = null;
        }
        for (ActiveExecution execution : allExecutions) {
            execution.cancelled = true;
            terminateExecution(execution);
        }
        allExecutions.clear();
        activeExecutions.clear();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void check(PluginCall call) {
        new Thread(() -> {
            try {
                cachedRootPrefixAtNanos = 0;
                boolean root = isRooted();
                boolean shizukuRunning = isShizukuRunning();
                JSObject result = new JSObject();
                result.put("root", root);
                result.put("rootVerified", root);
                result.put("shizukuInstalled", isShizukuInstalled());
                result.put("shizuku", shizukuRunning);
                result.put("shizukuRunning", shizukuRunning);
                result.put("shizukuPermission", shizukuPermissionState());
                result.put("sdkInt", Build.VERSION.SDK_INT);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Privilege check failed: " + e.getMessage(), e);
            }
        }, "DaHooker-privilege-check").start();
    }

    @PluginMethod
    public void exec(PluginCall call) {
        String command = call.getString("command", "");
        String executionId = call.getString("executionId", "");
        if (executionId == null || executionId.isEmpty()) {
            executionId = UUID.randomUUID().toString();
        }
        JSArray args = call.getArray("args", new JSArray());
        int timeoutMs = boundedInt(call.getInt("timeoutMs", DEFAULT_TIMEOUT_MS), 1_000, MAX_TIMEOUT_MS);
        int maxOutputBytes = boundedInt(
            call.getInt("maxOutputBytes", DEFAULT_MAX_OUTPUT_BYTES),
            16 * 1024,
            MAX_OUTPUT_BYTES
        );
        String operationId = call.getString("operationId");

        if (command == null || command.trim().isEmpty()) {
            call.reject("command is required");
            return;
        }
        if (command.indexOf('\0') >= 0) {
            call.reject("command must not contain NUL bytes");
            return;
        }

        final List<String> argList = new ArrayList<>();
        for (int i = 0; i < args.length(); i++) {
            String value = args.optString(i, "");
            if (value.indexOf('\0') >= 0) {
                call.reject("arguments must not contain NUL bytes");
                return;
            }
            argList.add(value);
        }

        ActiveExecution execution = new ActiveExecution();
        if (operationId != null && !operationId.isEmpty()) {
            if (!operationId.matches("[A-Za-z0-9_-]{1,128}")) {
                call.reject("Invalid operationId");
                return;
            }
            if (activeExecutions.putIfAbsent(operationId, execution) != null) {
                call.reject("An execution with this operationId is already active");
                return;
            }
        }

        allExecutions.add(execution);
        new Thread(() -> {
            long started = System.nanoTime();
            Process process = null;
            try {
                if (execution.cancelled) {
                    call.reject("Command cancelled", new IOException("Command cancelled"));
                    return;
                }
                String shell;
                if (isShizukuRunning() && shizukuPermissionGranted()) {
                    process = startShizukuProcess(buildCommandArray(command, argList));
                    shell = "shizuku";
                } else {
                    String[] rootPrefix = rootPrefix();
                    if (rootPrefix != null) {
                        List<String> rootCommand = new ArrayList<>(Arrays.asList(rootPrefix));
                        rootCommand.add(buildShellCommand(command, argList));
                        try {
                            process = new ProcessBuilder(rootCommand).start();
                        } catch (Exception error) {
                            cachedRootPrefixAtNanos = 0;
                            throw error;
                        }
                        execution.rootPrefix = rootPrefix;
                        shell = "root";
                    } else {
                        process = new ProcessBuilder(buildCommandArray(command, argList)).start();
                        shell = "normal";
                    }
                }
                execution.process = process;
                execution.shell = shell;
                if (execution.cancelled) terminateExecution(execution);
                process.getOutputStream().close();

                StreamReader stdout = new StreamReader(process.getInputStream(), maxOutputBytes);
                StreamReader stderr = new StreamReader(process.getErrorStream(), maxOutputBytes);
                Thread stdoutThread = new Thread(stdout, "DaHooker-stdout");
                Thread stderrThread = new Thread(stderr, "DaHooker-stderr");
                stdoutThread.start();
                stderrThread.start();

                boolean finished = process.waitFor(timeoutMs, TimeUnit.MILLISECONDS);
                if (!finished) terminateExecution(execution);
                process.waitFor(2, TimeUnit.SECONDS);
                stdoutThread.join(2_000);
                stderrThread.join(2_000);

                long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
                JSObject result = new JSObject();
                result.put("ok", finished && !execution.cancelled && process.exitValue() == 0);
                result.put("stdout", stdout.getText());
                result.put("stderr", stderr.getText());
                result.put("exitCode", cancelled ? -1 : finished ? process.exitValue() : -1);
                result.put("shell", shell);
                result.put("timedOut", !finished && !execution.cancelled);
                result.put("cancelled", execution.cancelled);
                result.put("truncated", stdout.truncated || stderr.truncated);
                result.put("durationMs", durationMs);
                call.resolve(result);
            } catch (Exception e) {
                if (execution.cancelled) {
                    call.reject("Command cancelled", e);
                } else {
                    call.reject("Execution failed: " + e.getMessage(), e);
                }
            } finally {
                if (process != null && process.isAlive()) terminateExecution(execution);
                allExecutions.remove(execution);
                if (operationId != null && !operationId.isEmpty()) activeExecutions.remove(operationId);
            }
        }, "DaHooker-exec").start();
    }

    @PluginMethod
    public void cancelOperation(PluginCall call) {
        String operationId = call.getString("operationId", "");
        ActiveExecution execution = activeExecutions.get(operationId);
        if (execution == null) {
            call.reject("Unknown operationId");
            return;
        }
        execution.cancelled = true;
        terminateExecution(execution);
        call.resolve();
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
            result.put("running", true);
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
        if (pendingPermissionCall != null) {
            call.reject("A Shizuku permission request is already pending");
            return;
        }
        pendingPermissionCall = call;
        try {
            Shizuku.requestPermission(SHIZUKU_REQUEST_CODE);
        } catch (Throwable t) {
            pendingPermissionCall = null;
            call.reject(
                "Could not request Shizuku permission",
                t instanceof Exception ? (Exception) t : new Exception(t)
            );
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

    private static Process startShizukuProcess(String[] command) throws Exception {
        // Shizuku 13.1.5 keeps newProcess private. Use it reflectively rather
        // than downgrading the API or silently falling back to an unprivileged
        // shell when the user explicitly granted Shizuku access.
        java.lang.reflect.Method method = Shizuku.class.getDeclaredMethod(
            "newProcess",
            String[].class,
            String[].class,
            String.class
        );
        method.setAccessible(true);
        return (Process) method.invoke(null, command, null, null);
    }

    private static int boundedInt(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    private static String[] buildCommandArray(String command, List<String> args) {
        String[] array = new String[args.size() + 1];
        array[0] = command;
        for (int i = 0; i < args.size(); i++) {
            array[i + 1] = args.get(i);
        }
        return array;
    }

    private static String buildShellCommand(String command, List<String> args) {
        StringBuilder full = new StringBuilder(shellQuote(command));
        for (String arg : args) {
            full.append(' ').append(shellQuote(arg));
        }
        return full.toString();
    }

    private static String shellQuote(String value) {
        return "'" + value.replace("'", "'\\''") + "'";
    }

    private static void terminateExecution(ActiveExecution execution) {
        Process process = execution.process;
        if (process == null) return;
        synchronized (execution) {
            if (execution.terminating) return;
            execution.terminating = true;
        }
        int pid = processPid(process);
        if (pid > 0 && execution.shell != null) {
            Process killer = null;
            try {
                String script = killTreeScript(pid);
                if ("root".equals(execution.shell) && execution.rootPrefix != null) {
                    List<String> rootCommand = new ArrayList<>(Arrays.asList(execution.rootPrefix));
                    rootCommand.add(script);
                    killer = new ProcessBuilder(rootCommand).redirectErrorStream(true).start();
                } else if ("shizuku".equals(execution.shell)) {
                    killer = startShizukuProcess(new String[] { "/system/bin/sh", "-c", script });
                } else {
                    killer = new ProcessBuilder("/system/bin/sh", "-c", script).redirectErrorStream(true).start();
                }
                killer.getOutputStream().close();
                if (!killer.waitFor(3, TimeUnit.SECONDS)) {
                    killer.destroyForcibly();
                }
            } catch (Exception ignored) {
                // Fall back to destroying the direct child below.
            } finally {
                if (killer != null && killer.isAlive()) killer.destroyForcibly();
            }
        }
        if (process.isAlive()) process.destroyForcibly();
    }

    private static int processPid(Process process) {
        try {
            Field field = process.getClass().getDeclaredField("pid");
            field.setAccessible(true);
            Object value = field.get(process);
            return value instanceof Number ? ((Number) value).intValue() : -1;
        } catch (Exception ignored) {
            try {
                Method method = process.getClass().getMethod("pid");
                Object value = method.invoke(process);
                return value instanceof Number ? ((Number) value).intValue() : -1;
            } catch (Exception ignoredAgain) {
                return -1;
            }
        }
    }

    private static String killTreeScript(int pid) {
        return "kill_tree() ( "
            + "parent=\"$1\"; "
            + "for stat in /proc/[0-9]*/stat; do "
            + "[ -r \"$stat\" ] || continue; "
            + "line=$(cat \"$stat\" 2>/dev/null) || continue; "
            + "rest=${line##*) }; "
            + "set -- $rest; "
            + "[ \"$2\" = \"$parent\" ] || continue; "
            + "child=${stat#/proc/}; child=${child%/stat}; "
            + "kill_tree \"$child\"; "
            + "done; "
            + "kill -TERM \"$parent\" 2>/dev/null || true; "
            + "kill -KILL \"$parent\" 2>/dev/null || true; "
            + "); kill_tree " + pid;
    }

    private static final class StreamReader implements Runnable {
        private final InputStream stream;
        private final int maxBytes;
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        private boolean truncated;

        StreamReader(InputStream stream, int maxBytes) {
            this.stream = stream;
            this.maxBytes = maxBytes;
        }

        @Override
        public void run() {
            byte[] chunk = new byte[8192];
            try {
                int read;
                while ((read = stream.read(chunk)) != -1) {
                    if (read <= 0) continue;
                    int remaining = maxBytes - buffer.size();
                    if (remaining > 0) {
                        buffer.write(chunk, 0, Math.min(read, remaining));
                    }
                    if (read > remaining) {
                        truncated = true;
                    }
                }
            } catch (IOException ignored) {
                // The process may close the stream forcibly on timeout.
            } finally {
                try {
                    stream.close();
                } catch (IOException ignored) {
                    // Nothing else to do.
                }
            }
        }

        String getText() {
            return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private boolean isRooted() {
        return rootPrefix() != null;
    }

    private String[] rootPrefix() {
        long now = System.nanoTime();
        if (now - cachedRootPrefixAtNanos < ROOT_PREFIX_CACHE_NS && cachedRootPrefixAtNanos != 0) return cachedRootPrefix;
        String[][] forms = {
            { "su", "0", "sh", "-c" },
            { "su", "-c" },
            { "su", "0", "-c" },
        };
        String[] found = null;
        for (String[] form : forms) {
            Process process = null;
            try {
                List<String> command = new ArrayList<>(Arrays.asList(form));
                command.add("id");
                process = new ProcessBuilder(command).redirectErrorStream(true).start();
                process.getOutputStream().close();
                if (!process.waitFor(3, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                    continue;
                }
                java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
                byte[] chunk = new byte[1024];
                int read;
                while ((read = process.getInputStream().read(chunk)) != -1 && output.size() < 8192) {
                    output.write(chunk, 0, Math.min(read, 8192 - output.size()));
                }
                String text = new String(output.toByteArray(), StandardCharsets.UTF_8);
                if (process.exitValue() == 0 && text.contains("uid=0")) {
                    found = form;
                    break;
                }
            } catch (Exception ignored) {
                // Try the next root syntax; some images accept only `su 0 ...`.
            } finally {
                if (process != null && process.isAlive()) process.destroyForcibly();
            }
        }
        cachedRootPrefix = found;
        cachedRootPrefixAtNanos = System.nanoTime();
        return found;
    }

    private boolean isShizukuInstalled() {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(SHIZUKU_PACKAGE, 0);
            return info != null;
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
