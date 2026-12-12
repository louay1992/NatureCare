package net.naturecare.acceptance.clipboard;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.nio.charset.StandardCharsets;

/** Foreground clipboard source/reader for disposable emulator acceptance tests.
 * It deliberately identifies itself as synthetic: it does not simulate or impersonate WhatsApp.
 * Android restricts clipboard reads to the foreground; wait for window focus before using it. */
public final class ClipboardActivity extends Activity {
    private TextView result;
    private boolean completed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(32, 96, 32, 32);
        TextView heading = new TextView(this);
        heading.setText("TEST ONLY\nSynthetic Android clipboard\nThis is not WhatsApp.");
        heading.setTextSize(22);
        body.addView(heading);
        result = new TextView(this);
        result.setTextSize(20);
        result.setPadding(0, 40, 0, 0);
        result.setTextDirection(View.TEXT_DIRECTION_LTR);
        result.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        body.addView(result);
        setContentView(body);
    }

    @Override public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        completed = false;
        result.setText("Preparing synthetic clipboard test");
        result.setContentDescription("clipboard_pending");
        if (hasWindowFocus()) applyClipboard();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && !completed) applyClipboard();
    }

    private void applyClipboard() {
        completed = true;
        String request = getIntent().getStringExtra("request");
        try {
            if (request == null) throw new IllegalArgumentException("missing request id");
            ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            String mode = getIntent().getStringExtra("mode");
            if ("write".equals(mode)) {
                String encoded = getIntent().getStringExtra("payload");
                if (encoded == null) throw new IllegalArgumentException("missing synthetic payload");
                String value = new String(Base64.decode(encoded, Base64.DEFAULT), StandardCharsets.UTF_8);
                clipboard.setPrimaryClip(ClipData.newPlainText("Synthetic phone test", value));
            } else if (!"read".equals(mode)) {
                throw new IllegalArgumentException("mode must be write or read");
            }
            ClipData clip = clipboard.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) throw new IllegalStateException("clipboard is empty");
            String value = clip.getItemAt(0).coerceToText(this).toString();
            String encoded = Base64.encodeToString(value.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
            result.setText("Clipboard ready\n\n" + value);
            // The test reads bytes from accessibility, not visually reordered Arabic text.
            result.setContentDescription("clipboard_result:" + request + ":" + encoded);
        } catch (RuntimeException error) {
            result.setText("Clipboard fixture failed: " + error.getClass().getSimpleName());
            result.setContentDescription("clipboard_error:" + request + ":" + error.getClass().getSimpleName());
        }
    }
}
