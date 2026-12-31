package com.jungssunkim.whiskycabinet;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import java.util.concurrent.atomic.AtomicBoolean;

/** On-device OCR for bounded image data. No URI or external file access. */
@CapacitorPlugin(name = "LabelText")
public class LabelTextPlugin extends Plugin {
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final Object modelLock = new Object();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private static final long MODEL_IDLE_MS = 30000L;
    private TextRecognizer cachedClient;
    private String cachedModel;
    private boolean destroyed;
    private final Runnable releaseIdle = () -> {
        synchronized (modelLock) {
            if (!running.get()) closeCachedModel();
        }
    };

    private String modelKey(String language) {
        switch (language) {
            case "kor": case "jpn": case "chi_sim": return language;
            default: return "latin";
        }
    }

    // Called only with modelLock held. Retain at most one script model.
    private void closeCachedModel() {
        TextRecognizer previous = cachedClient;
        cachedClient = null;
        cachedModel = null;
        if (previous != null) previous.close();
    }

    private TextRecognizer acquireModel(String language) {
        synchronized (modelLock) {
            if (destroyed) throw new IllegalStateException("OCR plugin destroyed");
            mainHandler.removeCallbacks(releaseIdle);
            String model = modelKey(language);
            if (cachedClient != null && !model.equals(cachedModel)) closeCachedModel();
            if (cachedClient == null) {
                cachedClient = recognizer(language);
                cachedModel = model;
            }
            return cachedClient;
        }
    }

    private void finishRecognition(boolean success) {
        synchronized (modelLock) {
            try {
                if (!success || destroyed) closeCachedModel();
            } finally {
                running.set(false);
                if (success && !destroyed) mainHandler.postDelayed(releaseIdle, MODEL_IDLE_MS);
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (modelLock) {
            destroyed = true;
            mainHandler.removeCallbacks(releaseIdle);
            if (!running.get()) closeCachedModel();
            // Active inference owns its bitmap until its completion callback.
        }
        super.handleOnDestroy();
    }

    private TextRecognizer recognizer(String language) {
        switch (language) {
            case "kor": return TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());
            case "jpn": return TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build());
            case "chi_sim": return TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
            default: return TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        }
    }

    @PluginMethod
    public void recognize(PluginCall call) {
        String image = call.getString("image");
        String language = call.getString("language", "eng");
        if (image == null || image.length() > 16 * 1024 * 1024 ||
            !(image.startsWith("data:image/jpeg;base64,") || image.startsWith("data:image/png;base64,"))) {
            call.reject("Invalid OCR image"); return;
        }
        if (!("eng".equals(language) || "kor".equals(language) || "jpn".equals(language) ||
              "chi_sim".equals(language) || "spa".equals(language) || "fra".equals(language) ||
              "ita".equals(language) || "deu".equals(language) || "por".equals(language))) {
            call.reject("Unsupported OCR language"); return;
        }
        synchronized (modelLock) {
            if (destroyed || !running.compareAndSet(false, true)) { call.reject("OCR is unavailable or already running"); return; }
            mainHandler.removeCallbacks(releaseIdle);
        }
        final long started = SystemClock.elapsedRealtime();
        Bitmap bitmap = null;
        try {
            byte[] bytes = Base64.decode(image.substring(image.indexOf(',') + 1), Base64.DEFAULT);
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0 ||
                bounds.outWidth > 2032 || bounds.outHeight > 2032 ||
                (long) bounds.outWidth * bounds.outHeight > 4200000L) {
                throw new IllegalArgumentException("Invalid OCR image dimensions");
            }
            bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) throw new IllegalArgumentException("Unreadable OCR image");
            final boolean reused;
            final TextRecognizer client;
            synchronized (modelLock) {
                reused = cachedClient != null && modelKey(language).equals(cachedModel);
                client = acquireModel(language);
            }
            final Bitmap ownedBitmap = bitmap;
            client.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener(task -> {
                JSObject result = null;
                try {
                    if (task.isSuccessful() && task.getResult() != null) {
                        String text = task.getResult().getText().trim();
                        result = new JSObject();
                        result.put("text", text.substring(0, Math.min(2000, text.length())));
                        result.put("modelReused", reused);
                        result.put("elapsedMs", SystemClock.elapsedRealtime() - started);
                    }
                } finally {
                    ownedBitmap.recycle();
                    // Release the single-flight guard BEFORE resolving JS, so
                    // sequential front/rear or script passes can start safely.
                    finishRecognition(result != null);
                }
                if (result == null) call.reject("On-device label recognition failed");
                else call.resolve(result);
            });
        } catch (Exception error) {
            if (bitmap != null) bitmap.recycle();
            finishRecognition(false);
            call.reject("Unable to prepare on-device label recognition");
        }
    }
}
