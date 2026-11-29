package com.zukito.zukibox;

import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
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
    private static final String PLAY = "/player/gogoanime/";
    private static final Pattern SLUG = Pattern.compile("[a-z0-9-]{1,200}-[1-9][0-9]{0,8}");
    private static final Pattern WATCH = Pattern.compile("/watch/" + SLUG.pattern() + "/");
    private static final Pattern LISTING = Pattern.compile(CATALOG + "(popular|new-season|genre/"
            + "(?:action|adventure|comedy|drama|fantasy|horror|mystery|romance|sci-fi|sports|thriller))/([1-9][0-9]{0,3})");

    static boolean isCatalogRoute(String path) {
        return path != null && path.startsWith(CATALOG);
    }

    static Uri watchPage(String route) {
        if (!route.startsWith(PLAY)) return null;
        String slug = route.substring(PLAY.length());
        return SLUG.matcher(slug).matches() ? Uri.parse(ORIGIN + "/watch/" + slug + "/#player") : null;
    }

    static boolean isWatchPage(Uri uri) {
        String path = uri.getEncodedPath();
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443) && uri.getEncodedQuery() == null
                && path != null && WATCH.matcher(path).matches();
    }

    static WebResourceResponse openCatalog(String route) {
        boolean index = (CATALOG + "index").equals(route);
        String path;
        if (index) path = "/filter-index.json";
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
            int limit = index ? 4_000_000 : 350_000;
            try (InputStream input = connection.getInputStream()) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (body.size() + count > limit) return error(502, "Bad Gateway");
                    body.write(buffer, 0, count);
                }
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "private, max-age=180");
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse("text/plain", "UTF-8", 200, "OK", headers,
                        new ByteArrayInputStream(body.toByteArray()));
            }
        } catch (IOException ignored) {
            return error(502, "Bad Gateway");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static WebResourceResponse error(int status, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason, Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
    }
}
