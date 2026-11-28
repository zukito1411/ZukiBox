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
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + ASSET_HOST + "/index.html";

    private FrameLayout root;
    private WebView web;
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
                if (!request.isForMainFrame() || isApp(uri)) return false;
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

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                web.setVisibility(View.INVISIBLE);
                root.addView(view, matchParent());
                view.setFocusableInTouchMode(true);
                view.requestFocus();
                hideSystemBars();
            }

            @Override
            public void onHideCustomView() {
                closeFullscreenView();
            }
        });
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
        if (!ready || key == null || event.isAltPressed() || event.isCtrlPressed()) {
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
        web.setVisibility(View.VISIBLE);
        web.requestFocus();
        if (callback != null) callback.onCustomViewHidden();
        hideSystemBars();
    }

    @Override
    protected void onPause() {
        evaluate("window.ZukiBoxRemote && window.ZukiBoxRemote.pause()");
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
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
        closeFullscreenView();
        root.removeView(web);
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
