package com.jsxposedx.privileges;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.JSObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native HTTP with request-id cancellation for LLM and MCP calls. */
@CapacitorPlugin(name = "DaHookerHttp")
public class DaHookerHttpPlugin extends Plugin {

    private static final int MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
    private final Object requestLock = new Object();
    private final Set<String> knownRequests = ConcurrentHashMap.newKeySet();
    private final Set<String> cancelledRequests = ConcurrentHashMap.newKeySet();
    private final Map<String, HttpURLConnection> activeRequests = new ConcurrentHashMap<>();
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @PluginMethod
    public void request(PluginCall call) {
        String requestId = call.getString("requestId", "");
        String urlString = call.getString("url", "");
        String method = call.getString("method", "GET");
        int maxResponseBytes = Math.max(1_024, Math.min(MAX_RESPONSE_BYTES, call.getInt("maxResponseBytes", MAX_RESPONSE_BYTES)));
        if (!requestId.matches("[A-Za-z0-9_-]{1,128}") || urlString.isEmpty()) {
            call.reject("requestId and url are required");
            return;
        }

        if (!knownRequests.add(requestId)) {
            call.reject("A request with this requestId is already active");
            return;
        }
        executor.submit(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL(urlString);
                if (!"https".equalsIgnoreCase(url.getProtocol()) && !"http".equalsIgnoreCase(url.getProtocol())) {
                    throw new IOException("Only HTTP and HTTPS URLs are supported");
                }
                synchronized (requestLock) {
                    if (cancelledRequests.remove(requestId)) {
                        call.reject("Request cancelled", new IOException("Request cancelled"));
                        return;
                    }
                    connection = (HttpURLConnection) url.openConnection();
                    activeRequests.put(requestId, connection);
                }
                connection.setRequestMethod(method.toUpperCase(java.util.Locale.ROOT));
                connection.setConnectTimeout(boundedTimeout(call.getInt("connectTimeout", 30_000)));
                connection.setReadTimeout(boundedTimeout(call.getInt("readTimeout", 60_000)));

                JSObject headers = call.getObject("headers");
                if (headers != null) {
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        connection.setRequestProperty(key, headers.getString(key));
                    }
                }

                String body = call.getString("body");
                if (body != null && !"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    connection.setDoOutput(true);
                    connection.setFixedLengthStreamingMode(bytes.length);
                    try (OutputStream output = connection.getOutputStream()) {
                        output.write(bytes);
                    }
                }

                int status = connection.getResponseCode();
                JSObject responseHeaders = new JSObject();
                for (Map.Entry<String, java.util.List<String>> entry : connection.getHeaderFields().entrySet()) {
                    if (entry.getKey() != null && entry.getValue() != null) {
                        responseHeaders.put(entry.getKey(), android.text.TextUtils.join(", ", entry.getValue()));
                    }
                }

                InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                byte[] responseBody = readBounded(stream, maxResponseBytes);
                JSObject result = new JSObject();
                result.put("status", status);
                result.put("headers", responseHeaders);
                result.put("data", new String(responseBody, StandardCharsets.UTF_8));
                call.resolve(result);
            } catch (Exception error) {
                String message = cancelledRequests.contains(requestId) ? "Request cancelled" : error.getMessage();
                call.reject(message == null ? "HTTP request failed" : message, error);
            } finally {
                synchronized (requestLock) {
                    activeRequests.remove(requestId);
                    cancelledRequests.remove(requestId);
                    knownRequests.remove(requestId);
                }
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String requestId = call.getString("requestId", "");
        if (requestId.isEmpty()) {
            call.reject("requestId is required");
            return;
        }
        synchronized (requestLock) {
            if (!knownRequests.contains(requestId)) {
                call.resolve();
                return;
            }
            cancelledRequests.add(requestId);
            HttpURLConnection connection = activeRequests.remove(requestId);
            if (connection != null) connection.disconnect();
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (requestLock) {
            for (HttpURLConnection connection : activeRequests.values()) {
                connection.disconnect();
            }
            activeRequests.clear();
            cancelledRequests.clear();
            knownRequests.clear();
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private static int boundedTimeout(int value) {
        return Math.max(1_000, Math.min(600_000, value));
    }

    private static byte[] readBounded(InputStream stream, int maxBytes) throws IOException {
        if (stream == null) return new byte[0];
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int read;
            int total = 0;
            while ((read = input.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) throw new IOException("HTTP response exceeded " + maxBytes + " bytes");
                output.write(buffer, 0, read);
            }
            return output.toByteArray();
        }
    }
}
