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
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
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
    private static final String PROVIDER_HOST = "vidsrc.sh";
    private static final Pattern PLAYER_ROUTE =
            Pattern.compile("/player/(movie/tt[0-9]{7,12}|tv/tt[0-9]{7,12}/[1-9][0-9]{0,4}/[1-9][0-9]{0,4})");

    private FrameLayout root;
    private WebView web;
    private WebView providerWeb;
    private FrameLayout providerPanel;
    private ProviderPointer providerPointer;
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
                if (providerPointer != null) providerPointer.hide();
                (providerPanel == null ? web : providerPanel).setVisibility(View.INVISIBLE);
                root.addView(view, matchParent());
                view.setFocusableInTouchMode(true);
                view.requestFocus();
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
    private void showProviderPlayer(String path) {
        if (providerWeb != null || nativePlayer != null || fullscreenView != null) return;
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
        providerWeb.setWebChromeClient(playerChrome());
        providerWeb.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String agent, String disposition, String type, long bytes) {}
        });
        providerWeb.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (handleEmbedRejection(view, request)) return true;
                if (request.isForMainFrame()) {
                    if (view == providerWeb && isPlayer(uri) && "/exit".equals(uri.getEncodedPath())
                            && uri.getQuery() == null && uri.getFragment() == null) view.post(new Runnable() {
                        @Override
                        public void run() {
                            if (view == providerWeb) closeProviderPlayer(false);
                        }
                    });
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
                    case "/provider-player.js":
                    case "/player-controls.js":
                    case "/style.css": return openAsset(uri);
                    default: return missingAsset();
                }
            }
        });

        providerPanel = new FrameLayout(this);
        providerPanel.setBackgroundColor(Color.BLACK);
        providerPanel.addView(providerWeb, matchParent());
        web.setVisibility(View.INVISIBLE);
        root.addView(providerPanel, matchParent());
        providerPointer = new ProviderPointer(this);
        root.addView(providerPointer, matchParent());
        providerWeb.setFocusableInTouchMode(true);
        providerWeb.requestFocus();
        updatePlaybackOrientation();
        providerWeb.loadUrl(new Uri.Builder().scheme("https").authority(PLAYER_HOST).path("/provider-player.html")
                .appendQueryParameter("video", path.substring("/player".length())).build().toString());
    }

    private boolean handleEmbedRejection(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (request.isForMainFrame() || !"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme())
                || !PROVIDER_HOST.equals(uri.getHost()) || uri.getUserInfo() != null
                || (uri.getPort() != -1 && uri.getPort() != 443) || !"/sandbox.php".equals(uri.getEncodedPath())) {
            return false;
        }
        view.post(new Runnable() {
            @Override
            public void run() {
                if (view == providerWeb) closeProviderPlayer(true);
            }
        });
        return true;
    }

    private void closeProviderPlayer(boolean embedRejected) {
        if (providerWeb == null) return;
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
        web.setVisibility(View.VISIBLE);
        web.requestFocus();
        evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.providerClosed(" + embedRejected + ")");
        // When the provider hands off to the inline player, let that view report the new state.
        if (!embedRejected) updatePlaybackOrientation();
        hideSystemBars();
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
                                public void closed(int position, int duration, boolean fallback) {
                                    closeNativePlayer();
                                    evaluate("window.ZukiBoxRemote.nativeClosed(" + position + "," + duration + "," + fallback + ")");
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
        if (!ready || nativePlayer != null || key == null || event.isAltPressed() || event.isCtrlPressed()) {
            return super.dispatchKeyEvent(event);
        }
        boolean pressed = event.getAction() == KeyEvent.ACTION_DOWN;
        boolean repeat = event.getRepeatCount() > 0;
        if (fullscreenView != null) {
            if (providerPointer == null) return super.dispatchKeyEvent(event);
            if (isPointerKey(key)) {
                if (pressed) providerPointer.handleKey(fullscreenView, key, repeat);
                return true;
            }
            if (!"Menu".equals(key)) return super.dispatchKeyEvent(event);
            if (pressed) closeFullscreenView();
        }
        if (pressed) {
            String command = "window.ZukiBoxRemote && window.ZukiBoxRemote.key('" + key + "', " + repeat + ")";
            if (providerWeb == null) evaluate(command);
            else dispatchProviderKey(command, key, repeat);
        }
        return true;
    }

    private static boolean isPointerKey(String key) {
        return key.startsWith("Arrow") || "Enter".equals(key) || "Captions".equals(key);
    }

    private void dispatchProviderKey(String command, String key, boolean repeat) {
        WebView current = providerWeb;
        boolean canStart = "Enter".equals(key) || "MediaPlay".equals(key) || "MediaPlayPause".equals(key);
        boolean menu = "Menu".equals(key);
        if (!isPointerKey(key) && !canStart && !menu) {
            current.evaluateJavascript(command, null);
            return;
        }
        current.evaluateJavascript(command, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (current != providerWeb || fullscreenView != null) return;
                if (menu) {
                    providerPointer.hide();
                } else if (canStart && "\"source-play\"".equals(handled)) {
                    providerPointer.pressPlay(current);
                } else if ("\"show-source-pointer\"".equals(handled)) {
                    providerPointer.reveal(current);
                } else if ("\"source-pointer\"".equals(handled)) {
                    providerPointer.handleKey(current, key, repeat);
                }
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
            closeProviderPlayer(false);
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
            providerWeb.requestFocus();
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
            providerPointer.hide();
            providerWeb.evaluateJavascript("window.ZukiBoxRemote && window.ZukiBoxRemote.pause()", null);
            providerWeb.onPause();
        }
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
