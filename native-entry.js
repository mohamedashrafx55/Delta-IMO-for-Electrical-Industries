// جسر بين البرنامج (HTML) وإمكانيات الموبايل الأصلية (Capacitor)
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import { App } from '@capacitor/app';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';

const NB = {
  // حفظ ملف (CSV/JSON/...) ومشاركته (فتحه/حفظه/إرساله)
  async saveShare(name, text) {
    const path = String(name).replace(/[^\w.\-؀-ۿ ]/g, '_');
    const r = await Filesystem.writeFile({ path, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: path, url: r.uri, dialogTitle: path });
  },
  // فتح رابط خارجي (تنزيل التحديث)
  async open(url) { await Browser.open({ url }); },
  async exit() { try { await App.exitApp(); } catch (e) {} },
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
