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
        <receiver android:name=".InstallReceiver" android:exported="false" />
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
// 4) Firebase (إشعارات Push): google-services.json + بلجن جريدل
const gsSrc = path.join(__dirname, '..', 'android-config', 'google-services.json');
if (fs.existsSync(gsSrc)) {
  fs.copyFileSync(gsSrc, path.join(A, 'app/google-services.json'));
  const rp = path.join(A, 'build.gradle');
  let rg = fs.readFileSync(rp, 'utf8');
  if (!rg.includes('com.google.gms:google-services')) rg = rg.replace(/dependencies\s*\{/, d0 => d0 + "\n        classpath 'com.google.gms:google-services:4.4.2'");
  fs.writeFileSync(rp, rg);
  let ag = fs.readFileSync(gp, 'utf8');
  if (!/com\.google\.gms\.google-services/.test(ag)) ag += "\napply plugin: 'com.google.gms.google-services'\n";
  fs.writeFileSync(gp, ag);
  console.log('firebase configured');
}


// 3) إضافة ApkInstaller (تنزيل بعداد مئوي + فتح صفحة التثبيت) + تسجيلها في MainActivity
// أيقونة الإشعارات: لوجو أبيض شفاف للشريط + لوجو ملوّن كبير
const NOTIF = path.join(__dirname, '..', 'assets', 'notif');
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  const dd = path.join(A, 'app/src/main/res/drawable-' + d); fs.mkdirSync(dd, { recursive: true });
  fs.copyFileSync(path.join(NOTIF, 'ic_stat_deltaimo_' + d + '.png'), path.join(dd, 'ic_stat_deltaimo.png'));
}
const dn = path.join(A, 'app/src/main/res/drawable-nodpi'); fs.mkdirSync(dn, { recursive: true });
fs.copyFileSync(path.join(NOTIF, 'ic_notif_large.png'), path.join(dn, 'ic_notif_large.png'));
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
fs.writeFileSync(path.join(jd, 'InstallReceiver.java'), `package com.deltaimo.production;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

public class InstallReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = (Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { ctx.startActivity(confirm); } catch (Throwable t) { ApkInstaller.emitError("confirm: " + t.getMessage()); }
            }
        } else if (status != PackageInstaller.STATUS_SUCCESS) {
            ApkInstaller.emitError(status + ": " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        }
    }
}
`);
fs.writeFileSync(path.join(jd, 'ApkInstaller.java'), `package com.deltaimo.production;

import android.Manifest;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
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
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

@CapacitorPlugin(name = "ApkInstaller")
public class ApkInstaller extends Plugin {
    private volatile boolean busy = false;
    static ApkInstaller inst;

    @Override
    public void load() {
        inst = this;
    }

    static void emitError(String msg) {
        try {
            if (inst != null) {
                JSObject o = new JSObject();
                o.put("message", msg);
                inst.notifyListeners("installError", o);
            }
        } catch (Throwable ignored) {}
    }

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
                    if (total > 0 && out.length() != total) {
                        out.delete();
                        call.reject("incomplete " + out.length() + "/" + total);
                        return;
                    }
                    // نتأكد إن الملف سليم (ZIP كامل بكل الـ CRC) وإن جهازك قادر يقراه كـ APK
                    try {
                        ZipFile zf = new ZipFile(out);
                        byte[] zb = new byte[65536];
                        Enumeration<? extends ZipEntry> en = zf.entries();
                        while (en.hasMoreElements()) {
                            ZipEntry ze = en.nextElement();
                            InputStream zi = zf.getInputStream(ze);
                            while (zi.read(zb) != -1) { }
                            zi.close();
                        }
                        zf.close();
                    } catch (Exception ze) {
                        out.delete();
                        call.reject("corrupt zip: " + ze.getMessage());
                        return;
                    }
                    PackageInfo api = getContext().getPackageManager().getPackageArchiveInfo(out.getAbsolutePath(), 0);
                    if (api == null) {
                        out.delete();
                        call.reject("device cannot parse apk");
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
        File f = null;
        try {
            String path = call.getString("path");
            f = new File(path == null ? "" : path);
            File base = new File(getContext().getCacheDir(), "updates");
            if (!f.exists() || !f.getCanonicalPath().startsWith(base.getCanonicalPath())) {
                call.reject("bad path");
                return;
            }
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
            return;
        }
        // الطريقة الأساسية: جلسة PackageInstaller (بدون مشاركة ملف عبر رابط، أضمن على كل الأجهزة)
        try {
            Context ctx = getContext();
            PackageInstaller pin = ctx.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            sp.setAppPackageName(ctx.getPackageName());
            int id = pin.createSession(sp);
            PackageInstaller.Session sess = pin.openSession(id);
            try {
                InputStream in = new FileInputStream(f);
                OutputStream os = sess.openWrite("delta.apk", 0, f.length());
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) != -1) os.write(buf, 0, n);
                sess.fsync(os);
                os.close();
                in.close();
                Intent cb = new Intent(ctx, InstallReceiver.class);
                cb.setAction("com.deltaimo.production.INSTALL_RESULT");
                int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pend = PendingIntent.getBroadcast(ctx, id, cb, fl);
                sess.commit(pend.getIntentSender());
            } catch (Exception we) {
                try { sess.abandon(); } catch (Throwable ignored) {}
                throw we;
            } finally {
                try { sess.close(); } catch (Throwable ignored) {}
            }
            call.resolve();
            return;
        } catch (Exception se) {
            // نكمل بالطريقة التانية
        }
        try {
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
