// ينسخ app/index.html إلى www/ (للموبايل) وإلى desktop/app/ (للكمبيوتر)
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(root, 'app', 'index.html');
let html = fs.readFileSync(src, 'utf8');
const ver = process.env.APP_VERSION;
if (ver) {
  const before = html;
  html = html.replace(/const APP_VERSION='[^']*'/, `const APP_VERSION='${ver}'`);
  if (before === html && !before.includes(`APP_VERSION='${ver}'`)) { console.error('لم يتم العثور على APP_VERSION داخل index.html'); process.exit(1); }
  console.log('APP_VERSION =', ver);
}
const repo = process.env.UPDATE_REPO;
if (repo) html = html.replace(/UPDATE_REPO_DEFAULT='[^']*'/, `UPDATE_REPO_DEFAULT='${repo}'`);
for (const d of ['www', path.join('desktop', 'app')]) {
  fs.mkdirSync(path.join(root, d), { recursive: true });
  fs.writeFileSync(path.join(root, d, 'index.html'), html);
}
console.log('synced index.html -> www/, desktop/app/');
