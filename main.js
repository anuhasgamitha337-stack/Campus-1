const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const license = require('./license');

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const KEYWORDS = ['assignment', 'exam', 'deadline', 'submission', 'quiz'];
let win, syncTimer = null, syncUrl = '', syncing = false;

const dir = () => app.getPath('userData');
const dataFile = () => path.join(dir(), 'unihub-data.json');
const licFile = () => path.join(dir(), 'license.json');
const attachDir = () => { const d = path.join(dir(), 'attachments'); fs.mkdirSync(d, { recursive: true }); return d; };
const readJSON = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 1000, minHeight: 640, backgroundColor: '#0a1020',
    title: 'UniHub', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile('index.html');
}

app.setAppUserModelId('com.unihub.app');
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });

// ---- Data & license ----
ipcMain.handle('data:load', () => readJSON(dataFile()));
ipcMain.handle('data:save', (_e, d) => { fs.writeFileSync(dataFile(), JSON.stringify(d, null, 2)); return true; });
ipcMain.handle('license:state', () => { const l = readJSON(licFile()); return { valid: !!(l && license.check(l.key)), key: l && l.key }; });
ipcMain.handle('license:activate', (_e, key) => {
  if (!license.check(key)) return { valid: false };
  fs.writeFileSync(licFile(), JSON.stringify({ key: key.trim().toUpperCase(), at: Date.now() }));
  return { valid: true };
});

// ---- Attachments ----
ipcMain.handle('file:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Documents, slides & images', extensions: ['pdf', 'docx', 'doc', 'pptx', 'zip', 'png', 'jpg', 'jpeg', 'txt'] }]
  });
  if (r.canceled) return [];
  return r.filePaths.map((src) => {
    const name = path.basename(src);
    const dest = path.join(attachDir(), crypto.randomBytes(4).toString('hex') + '-' + name);
    fs.copyFileSync(src, dest);
    return { name, path: dest };
  });
});
const inside = (p) => path.resolve(p).startsWith(path.resolve(attachDir()) + path.sep);
ipcMain.handle('file:open', (_e, p) => (inside(p) ? shell.openPath(p) : 'Blocked'));
ipcMain.handle('file:delete', (_e, p) => { try { if (inside(p)) fs.unlinkSync(p); } catch {} return true; });

// ---- Campus email (persistent partition) ----
ipcMain.handle('email:connect', (_e, url) => new Promise((resolve) => {
  const w = new BrowserWindow({
    width: 1000, height: 760, title: 'Sign in to your campus email', parent: win, autoHideMenuBar: true,
    webPreferences: { partition: 'persist:campus', contextIsolation: true, nodeIntegration: false }
  });
  w.webContents.setUserAgent(CHROME_UA);
  w.loadURL(url || 'https://mail.google.com', { userAgent: CHROME_UA });
  let last = '', hops = 0, done = false;
  const finish = () => { if (done) return; done = true; resolve({ connected: !/accounts\.google|login|signin|sso/i.test(last) && hops > 0 }); };
  const nav = (_ev, u) => {
    last = u; hops++;
    if (/mail\.google\.com\/mail\/.*#(inbox|all)/i.test(u)) { finish(); setTimeout(() => !w.isDestroyed() && w.close(), 800); }
  };
  w.webContents.on('did-navigate', nav);
  w.webContents.on('did-navigate-in-page', nav);
  w.on('closed', finish);
}));

const SCAN = `(() => {
  const kw = ${JSON.stringify(KEYWORDS)};
  let rows = [...document.querySelectorAll('tr.zA')];
  const gmail = rows.length > 0;
  if (!gmail) rows = [...document.querySelectorAll('tr, [role="row"], [role="listitem"], li')];
  const out = [];
  rows.slice(0, 60).forEach((r) => {
    const q = (s) => ((r.querySelector(s) || {}).innerText || '').trim();
    let sender, subject, snippet;
    if (gmail) { sender = q('.yW'); subject = q('.bog'); snippet = q('.y2').replace(/^\\s*-\\s*/, ''); }
    else { const p = (r.innerText || '').split('\\n').map((s) => s.trim()).filter(Boolean); sender = p[0] || ''; subject = p[1] || p[0] || ''; snippet = p.slice(2).join(' '); }
    const text = (sender + ' ' + subject + ' ' + snippet).toLowerCase();
    const hit = kw.filter((k) => text.includes(k));
    if (subject && hit.length) out.push({ sender, subject, snippet: snippet.slice(0, 220), keywords: hit, unread: r.classList.contains('zE') });
  });
  return out;
})()`;

async function runSync() {
  if (syncing || !syncUrl) return;
  syncing = true; send('email:status', { state: 'syncing' });
  const w = new BrowserWindow({ show: false, webPreferences: { partition: 'persist:campus', contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  w.webContents.setUserAgent(CHROME_UA);
  try {
    await w.loadURL(syncUrl, { userAgent: CHROME_UA });
    await new Promise((r) => setTimeout(r, 9000)); // let the webmail UI render
    if (/accounts\.google|login|signin|sso/i.test(w.webContents.getURL())) {
      send('email:status', { state: 'login', message: 'Session expired. Reconnect your campus email.' });
    } else {
      const items = await w.webContents.executeJavaScript(SCAN);
      const emails = items.map((m) => ({ ...m, id: crypto.createHash('md5').update(m.sender + m.subject).digest('hex'), at: Date.now() }));
      send('email:alerts', emails);
      send('email:status', { state: 'ok', message: `Checked inbox, ${emails.length} relevant email(s).`, at: Date.now() });
    }
  } catch (err) {
    send('email:status', { state: 'error', message: 'Sync failed: ' + err.message });
  } finally { if (!w.isDestroyed()) w.destroy(); syncing = false; }
}
ipcMain.handle('email:start', (_e, url) => {
  syncUrl = url || 'https://mail.google.com';
  clearInterval(syncTimer);
  syncTimer = setInterval(runSync, 15 * 60 * 1000);
  setTimeout(runSync, 3000);
  return true;
});
ipcMain.handle('email:sync', () => { runSync(); return true; });

// ---- Real inbox (IMAP / Microsoft Graph): see mail.js. Credentials are sealed with the OS keychain. ----
const mail = require('./mail');
const wrap = (fn) => async (_e, a) => { try { return { ok: true, ...(await fn(a)) }; } catch (e) { return { ok: false, error: mail.friendly(e) }; } };
ipcMain.handle('mail:imapConnect', wrap(mail.imapConnect));
ipcMain.handle('mail:graphStart', wrap(mail.graphStart));
ipcMain.handle('mail:graphFinish', wrap(mail.graphFinish));
ipcMain.handle('mail:graphCancel', wrap(mail.graphCancel));
ipcMain.handle('mail:fetch', wrap(mail.fetchMail));
ipcMain.handle('mail:forget', wrap(mail.forget));
ipcMain.handle('mail:openUrl', (_e, u) => (/^https:\/\/(www\.)?(microsoft\.com|login\.microsoftonline\.com)\//i.test(String(u)) ? shell.openExternal(u) : false));