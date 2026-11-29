package com.zukito.zukibox;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Gogoanime {
    private static final String HOST = "gogoanimes.org";
    private static final String ORIGIN = "https://" + HOST;
    private static final String CATALOG = "/gogo-catalog/";
    private static final String SLUG = "[a-z0-9-]{1,200}-[1-9][0-9]{0,8}";
    private static final String EPISODE = "(?:0|[1-9][0-9]{0,4})(?:\\.[0-9]{1,4})?";
    private static final Pattern PLAY = Pattern.compile("/player/gogoanime/(" + SLUG + ")/(" + EPISODE + ")/(sub|dub)");
    private static final Pattern EPISODES = Pattern.compile(CATALOG + "episodes/(" + SLUG + ")");
    private static final Pattern LISTING = Pattern.compile(CATALOG + "(popular|new-season|genre/"
            + "(?:action|adventure|comedy|drama|fantasy|horror|mystery|romance|sci-fi|sports|thriller))/([1-9][0-9]{0,3})");

    static boolean isCatalogRoute(String path) {
        return path != null && path.startsWith(CATALOG);
    }

    static Playback playback(String route) {
        Matcher match = PLAY.matcher(route);
        return match.matches() ? new Playback(match.group(1), match.group(2), match.group(3)) : null;
    }

    static final class Playback {
        final Uri page;
        final String episode;
        private final String audio;

        private Playback(String slug, String episode, String audio) {
            page = Uri.parse(ORIGIN + "/watch/" + slug + "/");
            this.episode = episode;
            this.audio = audio;
        }

        boolean matchesPage(Uri uri) {
            return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getUserInfo() == null
                    && (uri.getPort() == -1 || uri.getPort() == 443) && uri.getEncodedQuery() == null
                    && page.getEncodedPath().equals(uri.getEncodedPath());
        }

        String playerScript(AssetManager assets) throws IOException {
            String events;
            try (InputStream input = assets.open("provider-episode-events.js")) {
                events = new String(readBounded(input, 8192), StandardCharsets.UTF_8);
            }
            try (InputStream input = assets.open("gogoanime-player.js")) {
                String function = new String(readBounded(input, 8192), StandardCharsets.UTF_8);
                return events + "\n" + function + "(" + JSONObject.quote(page.getEncodedPath()) + "," + JSONObject.quote(episode)
                        + "," + JSONObject.quote(audio) + ");";
            }
        }
    }

    static WebResourceResponse openCatalog(String route) {
        boolean index = (CATALOG + "index").equals(route);
        Matcher episodes = EPISODES.matcher(route);
        boolean watch = episodes.matches();
        String path;
        if (index) path = "/filter-index.json";
        else if (watch) path = "/watch/" + episodes.group(1) + "/";
        else {
            Matcher listing = LISTING.matcher(route);
            if (!listing.matches()) return error(404, "Not Found");
            String page = listing.group(2);
            path = "/" + listing.group(1) + "/" + ("1".equals(page) ? "" : "page/" + page + "/");
        }
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(ORIGIN + path).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            String type = index ? "application/json" : "text/html";
            connection.setRequestProperty("Accept", type);
            int status = connection.getResponseCode();
            if (status == 404) return error(404, "Not Found");
            String contentType = connection.getContentType();
            if (status != 200 || contentType == null || !contentType.toLowerCase(Locale.ROOT).startsWith(type)) {
                return error(502, "Bad Gateway");
            }
            int limit = index ? 4_000_000 : watch ? 1_500_000 : 350_000;
            try (InputStream input = connection.getInputStream()) {
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "private, max-age=180");
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse("text/plain", "UTF-8", 200, "OK", headers,
                        new ByteArrayInputStream(readBounded(input, limit)));
            }
        } catch (IOException ignored) {
            return error(502, "Bad Gateway");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static byte[] readBounded(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (body.size() + count > limit) throw new IOException("Gogoanime response too large");
            body.write(buffer, 0, count);
        }
        return body.toByteArray();
    }

    private static WebResourceResponse error(int status, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason, Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
    }
}
