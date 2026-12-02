package dev.mystics.smartnpc;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/** Non-blocking client for POST {apiUrl}/api/npc/react. Runs on the JDK HTTP client's own threads. */
public final class ApiClient {
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    CompletableFuture<JsonObject> react(String apiUrl, JsonObject body, int timeoutSeconds) {
        HttpRequest req = HttpRequest.newBuilder(URI.create(apiUrl + "/api/npc/react"))
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .header("Content-Type", "application/json")
                .header("User-Agent", "SmartNPC-Paper/0.1")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();
        return http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).thenApply(res -> {
            if (res.statusCode() / 100 != 2) {
                throw new IllegalStateException("HTTP " + res.statusCode() + ": " + abbreviate(res.body()));
            }
            JsonObject json = JsonParser.parseString(res.body()).getAsJsonObject();
            if (!json.has("reaction") || !json.has("line")) {
                throw new IllegalStateException("Response is missing reaction/line: " + abbreviate(res.body()));
            }
            return json;
        });
    }

    private static String abbreviate(String s) {
        return s == null ? "" : s.length() > 200 ? s.substring(0, 200) + "..." : s;
    }
}
