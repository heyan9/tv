const { app, BrowserWindow, ipcMain, clipboard, powerSaveBlocker } = require('electron');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const remote = require('./remote');

const URL_TV = process.env.TV_URL || 'https://tv.cctv.com/live/cctv13/';
const input = require('./input').create();
const loginOpts = { path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: [] };
let win, panel, server;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// 把页面里最大的视频/画布所在的播放器铺满窗口
const FILL = `setInterval(() => {
  const area = (e) => e.clientWidth * e.clientHeight;
  const v = [...document.querySelectorAll('video,canvas')].filter((e) => area(e) > 40000).sort((a, b) => area(b) - area(a))[0];
  if (!v) return;
  v.paused && v.play?.().catch(() => {});
  if (document.querySelector('[data-tvfill]')) return;
  const box = document.getElementById('player') || v.parentElement;
  box.setAttribute('data-tvfill', '');
  for (let p = box.parentElement; p; p = p.parentElement) p.setAttribute('data-tvup', '');
  const s = document.createElement('style');
  s.textContent = 'html,body{overflow:hidden!important;background:#000!important}[data-tvup]{transform:none!important;filter:none!important;z-index:auto!important;position:static!important}[data-tvfill]{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;margin:0!important;z-index:2147483647!important;background:#000!important}[data-tvfill] video,[data-tvfill] canvas{width:100%!important;height:100%!important;object-fit:contain!important}';
  document.head.appendChild(s);
  dispatchEvent(new Event('resize'));
}, 1000);`;

function lanIPs() {
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, l]) => l.filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254')).map((i) => ({ name, ip: i.address })))
    .sort((a, b) => score(a) - score(b));
}
const score = (x) => (/vethernet|vmware|virtual|vpn|tun|tap|wsl/i.test(x.name) ? 10 : 0) + (x.ip.startsWith('192.168.') ? 0 : 1);

function keys(w) {
  w.webContents.on('before-input-event', (e, k) => {
    if (k.code !== 'Space' && k.key !== 'Escape') return;
    e.preventDefault();
    if (k.type !== 'keyDown' || k.isAutoRepeat) return;
    if (k.key === 'Escape') { panel?.close(); win.minimize(); } else togglePanel();
  });
}
function togglePanel() {
  if (panel) return panel.close();
  panel = new BrowserWindow({ parent: win, width: 400, height: 540, frame: false, resizable: false, alwaysOnTop: true, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  keys(panel);
  panel.on('closed', () => { panel = null; });
  panel.loadFile(path.join(__dirname, 'panel.html'));
}
function showTV() {
  if (win.isMinimized()) win.restore();
  win.show(); win.setFullScreen(true); win.focus();
}

ipcMain.handle('info', async () => ({
  auto: app.getLoginItemSettings(loginOpts).openAtLogin,
  list: await Promise.all(lanIPs().map(async (x) => ({ ...x, qr: await QRCode.toDataURL(`http://${x.ip}:${server.port}/?t=${server.token}`, { width: 560 }) }))),
}));
ipcMain.handle('auto', (_e, v) => {
  app.setLoginItemSettings({ ...loginOpts, openAtLogin: !!v });
  return app.getLoginItemSettings(loginOpts).openAtLogin;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showTV);
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    server = await remote.start({ input, onShow: showTV, onText: (s) => { clipboard.writeText(s); input.key('paste'); } });
    powerSaveBlocker.start('prevent-display-sleep');
    win = new BrowserWindow({ fullscreen: true, backgroundColor: '#000', autoHideMenuBar: true });
    win.removeMenu();
    keys(win);
    // 网页弹窗一律不打开
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('dom-ready', () => win.webContents.executeJavaScript(FILL).catch(() => {}));
    win.webContents.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3) setTimeout(() => win.loadURL(URL_TV), 5000); });
    win.loadURL(URL_TV).catch(() => {});
    if (process.env.SMOKE) require('../test/smoke')(win, () => panel);
  });
}
