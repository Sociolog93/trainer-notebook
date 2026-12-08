// Тетрадь тренера — отдельная программа для Windows (Electron)
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell, Notification, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

app.setAppUserModelId('team.itc.trainernotebook');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

if (!app.requestSingleInstanceLock()) { app.quit(); }

const WEB = path.join(__dirname, 'web');
let DATA, MEDIA, DB_FILE, BACKUPS;
let db = {};
let win = null;
let saveTimer = null;

/* ---------- хранилище ---------- */
function initPaths() {
  DATA = app.getPath('userData');
  MEDIA = path.join(DATA, 'media');
  BACKUPS = path.join(DATA, 'backups');
  DB_FILE = path.join(DATA, 'notebook.json');
  for (const d of [DATA, MEDIA, BACKUPS]) fs.mkdirSync(d, { recursive: true });
}
function loadDb() {
  for (const f of [DB_FILE, DB_FILE + '.bak']) {
    try { if (fs.existsSync(f)) { db = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; return; } } catch (e) { console.error('load', f, e); }
  }
  db = {};
}
function writeDbNow() {
  clearTimeout(saveTimer); saveTimer = null;
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db));
  if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, DB_FILE + '.bak');
  fs.renameSync(tmp, DB_FILE);
}
function saveDb() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { writeDbNow(); } catch (e) { console.error('save', e); } }, 400); }
function dailyBackup() {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    const d = new Date(); const name = `notebook-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const target = path.join(BACKUPS, name);
    if (!fs.existsSync(target)) fs.copyFileSync(DB_FILE, target);
    const all = fs.readdirSync(BACKUPS).filter(f => f.startsWith('notebook-')).sort();
    all.slice(0, Math.max(0, all.length - 14)).forEach(f => fs.rmSync(path.join(BACKUPS, f), { force: true }));
  } catch (e) { console.error('backup', e); }
}
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf', 'image/svg+xml': 'svg' };
const mediaFile = (id) => {
  if (!/^[A-Za-z0-9-]+_(png|jpg|gif|webp|pdf|svg)$/.test(id)) return null;
  const ext = id.split('_').pop();
  return path.join(MEDIA, id.slice(0, -(ext.length + 1)) + '.' + ext);
};

/* ---------- окно ---------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 760, minHeight: 560,
    title: 'Тетрадь тренера',
    backgroundColor: '#131417',
    autoHideMenuBar: true,
    show: false,
    icon: path.join(__dirname, 'web', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { openLink(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://local/')) { e.preventDefault(); openLink(url); } });
  win.webContents.session.setSpellCheckerLanguages(['ru', 'uk', 'en-US']);
  win.loadURL('app://local/index.html');
}
function openLink(url) {
  if (/^https?:\/\//i.test(url)) { shell.openExternal(url); return; }
  const m = url.match(/^app:\/\/local\/_blob\/([A-Za-z0-9_-]+)$/);
  if (m) { const f = mediaFile(m[1]); if (f && fs.existsSync(f)) shell.openPath(f); }
}
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Файл', submenu: [
      { label: 'Открыть папку с данными', click: () => shell.openPath(DATA) },
      { type: 'separator' }, { role: 'quit', label: 'Выход' }] },
    { label: 'Правка', submenu: [
      { role: 'undo', label: 'Отменить' }, { role: 'redo', label: 'Повторить' }, { type: 'separator' },
      { role: 'cut', label: 'Вырезать' }, { role: 'copy', label: 'Копировать' }, { role: 'paste', label: 'Вставить' }, { role: 'selectAll', label: 'Выделить всё' }] },
    { label: 'Вид', submenu: [
      { role: 'reload', label: 'Обновить' }, { role: 'zoomIn', label: 'Крупнее' }, { role: 'zoomOut', label: 'Мельче' }, { role: 'resetZoom', label: 'Обычный размер' },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'Во весь экран' }] },
    { label: 'Справка', submenu: [
      { label: 'Проверить обновления', click: () => checkUpdates(true) },
      { label: 'Версия ' + app.getVersion(), enabled: false }] }
  ]));
  // контекстное меню с проверкой орфографии и копированием
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    for (const s of p.dictionarySuggestions || []) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
    if (p.misspelledWord) items.push({ label: 'Добавить в словарь', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' });
    if (p.isEditable) items.push({ role: 'cut', label: 'Вырезать' }, { role: 'copy', label: 'Копировать' }, { role: 'paste', label: 'Вставить' });
    else if (p.selectionText) items.push({ role: 'copy', label: 'Копировать' });
    if (p.mediaType === 'image' && p.srcURL) items.push({ label: 'Скопировать картинку', click: () => win.webContents.copyImageAt(p.x, p.y) });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

/* ---------- обновления через GitHub ---------- */
let updater = null;
function send(s) { if (win && !win.isDestroyed()) win.webContents.send('upd', { version: app.getVersion(), ...s }); }
function setupUpdater() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch (e) { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-available', (i) => send({ state: 'downloading', version: i.version }));
  updater.on('download-progress', (p) => send({ state: 'downloading', version: updater.__v || '', percent: Math.round(p.percent) }));
  updater.on('update-downloaded', (i) => send({ state: 'ready', version: i.version }));
  updater.on('error', (e) => { if (updater.__manual) send({ state: 'error', manual: true, message: String(e && e.message || e).slice(0, 160) }); updater.__manual = false; });
  updater.on('update-not-available', () => { if (updater.__manual) send({ state: 'none', manual: true }); updater.__manual = false; });
  setTimeout(() => checkUpdates(false), 4000);
  setInterval(() => checkUpdates(false), 30 * 60 * 1000);
  // проверка при возвращении к окну программы, не чаще раза в 5 минут
  let lastFocus = Date.now();
  win.on('focus', () => { if (Date.now() - lastFocus > 5 * 60 * 1000) { lastFocus = Date.now(); checkUpdates(false); } });
}
function checkUpdates(manual) {
  if (!updater) { if (manual) send({ state: 'error', manual: true, message: 'обновления работают только в установленной программе' }); return; }
  updater.__manual = manual;
  updater.checkForUpdates().then(r => { if (r && r.updateInfo) updater.__v = r.updateInfo.version; }).catch(() => {});
}

/* ---------- запуск ---------- */
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  initPaths(); loadDb(); dailyBackup();

  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p.startsWith('/_blob/')) {
      const f = mediaFile(p.slice(7));
      if (!f || !fs.existsSync(f)) return new Response('not found', { status: 404 });
      return net.fetch(pathToFileURL(f).toString());
    }
    if (p === '/' || p === '') p = '/index.html';
    const f = path.normalize(path.join(WEB, p));
    if (!f.startsWith(WEB) || !fs.existsSync(f)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });

  ipcMain.handle('db:load', () => db);
  ipcMain.handle('db:set', (_e, id, doc) => { if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) throw new Error('bad id'); db[id] = doc; saveDb(); return true; });
  ipcMain.handle('db:del', (_e, id) => { delete db[id]; saveDb(); return true; });
  ipcMain.handle('media:put', (_e, bytes, type) => {
    const ext = EXT[type]; if (!ext) throw new Error('unsupported type ' + type);
    const base = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    fs.writeFileSync(path.join(MEDIA, base + '.' + ext), Buffer.from(bytes));
    return base + '_' + ext;
  });
  ipcMain.handle('file:save', async (_e, name, data) => {
    const safe = String(name || 'file').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 150);
    const ext = path.extname(safe).slice(1);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), safe), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (r.canceled || !r.filePath) return 'declined';
    fs.writeFileSync(r.filePath, typeof data === 'string' ? data : Buffer.from(data));
    shell.showItemInFolder(r.filePath);
    return 'saved';
  });
  ipcMain.handle('notify', (_e, body) => { if (Notification.isSupported()) new Notification({ title: 'Тетрадь тренера', body: String(body).slice(0, 300), icon: path.join(__dirname, 'web', 'icon.png') }).show(); return true; });
  ipcMain.handle('http:get', async (_e, url) => {
    if (typeof url !== 'string' || !url.startsWith('https://docs.google.com/spreadsheets/d/')) throw new Error('blocked');
    const r = await net.fetch(url, { redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const ct = r.headers.get('content-type') || '';
    if (ct.includes('text/html')) throw new Error('Таблица не открыта по ссылке для просмотра');
    return await r.text();
  });
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('upd:check', () => { checkUpdates(true); return true; });
  ipcMain.handle('upd:install', () => { try { writeDbNow(); } catch (e) {} if (updater) updater.quitAndInstall(false, true); return true; });

  createWindow();
  buildMenu();
  setupUpdater();
});
app.on('before-quit', () => { try { if (saveTimer) writeDbNow(); } catch (e) {} });
app.on('window-all-closed', () => app.quit());
