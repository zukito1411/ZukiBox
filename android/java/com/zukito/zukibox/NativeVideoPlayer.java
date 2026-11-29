package com.zukito.zukibox;

import android.content.Context;
import android.graphics.Color;
import android.media.MediaFormat;
import android.media.MediaPlayer;
import android.net.Uri;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.MediaController;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.VideoView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

final class NativeVideoPlayer extends FrameLayout {
    interface Listener {
        void prepared(int duration, int attempt);
        void closed(int position, int duration, boolean fallback);
    }

    private static final class Source {
        final Uri uri;
        final String label;

        Source(Uri uri, String label) {
            this.uri = uri;
            this.label = label;
        }
    }

    private final VideoView video;
    private final TextView status;
    private final Spinner quality;
    private final Button back;
    private final Button captions;
    private final Button intro;
    private final Button outro;
    private final MediaController controller;
    private final Listener listener;
    private final List<Source> sources = new ArrayList<>();
    private final Set<Integer> failed = new HashSet<>();
    private MediaPlayer media;
    private int index = -1;
    private int attempt;
    private int resume;
    private int duration;
    private boolean englishCaptions;
    private int introStart = -1;
    private int introEnd = -1;
    private int outroStart = -1;
    private int outroEnd = -1;
    private boolean loaded;
    private boolean disposed;

