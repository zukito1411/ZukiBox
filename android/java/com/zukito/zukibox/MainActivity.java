package com.zukito.zukibox;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Locale;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + ASSET_HOST + "/index.html";
    private static final String PLAYER_HOST = "player.zukibox.invalid";
    private static final String VIDSRC_HOST = "vidsrc.sh";
    private static final Pattern PLAYER_ROUTE =
            Pattern.compile("/player/(?:(vidfast|bingeapi)/)?(movie/tt[0-9]{7,12}|tv/tt[0-9]{7,12}/[1-9][0-9]{0,4}/[1-9][0-9]{0,4})");

    private FrameLayout root;
    private WebView web;
    private WebView providerWeb;
    private FrameLayout providerPanel;
    private ProviderPointer providerPointer;
    private WebMessagePort providerEpisodePort;
    private String providerRoute;
    private boolean providerEpisodeFinished;
    private double providerPosition;
    private double providerDuration;
    private Button providerNextEpisode;
    private int providerInputGeneration;
    private boolean gogoanimePlayer;
    private TextView gogoLoading;
    private final Runnable gogoOpenTimeout = new Runnable() {
        @Override
        public void run() {
            failGogoPlayback(providerWeb);
        }
    };
    private NativeVideoPlayer nativePlayer;
    private OfficialCatalogFeeds officialFeeds;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private boolean ready;
    private boolean mobileBuild;
    private boolean webPlayerOpen;
    private WebMessagePort playbackPort;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        mobileBuild = "com.zukito.zukibox.mobile".equals(getPackageName());
        officialFeeds = new OfficialCatalogFeeds(getAssets());
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setFocusableInTouchMode(true);
        root.addView(web, matchParent());
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!isApp(uri)) return null;
                if (!"GET".equals(request.getMethod())) return missingAsset();
                String path = uri.getEncodedPath();
                if (Gogoanime.isCatalogRoute(path)) {
                    if (request.isForMainFrame() || uri.getEncodedQuery() != null || uri.getFragment() != null) return missingAsset();
                    return Gogoanime.openCatalog(path);
                }
                return openAsset(uri);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return false;
                if (isApp(uri)) {
                    String path = uri.getEncodedPath();
                    if (path == null || !path.startsWith("/player/")) return false;
                    String page = view.getUrl();
                    String query = uri.getEncodedQuery();
                    if (ready && page != null && isApp(Uri.parse(page)) && uri.getFragment() == null
                            && (query == null || query.matches("resumeAt=[1-9][0-9]{0,6}"))) {
                        if (query == null && "/player/matroska".equals(path)) showNativePlayer();
                        else if (query == null && "/player/matroska-metadata".equals(path)) updateNativePlayer();
                        else {
                            Gogoanime.Playback anime = Gogoanime.playback(path);
                            long resumeAt = query == null ? 0 : Long.parseLong(query.substring("resumeAt=".length()));
                            if (anime != null || PLAYER_ROUTE.matcher(path).matches()) showProviderPlayer(path, anime, false, resumeAt);
                        }
                    }
                    return true;
                }
                if ("https".equals(uri.getScheme())) openProvider(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Uri uri = Uri.parse(url);
                if (!isApp(uri)) return;
                if (!ready) {
                    ready = true;
                    if (!web.hasFocus()) web.requestFocus();
                    evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.restoreFocus()");
                }
                if (mobileBuild && "/index.html".equals(uri.getPath())) connectPlaybackPort(view);
            }
        });

        web.setWebChromeClient(playerChrome());
        String country = Locale.getDefault().getCountry();
        Uri.Builder home = Uri.parse(HOME).buildUpon();
        if (country.matches("[A-Z]{2}")) home.appendQueryParameter("deviceCountry", country);
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK;
        if (mode == Configuration.UI_MODE_TYPE_TELEVISION
                || getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK)) {
            home.appendQueryParameter("deviceTV", "1");
        }
        web.loadUrl(home.build().toString());
        hideSystemBars();
    }

    private void connectPlaybackPort(WebView view) {
        if (playbackPort != null) playbackPort.close();
        WebMessagePort[] ports = view.createWebMessageChannel();
        playbackPort = ports[0];
        playbackPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort port, WebMessage message) {
                if (!ready || port != playbackPort) return;
                String data = message.getData();
                if (!"watching".equals(data) && !"browsing".equals(data)) return;
                webPlayerOpen = "watching".equals(data);
                updatePlaybackOrientation();
            }
        });
        view.postWebMessage(new WebMessage("zukibox-playback", new WebMessagePort[]{ports[1]}),
                Uri.parse("https://" + ASSET_HOST));
    }

    private void updatePlaybackOrientation() {
        if (!mobileBuild || !ready || isFinishing()) return;
        boolean watching = webPlayerOpen || providerWeb != null || nativePlayer != null || fullscreenView != null;
        int orientation = watching ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        if (getRequestedOrientation() != orientation) setRequestedOrientation(orientation);
    }

    private static boolean isApp(Uri uri) {
        return "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private static boolean isPlayer(Uri uri) {
        return "https".equals(uri.getScheme()) && PLAYER_HOST.equals(uri.getHost()) && uri.getUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private WebResourceResponse openAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || "/".equals(path)) path = "/index.html";
        if (!path.matches("/[a-zA-Z0-9_./-]+") || path.contains("..")) return missingAsset();
        if (officialFeeds.handles(path)) return officialFeeds.open(path);

        String mimeType = mimeType(path);
        if (mimeType == null) return missingAsset();
        try {
            String encoding = mimeType.startsWith("image/") ? null : "UTF-8";
            return new WebResourceResponse(mimeType, encoding, 200, "OK",
                    Collections.singletonMap("Cache-Control", "no-store"),
                    getAssets().open(path.substring(1)));
        } catch (IOException ignored) {
            return missingAsset();
        }
    }

    private static String mimeType(String path) {
        String extension = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (extension) {
            case "html": return "text/html";
            case "css": return "text/css";
            case "js": return "application/javascript";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "png": return "image/png";
            case "webp": return "image/webp";
            default: return null;
        }
    }

    private static WebResourceResponse missingAsset() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private void openProvider(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "Install a browser or the provider’s TV app to open this source.", Toast.LENGTH_LONG).show();
        }
    }

    private WebChromeClient playerChrome() {
        return new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                if (providerPointer != null) {
                    providerInputGeneration++;
                    providerPointer.hide();
                }
                (providerPanel == null ? web : providerPanel).setVisibility(View.INVISIBLE);
                root.addView(view, matchParent());
                view.setFocusableInTouchMode(true);
                if (providerNextEpisode == null) view.requestFocus();
                else {
                    providerNextEpisode.bringToFront();
                    providerNextEpisode.requestFocus();
                }
                updatePlaybackOrientation();
                hideSystemBars();
            }

            @Override
            public void onHideCustomView() {
                closeFullscreenView();
            }
        };
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showProviderPlayer(String path, Gogoanime.Playback anime, boolean startEpisode, long resumeAt) {
        if (providerWeb != null || nativePlayer != null || fullscreenView != null) return;
        java.util.regex.Matcher route = PLAYER_ROUTE.matcher(path);
        if (anime == null && !route.matches()) return;
        String source = anime == null && route.group(1) != null ? route.group(1) : "vidsrc";
        String videoPath = anime == null ? "/" + route.group(2) : "";
        String sourceHost = "vidfast".equals(source) ? "vidfast.vc" : "bingeapi".equals(source) ? "bingeapi.st" : VIDSRC_HOST;
        String embedPath = "vidfast".equals(source) ? videoPath : "/embed" + videoPath;
        providerRoute = path;
        gogoanimePlayer = anime != null;
        providerWeb = new WebView(this);
        providerWeb.setBackgroundColor(Color.BLACK);
        WebSettings settings = providerWeb.getSettings();
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setUseWideViewPort(gogoanimePlayer);
        providerWeb.setWebChromeClient(playerChrome());
        providerWeb.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String agent, String disposition, String type, long bytes) {}
        });
        providerWeb.setWebViewClient(gogoanimePlayer ? gogoanimeClient(anime) : new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (handleEmbedRejection(view, request)) return true;
                if (request.isForMainFrame()) {
                    if (view == providerWeb && isPlayer(uri) && "/control".equals(uri.getEncodedPath())
                            && "GET".equals(request.getMethod()) && uri.getQuery() == null && uri.getFragment() == null) {
                        connectProviderEpisodes(view, Uri.parse("https://" + PLAYER_HOST));
                        handleProviderAction(view);
                    }
                    return true;
                }
                return !"https".equals(uri.getScheme()) || isApp(uri) || isPlayer(uri);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                // Only the bundled player page may be a top-level document in this WebView.
                if (request.isForMainFrame() && (!isPlayer(uri) || !"/provider-player.html".equals(uri.getEncodedPath()))) {
                    return missingAsset();
                }
                if (isApp(uri)) return missingAsset();
                if (handleEmbedRejection(view, request)) {
                    return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content",
                            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
                }
                if (!isPlayer(uri)) return null;
                String path = uri.getEncodedPath();
                if (!"GET".equals(request.getMethod()) || path == null) return missingAsset();
                switch (path) {
                    case "/provider-player.html": return request.isForMainFrame() ? openAsset(uri) : missingAsset();
                    case "/provider-episode-events.js":
                    case "/embed-sources.js":
                    case "/provider-player.js":
                    case "/player-controls.js":
                    case "/style.css": return openAsset(uri);
                    default: return missingAsset();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Uri page = Uri.parse(url);
                if (isPlayer(page) && "/provider-player.html".equals(page.getEncodedPath())) {
                    connectProviderEpisodes(view, Uri.parse("https://" + PLAYER_HOST));
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                reportEmbedFailure(view, request, error.getErrorCode() != ERROR_FAILED_SSL_HANDSHAKE, 0);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                int status = response.getStatusCode();
                reportEmbedFailure(view, request, status == 408 || status == 429 || status >= 500, status);
            }

            private void reportEmbedFailure(WebView view, WebResourceRequest request, boolean transientFailure, int status) {
                Uri url = request.getUrl();
                if (view == providerWeb && isProviderRequest(request, sourceHost) && embedPath.equals(url.getEncodedPath())) {
                    view.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.embedFailed("
                            + JSONObject.quote(url.toString()) + "," + transientFailure + "," + status + ")", null);
                }
            }
        });

        providerPanel = new FrameLayout(this);
        providerPanel.setBackgroundColor(Color.BLACK);
        providerPanel.addView(providerWeb, matchParent());
        if (gogoanimePlayer) {
            providerWeb.setVisibility(View.INVISIBLE);
            gogoLoading = new TextView(this);
            gogoLoading.setText("Opening episode " + anime.episode + "…");
            gogoLoading.setTextColor(Color.WHITE);
            gogoLoading.setTextSize(18);
            providerPanel.addView(gogoLoading, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
            root.postDelayed(gogoOpenTimeout, 22000);
        }
        web.setVisibility(View.INVISIBLE);
        root.addView(providerPanel, matchParent());
        providerPointer = new ProviderPointer(this);
        root.addView(providerPointer, matchParent());
        providerWeb.setFocusableInTouchMode(true);
        if (!gogoanimePlayer) providerWeb.requestFocus();
        updatePlaybackOrientation();
        Uri.Builder bundledPlayer = new Uri.Builder().scheme("https").authority(PLAYER_HOST)
                .path("/provider-player.html").appendQueryParameter("video", videoPath).appendQueryParameter("source", source);
        if (startEpisode) bundledPlayer.appendQueryParameter("startEpisode", "1");
        if (resumeAt > 0 && resumeAt <= 9999999) bundledPlayer.appendQueryParameter("resumeAt", Long.toString(resumeAt));
        Uri playerPage = gogoanimePlayer ? anime.page : bundledPlayer.build();
        providerWeb.loadUrl(playerPage.toString());
    }

    private WebViewClient gogoanimeClient(Gogoanime.Playback anime) {
        return new WebViewClient() {
            private boolean preparing;

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame()) return gogoLoading == null || !anime.matchesPage(uri);
                return !"https".equals(uri.getScheme()) || isApp(uri) || isPlayer(uri);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ((request.isForMainFrame() && !anime.matchesPage(uri)) || isApp(uri) || isPlayer(uri)) return missingAsset();
                return null;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (view != providerWeb || gogoLoading == null || preparing || !anime.matchesPage(Uri.parse(url))) return;
                preparing = true;
                try {
                    view.evaluateJavascript(anime.playerScript(getAssets()), new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String result) {
                            if (view != providerWeb || gogoLoading == null) return;
                            if (!"true".equals(result)) { failGogoPlayback(view); return; }
                            connectProviderEpisodes(view, Uri.parse("https://" + anime.page.getHost()));
                            view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                                @Override
                                public void onComplete(long requestId) {
                                    if (view != providerWeb || gogoLoading == null) return;
                                    root.removeCallbacks(gogoOpenTimeout);
                                    providerPanel.removeView(gogoLoading);
                                    gogoLoading = null;
                                    view.setVisibility(View.VISIBLE);
                                    if (providerNextEpisode == null) view.requestFocus();
                                }
                            });
                        }
                    });
                } catch (IOException ignored) {
                    failGogoPlayback(view);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) failGogoPlayback(view);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) failGogoPlayback(view);
            }
        };
    }

    private void failGogoPlayback(WebView view) {
        if (view == null || view != providerWeb || gogoLoading == null) return;
        closeProviderPlayer(false);
        Toast.makeText(this, "Gogoanime could not open this episode.", Toast.LENGTH_LONG).show();
    }

    private void connectProviderEpisodes(WebView view, Uri origin) {
        if (view != providerWeb || providerEpisodePort != null) return;
        WebMessagePort[] ports = view.createWebMessageChannel();
        providerEpisodePort = ports[0];
        providerEpisodePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort port, WebMessage message) {
                if (view != providerWeb || port != providerEpisodePort || message.getData() == null) return;
                String status;
                try {
                    JSONObject update = new JSONObject(message.getData());
                    status = update.optString("status");
                    if (!"progress".equals(status) && !"completed".equals(status) && !"playing".equals(status)) return;
                    readProviderPosition(update);
                } catch (JSONException ignored) {
                    return;
                }
                evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.providerProgress(" + providerPosition + ","
                        + providerDuration + "," + JSONObject.quote(status) + "," + JSONObject.quote(providerRoute) + ")");
                if ("completed".equals(status) && !providerEpisodeFinished) {
                    providerEpisodeFinished = true;
                    showNextEpisode(view);
                } else if ("playing".equals(status)) {
                    providerEpisodeFinished = false;
                    Button next = providerNextEpisode;
                    if (next != null && next.isEnabled()) {
                        boolean focused = next.hasFocus();
                        removeNextEpisodeButton();
                        if (focused) (fullscreenView == null ? providerWeb : fullscreenView).requestFocus();
                    }
                }
            }
        });
        view.postWebMessage(new WebMessage("zukibox-episode-events", new WebMessagePort[]{ports[1]}), origin);
    }

    private void readProviderPosition(JSONObject sample) {
        double position = sample.optDouble("time");
        double duration = sample.optDouble("duration");
        if (!Double.isFinite(position) || !Double.isFinite(duration) || position < 0 || duration <= 0) return;
        providerPosition = Math.min(position, duration);
        providerDuration = duration;
    }

    private void showNextEpisode(WebView current) {
        if (current != providerWeb || !providerEpisodeFinished || providerNextEpisode != null) return;
        web.evaluateJavascript("window.ZukiBoxRemote ? window.ZukiBoxRemote.hasNextProviderEpisode() : false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String result) {
                if (current != providerWeb || !providerEpisodeFinished || providerNextEpisode != null) return;
                if ("null".equals(result)) {
                    root.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            showNextEpisode(current);
                        }
                    }, 400);
                    return;
                }
                if (!"true".equals(result)) return;
                Button next = new Button(MainActivity.this);
                next.setText("Next episode");
                next.setAllCaps(false);
                next.setFocusableInTouchMode(true);
                next.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View view) {
                        advanceProviderEpisode(current, next);
                    }
                });
                FrameLayout.LayoutParams layout = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.END);
                float density = getResources().getDisplayMetrics().density;
                layout.setMarginEnd(Math.round(24 * density));
                layout.bottomMargin = Math.round(76 * density);
                providerInputGeneration++;
                providerPointer.hide();
                providerNextEpisode = next;
                root.addView(next, layout);
                next.requestFocus();
            }
        });
    }

    private void advanceProviderEpisode(WebView current, Button next) {
        if (current != providerWeb || next != providerNextEpisode || !next.isEnabled()) return;
        next.setEnabled(false);
        web.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.takeNextProviderEpisode()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String result) {
                if (current != providerWeb || next != providerNextEpisode) return;
                String path = "";
                long resumeAt = 0;
                try {
                    if (result != null) {
                        JSONObject request = new JSONObject(result);
                        path = request.optString("path");
                        resumeAt = request.optLong("resumeAt");
                    }
                } catch (JSONException ignored) {
                    // The episode list no longer has a next entry.
                }
                Gogoanime.Playback anime = gogoanimePlayer ? Gogoanime.playback(path) : null;
                if (anime == null && (gogoanimePlayer || !PLAYER_ROUTE.matcher(path).matches() || !path.contains("/tv/"))) {
                    removeNextEpisodeButton();
                    (fullscreenView == null ? providerWeb : fullscreenView).requestFocus();
                    Toast.makeText(MainActivity.this, "The next episode is unavailable.", Toast.LENGTH_SHORT).show();
                    return;
                }
                removeProviderPlayer();
                showProviderPlayer(path, anime, true, resumeAt);
            }
        });
    }

    private void removeNextEpisodeButton() {
        if (providerNextEpisode != null) root.removeView(providerNextEpisode);
        providerNextEpisode = null;
    }

    private static boolean isProviderRequest(WebResourceRequest request, String host) {
        Uri uri = request.getUrl();
        return !request.isForMainFrame() && "GET".equals(request.getMethod()) && "https".equals(uri.getScheme())
                && host.equals(uri.getHost()) && uri.getUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private boolean handleEmbedRejection(WebView view, WebResourceRequest request) {
        if (!isProviderRequest(request, VIDSRC_HOST) || !"/sandbox.php".equals(request.getUrl().getEncodedPath())) return false;
        view.post(new Runnable() {
            @Override
            public void run() {
                if (view == providerWeb) view.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.embedUnavailable()", null);
            }
        });
        return true;
    }

    private void handleProviderAction(WebView view) {
        // Read the pending action from the bundled page. A frame navigation alone cannot request one.
        view.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.takeAction()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String result) {
                if (view != providerWeb || result == null) return;
                try {
                    JSONObject action = new JSONObject(result);
                    String name = action.optString("name");
                    if ("back".equals(name)) closeProviderPlayer(false);
                    else if ("alternate".equals(name)) closeProviderPlayer(true);
                    else if (fullscreenView == null && "play".equals(name)) providerPointer.pressPlay(view);
                } catch (JSONException ignored) {
                    // No pending action in the bundled page.
                }
            }
        });
    }

    private void closeProviderPlayer(boolean useAlternate) {
        WebView closing = providerWeb;
        if (closing == null) return;
        if (!ready) {
            finishProviderClose(useAlternate);
            return;
        }
        Runnable dismiss = new Runnable() {
            @Override
            public void run() {
                if (closing == providerWeb) finishProviderClose(useAlternate);
            }
        };
        root.postDelayed(dismiss, 400);
        closing.evaluateJavascript("window.ZukiBoxProviderPosition ? window.ZukiBoxProviderPosition() : null", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String result) {
                root.removeCallbacks(dismiss);
                if (closing != providerWeb) return;
                try {
                    if (result != null) readProviderPosition(new JSONObject(result));
                } catch (JSONException ignored) {
                    // Keep the last sample if the player never reported a position.
                }
                dismiss.run();
            }
        });
    }

    private void finishProviderClose(boolean useAlternate) {
        double position = providerPosition;
        double duration = providerDuration;
        removeProviderPlayer();
        web.setVisibility(View.VISIBLE);
        web.requestFocus();
        evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.providerClosed(" + useAlternate + "," + position + "," + duration + ")");
        // When the provider hands off to the inline player, let that view report the new state.
        if (!useAlternate) updatePlaybackOrientation();
        hideSystemBars();
    }

    private void removeProviderPlayer() {
        root.removeCallbacks(gogoOpenTimeout);
        gogoLoading = null;
        if (providerEpisodePort != null) {
            providerEpisodePort.close();
            providerEpisodePort = null;
        }
        providerEpisodeFinished = false;
        providerPosition = providerDuration = 0;
        providerRoute = null;
        removeNextEpisodeButton();
        closeFullscreenView();
        providerPointer.hide();
        root.removeView(providerPointer);
        providerPointer = null;
        root.removeView(providerPanel);
        providerPanel.removeView(providerWeb);
        providerWeb.stopLoading();
        providerWeb.destroy();
        providerWeb = null;
        providerPanel = null;
        gogoanimePlayer = false;
    }

    private void showNativePlayer() {
        if (nativePlayer != null || providerWeb != null) return;
        closeFullscreenView();
        web.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.takeNativeRequest()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (!ready || isFinishing() || nativePlayer != null || value == null) return;
                try {
                    NativeVideoPlayer player = new NativeVideoPlayer(MainActivity.this, new JSONObject(value),
                            new NativeVideoPlayer.Listener() {
                                @Override
                                public void prepared(int duration, int attempt, int sourceIndex) {
                                    evaluate("window.ZukiBoxRemote.nativePrepared(" + duration + "," + attempt + "," + sourceIndex + ")");
                                }

                                @Override
                                public void closed(int position, int duration, boolean fallback, int qualityHeight) {
                                    closeNativePlayer();
                                    evaluate("window.ZukiBoxRemote.nativeClosed(" + position + "," + duration + ","
                                            + fallback + "," + qualityHeight + ")");
                                }
                            });
                    if (player.hasSources()) {
                        nativePlayer = player;
                        web.setVisibility(View.INVISIBLE);
                        root.addView(player, matchParent());
                        updatePlaybackOrientation();
                        player.begin();
                        hideSystemBars();
                        return;
                    }
                } catch (JSONException ignored) {
                    // The route requires a pending request from the trusted catalog page.
                }
                evaluate("window.ZukiBoxRemote.nativeClosed(0,0,true)");
            }
        });
    }

    private void updateNativePlayer() {
        if (nativePlayer == null) return;
        final NativeVideoPlayer current = nativePlayer;
        web.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.takeNativeMetadata()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (nativePlayer != current || value == null) return;
                try {
                    current.metadata(new JSONObject(value));
                } catch (JSONException ignored) {
                    // There is no pending subtitle or marker update.
                }
            }
        });
    }

    private void closeNativePlayer() {
        if (nativePlayer == null) return;
        nativePlayer.release();
        root.removeView(nativePlayer);
        nativePlayer = null;
        web.setVisibility(View.VISIBLE);
        web.requestFocus();
        updatePlaybackOrientation();
        hideSystemBars();
    }

    private static FrameLayout.LayoutParams matchParent() {
        return new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        if (ready && keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_UP) onBackPressed();
            return true;
        }
        String key = remoteKey(keyCode);
        if (!ready || nativePlayer != null || key == null || event.isAltPressed() || event.isCtrlPressed()
                || (providerWeb == null && isScrollKey(key))) {
            return super.dispatchKeyEvent(event);
        }
        boolean pressed = event.getAction() == KeyEvent.ACTION_DOWN;
        boolean repeat = event.getRepeatCount() > 0;
        Button next = providerNextEpisode;
        if (next != null && isPointerKey(key)) {
            if (pressed && "Enter".equals(key) && (next.hasFocus() || providerPointer.isOver(next))) {
                if (!repeat && next.isEnabled()) next.performClick();
            } else if (pressed) {
                View target = fullscreenView == null ? providerWeb : fullscreenView;
                if (next.hasFocus()) target.requestFocus();
                dispatchPointerKey(target, key, repeat);
            }
            return true;
        }
        if (fullscreenView != null) {
            if (providerPointer == null) return super.dispatchKeyEvent(event);
            if (isPointerKey(key)) {
                if (pressed) dispatchPointerKey(fullscreenView, key, repeat);
                return true;
            }
            if (pressed && "Menu".equals(key)) closeFullscreenView();
        }
        if (gogoanimePlayer) {
            if (!isPointerKey(key)) return super.dispatchKeyEvent(event);
            if (pressed) dispatchPointerKey(providerWeb, key, repeat);
            return true;
        }
        if (pressed) {
            String command = "window.ZukiBoxRemote && window.ZukiBoxRemote.key('" + key + "', " + repeat + ")";
            if (providerWeb == null) evaluate(command);
            else dispatchProviderKey(command, key, repeat);
        }
        return true;
    }

    private static boolean isPointerKey(String key) {
        return key.startsWith("Arrow") || "Enter".equals(key) || "Captions".equals(key) || isScrollKey(key);
    }

    private static boolean isScrollKey(String key) {
        return "PageUp".equals(key) || "PageDown".equals(key);
    }

    private void dispatchPointerKey(View target, String key, boolean repeat) {
        if ("Captions".equals(key)) {
            if (!repeat) providerPointer.showSettings(target);
        } else providerPointer.handleKey(target, key, repeat);
    }

    private void dispatchProviderKey(String command, String key, boolean repeat) {
        WebView current = providerWeb;
        if ("Menu".equals(key)) {
            providerInputGeneration++;
            providerPointer.hide();
        }
        if (!isPointerKey(key)) {
            current.evaluateJavascript(command, null);
            return;
        }
        int generation = providerInputGeneration;
        current.evaluateJavascript(command, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (current != providerWeb || fullscreenView != null || generation != providerInputGeneration) return;
                if ("\"source-settings\"".equals(handled)) providerPointer.showSettings(current);
                else if ("\"source-pointer\"".equals(handled)) providerPointer.handleKey(current, key, repeat);
            }
        });
    }

    private static String remoteKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_UP: return "ArrowUp";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "ArrowDown";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "ArrowLeft";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "ArrowRight";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BUTTON_SELECT:
            case KeyEvent.KEYCODE_BUTTON_A: return "Enter";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return "MediaPlayPause";
            case KeyEvent.KEYCODE_MEDIA_PLAY: return "MediaPlay";
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return "MediaPause";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: return "MediaFastForward";
            case KeyEvent.KEYCODE_MEDIA_REWIND: return "MediaRewind";
            case KeyEvent.KEYCODE_MENU: return "Menu";
            case KeyEvent.KEYCODE_CAPTIONS: return "Captions";
            case KeyEvent.KEYCODE_PAGE_UP:
            case KeyEvent.KEYCODE_CHANNEL_UP: return "PageUp";
            case KeyEvent.KEYCODE_PAGE_DOWN:
            case KeyEvent.KEYCODE_CHANNEL_DOWN: return "PageDown";
            default: return null;
        }
    }

    @Override
    public void onBackPressed() {
        if (fullscreenView != null) {
            closeFullscreenView();
            return;
        }
        if (providerWeb != null) {
            if (gogoanimePlayer) {
                closeProviderPlayer(false);
                return;
            }
            WebView current = providerWeb;
            providerInputGeneration++;
            providerPointer.hide();
            current.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.back()", new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String handled) {
                    if (current == providerWeb && !"true".equals(handled)) closeProviderPlayer(false);
                }
            });
            return;
        }
        if (nativePlayer != null) {
            nativePlayer.back();
            return;
        }
        if (!ready) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("window.ZukiBoxRemote ? window.ZukiBoxRemote.back() : false",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String handled) {
                        if (!"true".equals(handled) && !isFinishing()) finish();
                    }
                });
    }

    private void evaluate(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    private void closeFullscreenView() {
        if (fullscreenView == null) return;
        if (providerPointer != null) providerPointer.hide();
        root.removeView(fullscreenView);
        fullscreenView = null;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        if (providerPanel == null) {
            web.setVisibility(View.VISIBLE);
            web.requestFocus();
            evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.restoreFocus()");
        } else {
            providerPanel.setVisibility(View.VISIBLE);
            (providerNextEpisode == null ? providerWeb : providerNextEpisode).requestFocus();
        }
        if (callback != null) callback.onCustomViewHidden();
        updatePlaybackOrientation();
        hideSystemBars();
    }

    @Override
    protected void onPause() {
        evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.pause()");
        web.onPause();
        if (providerWeb != null) {
            providerInputGeneration++;
            providerPointer.hide();
            if (!gogoanimePlayer) providerWeb.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.pause()", null);
            providerWeb.onPause();
        }
        if (nativePlayer != null) nativePlayer.pauseVideo();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (providerWeb != null) {
            providerWeb.onResume();
            if (!gogoanimePlayer) providerWeb.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.resume()", null);
        } else if (ready) evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.resumeCatalog()");
        hideSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    protected void onDestroy() {
        ready = false;
        if (playbackPort != null) playbackPort.close();
        closeNativePlayer();
        closeProviderPlayer(false);
        closeFullscreenView();
        root.removeView(web);
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
