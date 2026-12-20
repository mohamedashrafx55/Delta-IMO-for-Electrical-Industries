const { app, BrowserWindow, shell, session, Menu, dialog, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
if (!app.requestSingleInstanceLock()) { app.quit(); }
let win;
app.setAppUserModelId('com.deltaimo.production');
function create() {
  win = new BrowserWindow({
    width: 1200, height: 820, minWidth: 420, minHeight: 600,
    title: 'Delta Imo', backgroundColor: '#0a2342',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  // الروابط الخارجية (تنزيل التحديث) تفتح في المتصفح
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (/^https?:/i.test(url)) { e.preventDefault(); shell.openExternal(url); } });
  // الكاميرا والميكروفون والإشعارات
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(perm)));
  win.webContents.session.on('will-download', (e, item) => { /* نافذة حفظ عادية */ });
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());

// تنزيل مُثبّت التحديث جوه البرنامج بعداد مئوي ثم تشغيله وإغلاق البرنامج
ipcMain.handle('delta-update', async (e, url) => {
  const send = (p) => { try { e.sender.send('delta-update-progress', p); } catch (x) {} };
  try {
    if (typeof url !== 'string' || !url.startsWith('https://github.com/') || !url.includes('/releases/download/') || !/\.exe$/i.test(url)) return { ok: false, error: 'bad url' };
    const res = await net.fetch(url);
    if (!res.ok) return { ok: false, error: 'http ' + res.status };
    const total = Number(res.headers.get('content-length')) || 0;
    const chunks = []; let got = 0, lastPct = -1;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value)); got += value.length;
      if (total) { const pct = Math.min(100, Math.floor(got * 100 / total)); if (pct !== lastPct) { lastPct = pct; send({ percent: pct, got, total }); } }
    }
    const buf = Buffer.concat(chunks);
    if (buf.length < 1000000) return { ok: false, error: 'too small' };
    send({ percent: 100, got: buf.length, total: buf.length });
    const dl = app.getPath('downloads');
    const file = path.join(fs.existsSync(dl) ? dl : os.tmpdir(), 'DeltaImo-Setup-update.exe');
    fs.writeFileSync(file, buf);
    const started = await new Promise((resolve) => {
      let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
      try {
        const cp = require('child_process').spawn(file, [], { detached: true, stdio: 'ignore' });
        cp.on('error', (er) => fin({ err: String(er && er.message || er) }));
        cp.on('exit', (code) => { if (code) fin({ err: 'exit ' + code }); });
        cp.unref();
        setTimeout(() => fin({ ok: true }), 2500);
      } catch (er) { fin({ err: String(er && er.message || er) }); }
    });
    if (started.err) { try { shell.showItemInFolder(file); } catch (x) {} return { ok: false, blocked: true, file, error: started.err }; }
    setTimeout(() => app.quit(), 1500);
    return { ok: true };
  } catch (er) { return { ok: false, error: String(er && er.message || er) }; }
});