    NativeVideoPlayer(Context context, JSONObject request, Listener listener) {
        super(context);
        this.listener = listener;
        resume = Math.max(0, request.optInt("start"));
        englishCaptions = request.optBoolean("englishCaptions", true);
        setBackgroundColor(Color.BLACK);
        JSONArray options = request.optJSONArray("sources");
        if (options != null) {
            for (int i = 0; i < Math.min(12, options.length()); i++) {
                JSONObject entry = options.optJSONObject(i);
                if (entry == null) continue;
                Uri uri = Uri.parse(entry.optString("url"));
                if (allowedFile(uri)) sources.add(new Source(uri, entry.optString("label", "Source " + (i + 1))));
            }
        }

        video = new VideoView(context);
        video.setFocusableInTouchMode(true);
        addView(video, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT, Gravity.CENTER));
        controller = new MediaController(context);
        video.setMediaController(controller);
        video.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
            @Override
            public void onPrepared(MediaPlayer player) {
                if (disposed) return;
                media = player;
                loaded = true;
                removeCallbacks(loadTimeout);
                duration = video.getDuration();
                if (resume > 0 && duration > 0) video.seekTo(Math.min(resume, duration - 1));
                status.setVisibility(GONE);
                applyCaptions();
                listener.prepared(duration, attempt);
                video.start();
                controller.show(3500);
            }
        });
        video.setOnInfoListener(new MediaPlayer.OnInfoListener() {
            @Override
            public boolean onInfo(MediaPlayer player, int what, int extra) {
                if (what == MediaPlayer.MEDIA_INFO_METADATA_UPDATE) applyCaptions();
                return false;
            }
        });
        video.setOnErrorListener(new MediaPlayer.OnErrorListener() {
            @Override
            public boolean onError(MediaPlayer player, int what, int extra) {
                recover();
                return true;
            }
        });

        LinearLayout tools = new LinearLayout(context);
        tools.setBackgroundColor(0xA6000000);
        tools.setGravity(Gravity.CENTER_VERTICAL);
        addView(tools, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.TOP));
        back = button("Back");
        back.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                finish(false);
            }
        });
        tools.addView(back);
        quality = new Spinner(context);
        quality.setContentDescription("Quality");
        List<String> labels = new ArrayList<>();
        for (Source source : sources) labels.add(source.label);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(context, android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        quality.setAdapter(adapter);
        quality.setVisibility(labels.size() > 1 ? VISIBLE : GONE);
        quality.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int selected, long id) {
                if (index >= 0 && index != selected) {
                    failed.clear();
                    load(selected);
                }
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        });
        tools.addView(quality);
        captions = button("English CC");
        captions.setEnabled(false);
        captions.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                englishCaptions = !englishCaptions;
                applyCaptions();
            }
        });
        tools.addView(captions);
        intro = skipButton("Skip intro", true);
        outro = skipButton("Skip outro", false);
        tools.addView(intro);
        tools.addView(outro);
        status = new TextView(context);
        status.setTextColor(Color.WHITE);
        status.setTextSize(18);
        status.setGravity(Gravity.CENTER);
        addView(status, new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER));
    }

    private static boolean allowedFile(Uri uri) {
        String path = uri.getEncodedPath();
        String query = uri.getEncodedQuery();
        return "https".equals(uri.getScheme()) && "pixeldrain.dev".equals(uri.getHost()) && uri.getUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443) && uri.getFragment() == null
                && path != null && path.matches("/api/file/[A-Za-z0-9]{8,32}")
                && (query == null || query.matches("download(=(1|true))?"));
    }

    private Button button(String label) {
        Button button = new Button(getContext());
        button.setText(label);
        button.setAllCaps(false);
        return button;
    }

    private Button skipButton(String label, final boolean opening) {
        Button button = button(label);
        button.setVisibility(GONE);
        button.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                int end = opening ? introEnd : outroEnd;
                if (loaded && end > 0) video.seekTo(end);
                video.requestFocus();
                controller.show(3500);
            }
        });
        return button;
    }

    boolean hasSources() {
        return !sources.isEmpty();
    }

    void begin() {
        load(0);
        video.requestFocus();
        post(update);
    }

    private final Runnable update = new Runnable() {
        @Override
        public void run() {
            if (disposed) return;
            int position = loaded ? video.getCurrentPosition() : -1;
            intro.setVisibility(introStart >= 0 && position >= introStart && position < introEnd ? VISIBLE : GONE);
            outro.setVisibility(outroStart >= 0 && position >= outroStart && position < outroEnd ? VISIBLE : GONE);
            postDelayed(this, 450);
        }
    };

    private final Runnable loadTimeout = new Runnable() {
        @Override
        public void run() {
            if (!loaded) recover();
        }
    };

    private void load(int selected) {
        if (disposed) return;
        if (loaded) resume = video.getCurrentPosition();
        loaded = false;
        media = null;
        introStart = outroStart = -1;
        attempt++;
        index = selected;
        quality.setSelection(index);
        captions.setEnabled(false);
        status.setText("Loading " + sources.get(index).label + "…");
        status.setVisibility(VISIBLE);
        controller.hide();
        video.stopPlayback();
        video.setVideoURI(sources.get(index).uri);
        removeCallbacks(loadTimeout);
        postDelayed(loadTimeout, 18000);
    }

    private void recover() {
        if (disposed) return;
        failed.add(index);
        for (int i = 0; i < sources.size(); i++) {
            if (!failed.contains(i)) {
                load(i);
                return;
            }
        }
        finish(true);
    }

    void metadata(JSONObject data) {
        if (!loaded || data.optInt("attempt") != attempt) return;
        String vtt = data.optString("caption");
        if (vtt.startsWith("WEBVTT") && vtt.length() <= 500000) {
            MediaFormat format = MediaFormat.createSubtitleFormat(MediaFormat.MIMETYPE_TEXT_VTT, "eng");
            format.setInteger(MediaFormat.KEY_IS_DEFAULT, 1);
            format.setInteger(MediaFormat.KEY_IS_AUTOSELECT, 1);
            video.addSubtitleSource(new ByteArrayInputStream(vtt.getBytes(StandardCharsets.UTF_8)), format);
        }
        JSONArray markers = data.optJSONArray("markers");
        if (markers == null) return;
        for (int i = 0; i < markers.length(); i++) {
            JSONObject marker = markers.optJSONObject(i);
            if (marker == null) continue;
            int start = marker.optInt("start", -1);
            int end = marker.optInt("end", -1);
            if (start < 0 || end <= start || end > duration) continue;
            if ("intro".equals(marker.optString("kind"))) {
                introStart = start;
                introEnd = end;
            } else if ("outro".equals(marker.optString("kind"))) {
                outroStart = start;
                outroEnd = end;
            }
        }
    }

    private void applyCaptions() {
        if (media == null) return;
        int english = -1;
        try {
            MediaPlayer.TrackInfo[] tracks = media.getTrackInfo();
            if (tracks != null) {
                for (int i = 0; i < tracks.length; i++) {
                    int type = tracks[i].getTrackType();
                    if ((type == MediaPlayer.TrackInfo.MEDIA_TRACK_TYPE_SUBTITLE || type == MediaPlayer.TrackInfo.MEDIA_TRACK_TYPE_TIMEDTEXT)
                            && String.valueOf(tracks[i].getLanguage()).matches("(?i)en(g|glish)?([_-].*)?")) {
                        english = i;
                        int selected = media.getSelectedTrack(type);
                        if (englishCaptions && selected != i) media.selectTrack(i);
                        if (!englishCaptions && selected == i) media.deselectTrack(i);
                        break;
                    }
                }
            }
        } catch (RuntimeException ignored) {
            english = -1;
        }
        captions.setEnabled(english >= 0);
        captions.setText(english >= 0 && englishCaptions ? "English CC on" : "English CC");
    }

    void pauseVideo() {
        if (loaded) video.pause();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN && loaded && video.hasFocus()) {
            int key = event.getKeyCode();
            if (key == KeyEvent.KEYCODE_DPAD_UP) {
                controller.hide();
                (quality.getVisibility() == VISIBLE ? quality : back).requestFocus();
                return true;
            }
            if (key == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD || key == KeyEvent.KEYCODE_MEDIA_REWIND ||
                    key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT) {
                int delta = key == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD || key == KeyEvent.KEYCODE_DPAD_RIGHT ? 10000 : -10000;
                video.seekTo(Math.max(0, Math.min(duration, video.getCurrentPosition() + delta)));
                controller.show(3500);
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    void finish(boolean fallback) {
        if (disposed) return;
        int position = loaded ? video.getCurrentPosition() : resume;
        listener.closed(position, duration, fallback);
    }

    void release() {
        disposed = true;
        removeCallbacks(update);
        removeCallbacks(loadTimeout);
        controller.hide();
        media = null;
        video.stopPlayback();
    }
}
