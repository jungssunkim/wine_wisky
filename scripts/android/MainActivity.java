package com.jungssunkim.whiskycabinet;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/** Keep the app's React navigation and Android system Back in sync. */
public class MainActivity extends BridgeActivity {
    private boolean backPending = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LabelTextPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (backPending || isFinishing() || isDestroyed()) return;
                if (getBridge() == null || getBridge().getWebView() == null) {
                    moveTaskToBack(true);
                    return;
                }
                backPending = true;
                getBridge().getWebView().evaluateJavascript(
                    "!window.dispatchEvent(new Event('cabinet:android-back',{cancelable:true}))",
                    value -> {
                        backPending = false;
                        // Only an explicit unconsumed result backgrounds the app.
                        if ("false".equals(value) && !isFinishing() && !isDestroyed()) {
                            moveTaskToBack(true);
                        }
                    }
                );
            }
        });
    }
}
