// يعدّل مشروع الأندرويد بعد `npx cap add android`: الأذونات + رقم الإصدار + توقيع الـ APK
const fs = require('fs'), path = require('path');
const A = path.join(__dirname, '..', 'android');
const ver = process.env.APP_VERSION || '1.0.0';
const [maj, min, pat] = ver.split('.').map(n => parseInt(n, 10) || 0);
const code = maj * 10000 + min * 100 + pat;

// 1) AndroidManifest
const mp = path.join(A, 'app/src/main/AndroidManifest.xml');
let m = fs.readFileSync(mp, 'utf8');
const perms = ['android.permission.INTERNET', 'android.permission.CAMERA', 'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.POST_NOTIFICATIONS', 'android.permission.USE_BIOMETRIC',
  'android.permission.REQUEST_INSTALL_PACKAGES'];
let add = '';
for (const p of perms) if (!m.includes(`"${p}"`)) add += `    <uses-permission android:name="${p}" />\n`;
add += '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n';
m = m.replace('</manifest>', add + '</manifest>');
// FileProvider لفتح ملف الـ APK المنزَّل بمُثبّت الأندرويد
if (!m.includes('.deltaupdate')) m = m.replace('</application>', `        <provider android:name="androidx.core.content.FileProvider" android:authorities="\${applicationId}.deltaupdate" android:exported="false" android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/delta_update_paths" />
        </provider>
    </application>`);
fs.writeFileSync(mp, m);

// 2) build.gradle: version + signing
const gp = path.join(A, 'app/build.gradle');
let g = fs.readFileSync(gp, 'utf8');
g = g.replace(/versionCode\s+\d+/, `versionCode ${code}`).replace(/versionName\s+"[^"]*"/, `versionName "${ver}"`);
if (process.env.KEYSTORE_FILE && !g.includes('signingConfigs')) {
  const sc = `
    signingConfigs {
        release {
            storeFile file(System.getenv("KEYSTORE_FILE"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias System.getenv("KEY_ALIAS")
            keyPassword System.getenv("KEYSTORE_PASSWORD")
        }
    }
`;
  g = g.replace(/android\s*\{/, m0 => m0 + sc);
  g = g.replace(/buildTypes\s*\{\s*release\s*\{/, m1 => m1 + '\n            signingConfig signingConfigs.release');
}
fs.writeFileSync(gp, g);
console.log('android prepared: version', ver, 'code', code);

// 3) إضافة ApkInstaller (تنزيل بعداد مئوي + فتح صفحة التثبيت) + تسجيلها في MainActivity
const xmlDir = path.join(A, 'app/src/main/res/xml'); fs.mkdirSync(xmlDir, { recursive: true });
fs.writeFileSync(path.join(xmlDir, 'delta_update_paths.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<paths>\n    <cache-path name="updates" path="updates/" />\n</paths>\n');
const jd = path.join(A, 'app/src/main/java/com/deltaimo/production'); fs.mkdirSync(jd, { recursive: true });
fs.writeFileSync(path.join(jd, 'MainActivity.java'), `package com.deltaimo.production;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstaller.class);
        super.onCreate(savedInstanceState);
        try {
            // الواجهة تبدأ تحت شريط الحالة وفوق شريط التنقل (وفوق الكيبورد) بدل ما تتغطى بيهم
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0b2a4a"));
            try { getWindow().setStatusBarColor(Color.TRANSPARENT); getWindow().setNavigationBarColor(Color.TRANSPARENT); } catch (Throwable ignored) {}
            androidx.core.view.WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (c != null) { c.setAppearanceLightStatusBars(false); c.setAppearanceLightNavigationBars(false); }
            View root = findViewById(android.R.id.content);
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(root);
        } catch (Throwable ignored) {}
    }
}
`);
fs.writeFileSync(path.join(jd, 'ApkInstaller.java'), `package com.deltaimo.production;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstaller extends Plugin {
    private volatile boolean busy = false;

    @PluginMethod
    public void perms(PluginCall call) {
        JSObject r = new JSObject();
        r.put("camera", ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED);
        r.put("microphone", ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void barColor(final PluginCall call) {
        final String c = call.getString("color", "#0b2a4a");
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try { getActivity().getWindow().getDecorView().setBackgroundColor(Color.parseColor(c)); } catch (Throwable ignored) {}
                call.resolve();
            }
        });
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        boolean ok = Build.VERSION.SDK_INT < 26 || getContext().getPackageManager().canRequestPackageInstalls();
        JSObject r = new JSObject();
        r.put("allowed", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://github.com/") || !url.contains("/releases/download/") || !url.toLowerCase().endsWith(".apk")) {
            call.reject("bad url");
            return;
        }
        if (busy) {
            call.reject("busy");
            return;
        }
        busy = true;
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection c = null;
                try {
                    File dir = new File(getContext().getCacheDir(), "updates");
                    dir.mkdirs();
                    File out = new File(dir, "update.apk");
                    if (out.exists()) out.delete();
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(30000);
                    c.setInstanceFollowRedirects(true);
                    c.setRequestProperty("User-Agent", "DeltaImo");
                    int code = c.getResponseCode();
                    if (code != 200) {
                        call.reject("http " + code);
                        return;
                    }
                    int total = c.getContentLength();
                    InputStream in = c.getInputStream();
                    OutputStream os = new FileOutputStream(out);
                    byte[] buf = new byte[32768];
                    long done = 0;
                    int lastPct = -1;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        os.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int pct = (int) (done * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                JSObject p = new JSObject();
                                p.put("percent", pct);
                                p.put("bytes", done);
                                p.put("total", total);
                                notifyListeners("progress", p);
                            }
                        }
                    }
                    os.close();
                    in.close();
                    if (out.length() < 1000000) {
                        out.delete();
                        call.reject("too small");
                        return;
                    }
                    JSObject r = new JSObject();
                    r.put("path", out.getAbsolutePath());
                    call.resolve(r);
                } catch (Exception e) {
                    call.reject(String.valueOf(e.getMessage()));
                } finally {
                    busy = false;
                    if (c != null) c.disconnect();
                }
            }
        }).start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        try {
            String path = call.getString("path");
            File f = new File(path == null ? "" : path);
            File base = new File(getContext().getCacheDir(), "updates");
            if (!f.exists() || !f.getCanonicalPath().startsWith(base.getCanonicalPath())) {
                call.reject("bad path");
                return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".deltaupdate", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }
}
`);
