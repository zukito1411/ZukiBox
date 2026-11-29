package com.zukito.zukibox;

import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaFormat;
import android.media.MediaPlayer;
import android.net.Uri;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.VideoView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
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

    private static final int CONTROLS_TIMEOUT = 5000;
    private static final int SEEK_STEP = 10000;

    private final VideoView video;
    private final FrameLayout chrome;
    private final TextView status;
    private final TextView elapsed;
    private final SeekBar seek;
    private final Button play;
    private final Button rewind;
    private final Button forward;
    private final Button quality;
    private final Button back;
    private final Button captions;
    private final Button intro;
    private final Button outro;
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
    private boolean scrubbing;
    private boolean playing;
    private boolean buffering;
    private View lastFocus;
    private PopupMenu qualityMenu;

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
                video.start();
                updateTransport();
                showControls(false);
                listener.prepared(duration, attempt);
            }
        });
        video.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
            @Override
            public void onCompletion(MediaPlayer player) {
                updateTransport();
                showControls(true);
            }
        });
        video.setOnInfoListener(new MediaPlayer.OnInfoListener() {
            @Override
            public boolean onInfo(MediaPlayer player, int what, int extra) {
                if (what == MediaPlayer.MEDIA_INFO_METADATA_UPDATE) applyCaptions();
                if (loaded && (what == MediaPlayer.MEDIA_INFO_BUFFERING_START || what == MediaPlayer.MEDIA_INFO_BUFFERING_END)) {
                    buffering = what == MediaPlayer.MEDIA_INFO_BUFFERING_START;
                    if (buffering) status.setText("Buffering…");
                    status.setVisibility(buffering ? VISIBLE : GONE);
                    showControls(true);
                }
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

        chrome = new FrameLayout(context);
        addView(chrome, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        int inset = dp(16);
        LinearLayout header = new LinearLayout(context);
        header.setPadding(inset, dp(8), inset, inset);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xD9000000, Color.TRANSPARENT}));
        chrome.addView(header, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.TOP));
        back = button("Back to ZukiBox");
        back.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                finish(false);
            }
        });
        header.addView(back);
        TextView title = label(request.optString("title"));
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        title.setPadding(inset, 0, 0, 0);
        header.addView(title, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));

        LinearLayout bottom = new LinearLayout(context);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(inset, dp(12), inset, dp(8));
        bottom.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP,
                new int[]{0xE8000000, Color.TRANSPARENT}));
        chrome.addView(bottom, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        LinearLayout timeline = new LinearLayout(context);
        timeline.setGravity(Gravity.CENTER_VERTICAL);
        bottom.addView(timeline, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
        seek = new SeekBar(context);
        seek.setId(View.generateViewId());
        seek.setContentDescription("Video position");
        seek.setKeyProgressIncrement(SEEK_STEP / 1000);
        seek.setNextFocusUpId(back.getId());
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int seconds, boolean fromUser) {
                if (fromUser) {
                    if (!scrubbing) seekTo(seconds * 1000);
                    updateElapsed(seconds * 1000);
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                scrubbing = true;
                showControls(false);
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                scrubbing = false;
                seekTo(bar.getProgress() * 1000);
            }
        });
        timeline.addView(seek, new LinearLayout.LayoutParams(0, dp(42), 1));
        elapsed = label("0:00 / 0:00");
        timeline.addView(elapsed);
        back.setNextFocusDownId(seek.getId());

        HorizontalScrollView scroll = new HorizontalScrollView(context);
        scroll.setHorizontalScrollBarEnabled(false);
        scroll.setFocusable(false);
        bottom.addView(scroll, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
        LinearLayout tools = new LinearLayout(context);
        scroll.addView(tools);
        play = button("Play");
        play.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                togglePlayback();
            }
        });
        tools.addView(play);
        rewind = seekButton("−10 sec", -SEEK_STEP);
        forward = seekButton("+10 sec", SEEK_STEP);
        tools.addView(rewind);
        tools.addView(forward);
        quality = button("Quality");
        quality.setVisibility(sources.size() > 1 ? VISIBLE : GONE);
        quality.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                showQuality();
            }
        });
        tools.addView(quality);
        captions = button("English CC");
        captions.setEnabled(false);
        captions.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                englishCaptions = !englishCaptions;
                applyCaptions();
                showControls(false);
            }
        });
        tools.addView(captions);
        intro = skipButton("Skip intro", true);
        outro = skipButton("Skip outro", false);
        tools.addView(intro);
        tools.addView(outro);
        status = label("");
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
        button.setId(View.generateViewId());
        button.setText(label);
        button.setAllCaps(false);
        return button;
    }

    private TextView label(String text) {
        TextView label = new TextView(getContext());
        label.setTextColor(Color.WHITE);
        label.setText(text);
        return label;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private Button seekButton(String label, final int delta) {
        Button button = button(label);
        button.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                seekTo(video.getCurrentPosition() + delta);
            }
        });
        return button;
    }

    private Button skipButton(String label, final boolean opening) {
        Button button = button(label);
        button.setVisibility(GONE);
        button.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                int end = opening ? introEnd : outroEnd;
                if (end > 0) seekTo(end);
                play.requestFocus();
            }
        });
        return button;
    }

    boolean hasSources() {
        return !sources.isEmpty();
    }

    void begin() {
        load(0);
        back.requestFocus();
        post(update);
    }

    private final Runnable hideControls = new Runnable() {
        @Override
        public void run() {
            if (!canHideControls()) return;
            lastFocus = chrome.findFocus();
            video.requestFocus();
            chrome.setVisibility(INVISIBLE);
        }
    };

    private boolean canHideControls() {
        return !disposed && loaded && video.isPlaying() && !buffering && !scrubbing && qualityMenu == null;
    }

    private void showControls(boolean restoreFocus) {
        boolean wasHidden = chrome.getVisibility() != VISIBLE;
        chrome.setVisibility(VISIBLE);
        if (wasHidden && restoreFocus) {
            View target = lastFocus != null && lastFocus.isShown() && lastFocus.isEnabled() ? lastFocus : loaded ? play : back;
            target.requestFocus();
        }
        removeCallbacks(hideControls);
        if (canHideControls()) postDelayed(hideControls, CONTROLS_TIMEOUT);
    }

    private void showQuality() {
        if (qualityMenu != null) return;
        PopupMenu menu = new PopupMenu(getContext(), quality);
        for (int i = 0; i < sources.size(); i++) menu.getMenu().add(0, i, i, sources.get(i).label);
        menu.getMenu().setGroupCheckable(0, true, true);
        if (index >= 0) menu.getMenu().getItem(index).setChecked(true);
        menu.setOnMenuItemClickListener(new PopupMenu.OnMenuItemClickListener() {
            @Override
            public boolean onMenuItemClick(android.view.MenuItem option) {
                if (index != option.getItemId()) {
                    failed.clear();
                    load(option.getItemId());
                }
                return true;
            }
        });
        menu.setOnDismissListener(new PopupMenu.OnDismissListener() {
            @Override
            public void onDismiss(PopupMenu popup) {
                qualityMenu = null;
                if (!disposed) {
                    quality.requestFocus();
                    showControls(false);
                }
            }
        });
        qualityMenu = menu;
        showControls(false);
        menu.show();
    }

    private static String time(int milliseconds) {
        int seconds = Math.max(0, milliseconds / 1000);
        return seconds >= 3600 ?
                String.format(Locale.ROOT, "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60) :
                String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60);
    }

    private void updateElapsed(int position) {
        String label = time(position) + " / " + time(duration);
        if (!label.contentEquals(elapsed.getText())) elapsed.setText(label);
    }

    private void updateTransport() {
        boolean seekable = loaded && duration > 0;
        seek.setEnabled(seekable);
        rewind.setEnabled(seekable);
        forward.setEnabled(seekable);
        play.setEnabled(loaded);
        boolean isPlaying = loaded && video.isPlaying();
        if (playing != isPlaying) {
            playing = isPlaying;
            play.setText(playing ? "Pause" : "Play");
            showControls(true);
        }
        int max = Math.max(1, duration / 1000);
        if (seek.getMax() != max) {
            seek.setMax(max);
            seek.setKeyProgressIncrement(SEEK_STEP / 1000);
        }
        if (!scrubbing) {
            int position = loaded ? video.getCurrentPosition() : resume;
            seek.setProgress(position / 1000);
            updateElapsed(position);
        }
    }

    private void seekTo(int position) {
        if (loaded && duration > 0) video.seekTo(Math.max(0, Math.min(duration, position)));
        showControls(false);
    }

    private void togglePlayback() {
        if (!loaded) return;
        if (video.isPlaying()) pauseVideo();
        else playVideo();
    }

    private void playVideo() {
        if (!loaded) return;
        if (duration > 0 && video.getCurrentPosition() >= duration) video.seekTo(0);
        video.start();
        updateTransport();
        showControls(true);
    }

    private final Runnable update = new Runnable() {
        @Override
        public void run() {
            if (disposed) return;
            int position = loaded ? video.getCurrentPosition() : -1;
            updateSkipButton(intro, introStart >= 0 && position >= introStart && position < introEnd);
            updateSkipButton(outro, outroStart >= 0 && position >= outroStart && position < outroEnd);
            updateTransport();
            postDelayed(this, 450);
        }
    };

    private void updateSkipButton(Button button, boolean available) {
        if (!available && button.hasFocus()) play.requestFocus();
        button.setVisibility(available ? VISIBLE : GONE);
    }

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
        scrubbing = buffering = false;
        media = null;
        introStart = outroStart = -1;
        attempt++;
        index = selected;
        quality.setContentDescription("Quality, " + sources.get(index).label);
        captions.setEnabled(false);
        status.setText("Loading " + sources.get(index).label + "…");
        status.setVisibility(VISIBLE);
        updateTransport();
        showControls(true);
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
        if (!loaded) return;
        video.pause();
        updateTransport();
        showControls(true);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int key = event.getKeyCode();
        boolean select = key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER ||
                key == KeyEvent.KEYCODE_NUMPAD_ENTER || key == KeyEvent.KEYCODE_BUTTON_A;
        boolean arrow = key >= KeyEvent.KEYCODE_DPAD_UP && key <= KeyEvent.KEYCODE_DPAD_RIGHT;
        if (event.getAction() == KeyEvent.ACTION_DOWN && (select || arrow)) {
            boolean hidden = chrome.getVisibility() != VISIBLE;
            showControls(true);
            if (hidden || select && event.getRepeatCount() > 0) return true;
            if (select && seek.hasFocus()) {
                togglePlayback();
                return true;
            }
        }
        switch (key) {
            case KeyEvent.KEYCODE_MENU:
            case KeyEvent.KEYCODE_CAPTIONS:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                if (event.getAction() == KeyEvent.ACTION_DOWN) handleMediaKey(key, event.getRepeatCount() > 0);
                return true;
            default: return super.dispatchKeyEvent(event);
        }
    }

    private void handleMediaKey(int key, boolean repeat) {
        showControls(true);
        switch (key) {
            case KeyEvent.KEYCODE_CAPTIONS:
                if (!repeat && captions.isEnabled()) captions.performClick();
                break;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                if (!repeat) togglePlayback();
                break;
            case KeyEvent.KEYCODE_MEDIA_PLAY: playVideo(); break;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: pauseVideo(); break;
            case KeyEvent.KEYCODE_MEDIA_REWIND: seekTo(video.getCurrentPosition() - SEEK_STEP); break;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: seekTo(video.getCurrentPosition() + SEEK_STEP); break;
        }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent event) {
        showControls(false);
        return super.dispatchTouchEvent(event);
    }

    void back() {
        if (qualityMenu != null) qualityMenu.dismiss();
        else finish(false);
    }

    void finish(boolean fallback) {
        if (disposed) return;
        int position = loaded ? video.getCurrentPosition() : resume;
        listener.closed(position, duration, fallback);
    }

    void release() {
        disposed = true;
        if (qualityMenu != null) qualityMenu.dismiss();
        removeCallbacks(update);
        removeCallbacks(loadTimeout);
        removeCallbacks(hideControls);
        media = null;
        video.stopPlayback();
    }
}
