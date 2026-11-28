package com.zukito.zukibox;

import android.content.res.AssetManager;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONException;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class OfficialCatalogFeeds {
    private static final int MAX_FEED_BYTES = 256_000;
    private static final Pattern CHANNEL = Pattern.compile("UC[A-Za-z0-9_-]{22}");
    private static final Pattern FEED_PATH = Pattern.compile("/catalog-feeds/(UC[A-Za-z0-9_-]{22})\\.xml");
    private final Set<String> channels = new HashSet<>();

    OfficialCatalogFeeds(AssetManager assets) {
        try (InputStream input = assets.open("official-feeds.json")) {
            JSONArray config = new JSONArray(new String(readBounded(input), StandardCharsets.UTF_8));
            for (int i = 0; i < config.length(); i++) {
                String channel = config.getJSONObject(i).getString("channel");
                if (CHANNEL.matcher(channel).matches()) channels.add(channel);
            }
        } catch (IOException | JSONException ignored) {
            channels.clear();
        }
    }

    boolean handles(String path) {
        return path.startsWith("/catalog-feeds/");
    }

    WebResourceResponse open(String path) {
        Matcher matcher = FEED_PATH.matcher(path);
        if (!matcher.matches() || !channels.contains(matcher.group(1))) return unavailable(404, "Not Found");
        HttpURLConnection connection = null;
        try {
            URL url = new URL("https://www.youtube.com/feeds/videos.xml?channel_id=" + matcher.group(1));
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "application/atom+xml");
            if (connection.getResponseCode() != 200) return unavailable(502, "Bad Gateway");
            try (InputStream input = connection.getInputStream()) {
                return new WebResourceResponse("application/atom+xml", "UTF-8", 200, "OK",
                        Collections.singletonMap("Cache-Control", "no-store"),
                        new ByteArrayInputStream(readBounded(input)));
            }
        } catch (IOException ignored) {
            return unavailable(502, "Bad Gateway");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static WebResourceResponse unavailable(int status, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason,
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static byte[] readBounded(InputStream input) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (output.size() + count > MAX_FEED_BYTES) throw new IOException("Catalog feed too large");
            output.write(buffer, 0, count);
        }
        return output.toByteArray();
    }
}
