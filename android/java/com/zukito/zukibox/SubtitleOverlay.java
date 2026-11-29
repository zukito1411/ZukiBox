package com.zukito.zukibox;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.text.Layout;
import android.text.TextPaint;
import android.view.Gravity;
import android.view.View;
import android.widget.TextView;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.List;

final class SubtitleOverlay extends TextView {
    private static final class Cue {
        final int start;
        final int end;
        final String text;

        Cue(int start, int end, String text) {
            this.start = start;
            this.end = end;
            this.text = text;
        }
    }

    private final List<Cue> cues = new ArrayList<>();

    SubtitleOverlay(Context context) {
        super(context);
        setGravity(Gravity.CENTER);
        setIncludeFontPadding(false);
        setTextColor(Color.WHITE);
        setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        setVisibility(INVISIBLE);
    }

    void setCues(JSONArray entries) {
        cues.clear();
        if (entries != null) {
            for (int i = 0; i < Math.min(entries.length(), 8000); i++) {
                JSONArray entry = entries.optJSONArray(i);
                if (entry == null) continue;
                int start = entry.optInt(0, -1);
                int end = entry.optInt(1, -1);
                String value = entry.optString(2).trim();
                if (start >= 0 && end > start && !value.isEmpty() && value.length() <= 1000) cues.add(new Cue(start, end, value));
            }
        }
        showAt(-1);
    }

    boolean hasCues() {
        return !cues.isEmpty();
    }

    void showAt(long position) {
        StringBuilder visible = new StringBuilder();
        if (position >= 0) {
            for (Cue cue : cues) {
                if (position >= cue.start && position < cue.end) {
                    if (visible.length() > 0) visible.append('\n');
                    visible.append(cue.text);
                }
            }
        }
        if (!getText().toString().contentEquals(visible)) setText(visible.toString());
        int visibility = visible.length() > 0 ? VISIBLE : INVISIBLE;
        if (getVisibility() != visibility) setVisibility(visibility);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        Layout layout = getLayout();
        if (layout == null) return;
        int saved = canvas.save();
        canvas.translate(getTotalPaddingLeft(), getTotalPaddingTop());
        TextPaint paint = layout.getPaint();
        paint.setColor(Color.BLACK);
        paint.setStyle(Paint.Style.FILL_AND_STROKE);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setStrokeWidth(getTextSize() * .13f);
        layout.draw(canvas);
        paint.setColor(Color.WHITE);
        paint.setStyle(Paint.Style.FILL);
        layout.draw(canvas);
        canvas.restoreToCount(saved);
    }
}
