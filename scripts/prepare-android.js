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
  'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.POST_NOTIFICATIONS', 'android.permission.USE_BIOMETRIC'];
let add = '';
for (const p of perms) if (!m.includes(`"${p}"`)) add += `    <uses-permission android:name="${p}" />\n`;
add += '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n';
m = m.replace('</manifest>', add + '</manifest>');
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
