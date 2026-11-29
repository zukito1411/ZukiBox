package com.zukito.zukibox;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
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
    private static final String VID_SRC_ORIGIN = "https://vidsrc.sh";
    private static final Pattern PLAYER_ROUTE =
            Pattern.compile("/player/(movie/tt[0-9]{7,12}|tv/tt[0-9]{7,12}/[1-9][0-9]{0,4}/[1-9][0-9]{0,4})");

    private FrameLayout root;
    private WebView web;
    private WebView providerWeb;
    private LinearLayout providerPanel;
    private NativeVideoPlayer nativePlayer;
    private OfficialCatalogFeeds officialFeeds;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private boolean ready;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        officialFeeds = new OfficialCatalogFeeds(getAssets());
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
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
                if (!isApp(request.getUrl())) return null;
                return "GET".equals(request.getMethod()) ? openAsset(request.getUrl()) : missingAsset();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return false;
                if (isApp(uri)) {
                    String path = uri.getEncodedPath();
                    if (path == null || !path.startsWith("/player/")) return false;
                    String page = view.getUrl();
                    if (ready && page != null && isApp(Uri.parse(page)) && uri.getQuery() == null && uri.getFragment() == null) {
                        if ("/player/matroska".equals(path)) showNativePlayer();
                        else if ("/player/matroska-metadata".equals(path)) updateNativePlayer();
                        else if (PLAYER_ROUTE.matcher(path).matches()) showProviderPlayer(path);
                    }
                    return true;
                }
                if ("https".equals(uri.getScheme())) openProvider(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (isApp(Uri.parse(url))) {
                    ready = true;
                    web.requestFocus();
                }
            }
        });

        web.setWebChromeClient(playerChrome());
        String country = Locale.getDefault().getCountry();
        web.loadUrl(HOME + (country.matches("[A-Z]{2}") ? "?deviceCountry=" + country : ""));
        hideSystemBars();
    }

    private static boolean isApp(Uri uri) {
        return "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost())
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
                (providerPanel == null ? web : providerPanel).setVisibility(View.INVISIBLE);
                root.addView(view, matchParent());
                view.setFocusableInTouchMode(true);
                view.requestFocus();
                hideSystemBars();
            }

            @Override
            public void onHideCustomView() {
                closeFullscreenView();
            }
        };
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showProviderPlayer(String path) {
        if (providerWeb != null || nativePlayer != null || fullscreenView != null) return;
        String embedUrl = VID_SRC_ORIGIN + "/embed" + path.substring("/player".length()) + "?autoplay=1&amp;ds_lang=en%2Ceng";
        providerWeb = new WebView(this);
        providerWeb.setBackgroundColor(Color.BLACK);
        WebSettings settings = providerWeb.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        providerWeb.setWebChromeClient(playerChrome());
        providerWeb.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String agent, String disposition, String type, long bytes) {}
        });
        providerWeb.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return request.isForMainFrame() || !"https".equals(uri.getScheme()) || isApp(uri);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return isApp(request.getUrl()) ? missingAsset() : null;
            }
        });

        providerPanel = new LinearLayout(this);
        providerPanel.setOrientation(LinearLayout.VERTICAL);
        providerPanel.setBackgroundColor(Color.BLACK);
        Button back = new Button(this);
        back.setText("Back to ZukiBox");
        back.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                closeProviderPlayer();
            }
        });
        providerPanel.addView(back, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        providerPanel.addView(providerWeb, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        web.setVisibility(View.INVISIBLE);
        root.addView(providerPanel, matchParent());
        providerWeb.setFocusableInTouchMode(true);
        providerWeb.requestFocus();
        String html = "<!doctype html><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; "
                + "frame-src " + VID_SRC_ORIGIN + "; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">"
                + "<style>html,body{height:100%;margin:0;background:#000}"
                + "iframe{display:block;width:100%;height:100%;border:0}</style>"
                + "<iframe title=\"VidSrc player\" allow=\"autoplay; fullscreen\" allowfullscreen src=\""
                + embedUrl + "\"></iframe>";
        providerWeb.loadDataWithBaseURL("https://player.zukibox.invalid/", html, "text/html", "UTF-8", null);
    }

    private void closeProviderPlayer() {
        if (providerWeb == null) return;
        closeFullscreenView();
        root.removeView(providerPanel);
        providerPanel.removeView(providerWeb);
        providerWeb.stopLoading();
        providerWeb.destroy();
        providerWeb = null;
        providerPanel = null;
        web.setVisibility(View.VISIBLE);
        web.requestFocus();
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
                                public void prepared(int duration, int attempt) {
                                    evaluate("window.ZukiBoxRemote.nativePrepared(" + duration + "," + attempt + ")");
                                }

                                @Override
                                public void closed(int position, int duration, boolean fallback) {
                                    closeNativePlayer();
                                    evaluate("window.ZukiBoxRemote.nativeClosed(" + position + "," + duration + "," + fallback + ")");
                                }
                            });
                    if (player.hasSources()) {
                        nativePlayer = player;
                        web.setVisibility(View.INVISIBLE);
                        root.addView(player, matchParent());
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
        if (!ready || providerWeb != null || nativePlayer != null || key == null || event.isAltPressed() || event.isCtrlPressed()) {
            return super.dispatchKeyEvent(event);
        }
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.key('" + key + "', "
                    + (event.getRepeatCount() > 0) + ")");
        }
        return true;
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
            case KeyEvent.KEYCODE_BUTTON_A: return "Enter";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return "MediaPlayPause";
            case KeyEvent.KEYCODE_MEDIA_PLAY: return "MediaPlay";
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return "MediaPause";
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
            closeProviderPlayer();
            return;
        }
        if (nativePlayer != null) {
            nativePlayer.finish(false);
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
        root.removeView(fullscreenView);
        fullscreenView = null;
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        if (providerPanel == null) {
            web.setVisibility(View.VISIBLE);
            web.requestFocus();
        } else {
            providerPanel.setVisibility(View.VISIBLE);
            providerWeb.requestFocus();
        }
        if (callback != null) callback.onCustomViewHidden();
        hideSystemBars();
    }

    @Override
    protected void onPause() {
        evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.pause()");
        web.onPause();
        if (providerWeb != null) providerWeb.onPause();
        if (nativePlayer != null) nativePlayer.pauseVideo();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (providerWeb != null) providerWeb.onResume();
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
        closeNativePlayer();
        closeProviderPlayer();
        closeFullscreenView();
        root.removeView(web);
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
