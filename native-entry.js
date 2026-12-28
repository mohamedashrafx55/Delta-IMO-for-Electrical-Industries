// جسر بين البرنامج (HTML) وإمكانيات الموبايل الأصلية (Capacitor)
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';

const NB = {
  // حفظ ملف (CSV/JSON/...) ومشاركته (فتحه/حفظه/إرساله)
  async saveShare(name, text) {
    const path = String(name).replace(/[^\w.\-؀-ۿ ]/g, '_');
    const r = await Filesystem.writeFile({ path, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: path, url: r.uri, dialogTitle: path });
  },
  // حفظ ملف ثنائي (xlsx/docx) من base64 ومشاركته
  async saveShareB64(name, b64) {
    const path = String(name).replace(/[^\w.\-؀-ۿ ]/g, '_');
    const r = await Filesystem.writeFile({ path, data: b64, directory: Directory.Cache });
    await Share.share({ title: path, url: r.uri, dialogTitle: path });
  },
  // فتح رابط خارجي (تنزيل التحديث)
  async open(url) { await Browser.open({ url }); },
  async exit() { try { await App.exitApp(); } catch (e) {} },
  // حفظ نسخة تلقائية في مجلد المستندات بدون نافذة مشاركة
  async autoSave(name, text) {
    const path = 'DeltaImo-Backups/' + String(name).replace(/[^\w.\-]/g, '_');
    await Filesystem.writeFile({ path, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
  },
  // جدولة إشعارات تذكير النسخ الاحتياطي (تعمل والبرنامج مغلق)
  async scheduleReminders(list, title, body) {
    try {
      const pend = await LocalNotifications.getPending();
      if (pend.notifications && pend.notifications.length) await LocalNotifications.cancel({ notifications: pend.notifications.filter(n => n.id >= 9100 && n.id < 9200).map(n => ({ id: n.id })) });
      if (!list || !list.length) return;
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return;
      const items = list.slice(0, 20).map((r, i) => {
        const [h, m] = String(r.time || '15:30').split(':').map(Number);
        const on = { hour: h || 0, minute: m || 0 };
        if (r.freq === 'weekly') on.weekday = (+r.dow || 0) + 1;
        if (r.freq === 'monthly') on.day = Math.min(28, Math.max(1, +r.dom || 1));
        return { id: 9100 + i, title: title || 'Delta Imo', body: body || '', smallIcon: 'ic_stat_deltaimo', largeIcon: 'ic_notif_large', iconColor: '#2139a8', schedule: { on, allowWhileIdle: true } };
      });
      await LocalNotifications.schedule({ notifications: items });
    } catch (e) {}
  },
  // التنبيه اليومي: جدولة 7 أيام قدّام بنغمة المستخدم (قناة إشعارات لكل نغمة)
  async scheduleDaily(items, sound, chName) {
    try {
      const snd = sound || 'bell';
      const ch = 'deltaimo-' + snd;
      try { await LocalNotifications.createChannel({ id: ch, name: chName || 'Delta Imo', importance: snd === 'off' ? 3 : 4, visibility: 1, vibration: true, sound: snd === 'off' ? '' : 'deltaimo_' + snd + '.wav' }); } catch (e) {}
      const pend = await LocalNotifications.getPending();
      if (pend.notifications && pend.notifications.length) {
        const old = pend.notifications.filter(n => n.id >= 9200 && n.id < 9300);
        if (old.length) await LocalNotifications.cancel({ notifications: old.map(n => ({ id: n.id })) });
      }
      if (!items || !items.length) return;
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return;
      await LocalNotifications.schedule({ notifications: items.slice(0, 14).map((r, i) => ({ id: 9200 + i, title: r.title, body: r.body, smallIcon: 'ic_stat_deltaimo', largeIcon: 'ic_notif_large', iconColor: '#2139a8', channelId: ch, schedule: { at: new Date(r.at), allowWhileIdle: true } })) });
    } catch (e) {}
  },
  // تنبيهات المهام: جدولة مواعيد محددة (حتى 60) حتى والتطبيق مقفول
  async scheduleTasks(items, sound, chName) {
    try {
      const snd = sound || 'bell';
      const ch = 'deltaimo-' + snd;
      try { await LocalNotifications.createChannel({ id: ch, name: chName || 'Delta Imo', importance: snd === 'off' ? 3 : 4, visibility: 1, vibration: true, sound: snd === 'off' ? '' : 'deltaimo_' + snd + '.wav' }); } catch (e) {}
      const pend = await LocalNotifications.getPending();
      if (pend.notifications && pend.notifications.length) {
        const old = pend.notifications.filter(n => n.id >= 9500 && n.id < 9600);
        if (old.length) await LocalNotifications.cancel({ notifications: old.map(n => ({ id: n.id })) });
      }
      if (!items || !items.length) return;
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return;
      await LocalNotifications.schedule({ notifications: items.slice(0, 60).map((r, i) => ({ id: 9500 + i, title: r.title, body: r.body, smallIcon: 'ic_stat_deltaimo', largeIcon: 'ic_notif_large', iconColor: '#2139a8', channelId: ch, schedule: { at: new Date(r.at), allowWhileIdle: true } })) });
    } catch (e) {}
  },
  bioOk: false,
  async bioAuth(reason) {
    await BiometricAuth.authenticate({
      reason: reason || 'Delta Imo',
      cancelTitle: 'إلغاء',
      allowDeviceCredential: true,
      androidTitle: 'Delta Imo',
      androidSubtitle: 'تأكيد الهوية'
    });
  }
};

// تنزيل وتثبيت التحديث جوه البرنامج (إضافة أندرويد مكتوبة في prepare-android.js)
const ApkInstaller = registerPlugin('ApkInstaller');
// حالة الأذونات الحقيقية على الأندرويد + الإشعارات + لون أشرطة النظام
NB.perms = () => ApkInstaller.perms();
NB.barColor = (c) => ApkInstaller.barColor({ color: c }).catch(() => {});
const mapN = (d) => (d === 'granted' ? 'granted' : d === 'denied' ? 'denied' : 'prompt');
NB.notifPerm = async () => { const r = await LocalNotifications.checkPermissions(); return mapN(r.display); };
NB.notifAsk = async () => { const r = await LocalNotifications.requestPermissions(); return mapN(r.display); };
// إشعار فوري (اختبار / تنبيه والبرنامج مفتوح) بنغمة المستخدم
NB.notifyNow = async (title, body, sound, chName) => {
  const snd = sound || 'bell';
  const ch = 'deltaimo-' + snd;
  try { await LocalNotifications.createChannel({ id: ch, name: chName || 'Delta Imo', importance: snd === 'off' ? 3 : 4, visibility: 1, vibration: true, sound: snd === 'off' ? '' : 'deltaimo_' + snd + '.wav' }); } catch (e) {}
  await LocalNotifications.schedule({ notifications: [{ id: 9300 + Math.floor(Math.random() * 90), title: title || 'Delta Imo', body: body || '', smallIcon: 'ic_stat_deltaimo', largeIcon: 'ic_notif_large', iconColor: '#2139a8', channelId: ch, schedule: { at: new Date(Date.now() + 600), allowWhileIdle: true } }] });
};
NB.apk = {
  canInstall: () => ApkInstaller.canInstall(),
  openSettings: () => ApkInstaller.openSettings(),
  download: (url) => ApkInstaller.download({ url }),
  install: (path) => ApkInstaller.install({ path }),
  onProgress: (cb) => ApkInstaller.addListener('progress', cb),
  onInstallError: (cb) => ApkInstaller.addListener('installError', cb)
};


// إشعارات Push (FCM): تسجيل الجهاز وإرجاع التوكن للبرنامج
NB.pushInit = async (onToken) => {
  try {
    try { await PushNotifications.createChannel({ id: 'deltaimo_push', name: 'Delta Imo', importance: 5, visibility: 1, vibration: true }); } catch (e) {}
    await PushNotifications.removeAllListeners();
    PushNotifications.addListener('registration', (t) => { try { onToken && onToken(t.value); } catch (e) {} });
    PushNotifications.addListener('registrationError', () => {});
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive !== 'granted') perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return false;
    await PushNotifications.register();
    return true;
  } catch (e) { return false; }
};

window.NativeBridge = NB;

(async () => {
  try {
    const info = await BiometricAuth.checkBiometry();
    NB.bioOk = !!info.isAvailable;
  } catch (e) { NB.bioOk = false; }
  try {
    App.addListener('backButton', () => {
      if (typeof window.__onBack === 'function') window.__onBack();
      else App.exitApp();
    });
  } catch (e) {}
  window.dispatchEvent(new Event('nativeready'));
})();
