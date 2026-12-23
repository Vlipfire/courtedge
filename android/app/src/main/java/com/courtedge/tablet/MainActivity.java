package com.courtedge.tablet;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.courtedge.tablet.espn.EspnNativePlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(EspnNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
