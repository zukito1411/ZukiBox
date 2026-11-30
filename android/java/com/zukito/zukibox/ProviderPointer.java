package com.zukito.zukibox;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;

final class ProviderPointer extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float density;
    private final Runnable idle = new Runnable() {
        @Override
        public void run() {
            setVisibility(INVISIBLE);
        }
    };
    private float x = .5f;
    private float y = .5f;
    private View hovered;

    ProviderPointer(Context context) {
        super(context);
        density = getResources().getDisplayMetrics().density;
        paint.setStyle(Paint.Style.STROKE);
        setVisibility(INVISIBLE);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void handleKey(View target, String key, boolean repeat) {
        if (!available(target)) return;
        float step = Math.max(8 * density, .025f * Math.min(target.getWidth(), target.getHeight()));
        if (repeat) step *= 2.5f;
        switch (key) {
            case "ArrowLeft": x = bounded(x - step / target.getWidth()); break;
            case "ArrowRight": x = bounded(x + step / target.getWidth()); break;
            case "ArrowUp": y = bounded(y - step / target.getHeight()); break;
            case "ArrowDown": y = bounded(y + step / target.getHeight()); break;
            case "PageUp":
            case "PageDown":
                reveal(target);
                dispatchPointerEvent(target, MotionEvent.ACTION_SCROLL, true, SystemClock.uptimeMillis(),
                        "PageUp".equals(key) ? 2 : -2);
                return;
            case "Enter":
                if (repeat) return;
                boolean select = getVisibility() == VISIBLE;
                reveal(target);
                if (select) tap(target);
                return;
        }
        reveal(target);
    }

    void showSettings(View target) {
        x = .85f;
        y = .92f;
        reveal(target);
    }

    boolean isOver(View control) {
        if (getVisibility() != VISIBLE || !control.isShown()) return false;
        float centerX = x * getWidth();
        float centerY = y * getHeight();
        return centerX >= control.getLeft() && centerX < control.getRight()
                && centerY >= control.getTop() && centerY < control.getBottom();
    }

    void reveal(View target) {
        if (!available(target)) return;
        if (hovered != target) {
            hide();
            hovered = target;
            hover(target, MotionEvent.ACTION_HOVER_ENTER);
        }
        setVisibility(VISIBLE);
        bringToFront();
        invalidate();
        removeCallbacks(idle);
        postDelayed(idle, 5000);
        hover(target, MotionEvent.ACTION_HOVER_MOVE);
    }

    void pressPlay(View target) {
        if (!available(target)) return;
        hide();
        x = y = .5f;
        tap(target);
    }

    void hide() {
        removeCallbacks(idle);
        setVisibility(INVISIBLE);
        View target = hovered;
        hovered = null;
        if (target != null && available(target)) hover(target, MotionEvent.ACTION_HOVER_EXIT);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float centerX = x * getWidth();
        float centerY = y * getHeight();
        paint.setColor(Color.BLACK);
        paint.setStrokeWidth(4 * density);
        canvas.drawCircle(centerX, centerY, 6 * density, paint);
        paint.setColor(Color.WHITE);
        paint.setStrokeWidth(2 * density);
        canvas.drawCircle(centerX, centerY, 6 * density, paint);
    }

    private void hover(View target, int action) {
        dispatchPointerEvent(target, action, true, SystemClock.uptimeMillis(), 0);
    }

    private void tap(View target) {
        long time = SystemClock.uptimeMillis();
        dispatchPointerEvent(target, MotionEvent.ACTION_DOWN, false, time, 0);
        dispatchPointerEvent(target, MotionEvent.ACTION_UP, false, time, 0);
    }

    private void dispatchPointerEvent(View target, int action, boolean mouse, long downTime, float scroll) {
        MotionEvent.PointerProperties pointer = new MotionEvent.PointerProperties();
        pointer.id = 0;
        pointer.toolType = mouse ? MotionEvent.TOOL_TYPE_MOUSE : MotionEvent.TOOL_TYPE_FINGER;
        MotionEvent.PointerCoords coordinates = new MotionEvent.PointerCoords();
        coordinates.x = x * target.getWidth();
        coordinates.y = y * target.getHeight();
        coordinates.pressure = action == MotionEvent.ACTION_DOWN ? 1 : 0;
        if (scroll != 0) coordinates.setAxisValue(MotionEvent.AXIS_VSCROLL, scroll);
        MotionEvent event = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, 1,
                new MotionEvent.PointerProperties[]{pointer}, new MotionEvent.PointerCoords[]{coordinates},
                0, 0, 1, 1, 0, 0, mouse ? InputDevice.SOURCE_MOUSE : InputDevice.SOURCE_TOUCHSCREEN, 0);
        try {
            if (mouse) target.dispatchGenericMotionEvent(event);
            else target.dispatchTouchEvent(event);
        } finally {
            event.recycle();
        }
    }

    private static boolean available(View target) {
        return target.isShown() && target.getWidth() > 0 && target.getHeight() > 0;
    }

    private static float bounded(float value) {
        return Math.max(.01f, Math.min(.99f, value));
    }
}
