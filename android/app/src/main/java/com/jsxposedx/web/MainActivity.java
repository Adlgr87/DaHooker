package com.jsxposedx.web;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.jsxposedx.privileges.PrivilegesPlugin;
import com.jsxposedx.xposed.XposedStatusPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Explicit registration: immune to a badly generated capacitor.config.json.
        registerPlugin(PrivilegesPlugin.class);
        registerPlugin(XposedStatusPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
