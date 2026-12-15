package com.jungssunkim.whiskycabinet;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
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
        if (!running.compareAndSet(false, true)) { call.reject("OCR is already running"); return; }
        Bitmap bitmap = null;
        TextRecognizer client = null;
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
            client = recognizer(language);
            final Bitmap ownedBitmap = bitmap;
            final TextRecognizer ownedClient = client;
            client.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener(task -> {
                try {
                    if (!task.isSuccessful() || task.getResult() == null) {
                        call.reject("On-device label recognition failed");
                    } else {
                        String text = task.getResult().getText().trim();
                        JSObject result = new JSObject();
                        result.put("text", text.substring(0, Math.min(2000, text.length())));
                        call.resolve(result);
                    }
                } finally {
                    ownedClient.close();
                    ownedBitmap.recycle();
                    running.set(false);
                }
            });
        } catch (Exception error) {
            if (client != null) client.close();
            if (bitmap != null) bitmap.recycle();
            running.set(false);
            call.reject("Unable to prepare on-device label recognition");
        }
    }
}
