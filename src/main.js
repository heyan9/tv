const { app, BrowserWindow, WebContentsView, globalShortcut, ipcMain, clipboard, powerSaveBlocker } = require('electron');
const os = require('os');
const path = require('path');
const QRCode = require('qrcode');
const remote = require('./remote');
const firewall = require('./firewall');
const sites = require('./sites');

const URL_TV = process.env.TV_URL || 'https://tv.cctv.com/live/cctv13/';
const input = require('./input').create();
const loginOpts = { path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: [] };
let win, panel, server, autoTimer, hidden = false, current = URL_TV;
const T = process.env.SMOKE ? { show: 6000, keep: 3000 } : { show: 60000, keep: 30000 };

app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|CCTV13|cctv13-tv)\/\S+/gi, '');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// 把页面里最大的视频/画布所在的播放器铺满窗口
const FILL = `setInterval(() => {
  const area = (e) => e.clientWidth * e.clientHeight;
  const v = [...document.querySelectorAll('video,canvas')].filter((e) => area(e) > 40000).sort((a, b) => area(b) - area(a))[0];
  if (!v) return;
  if (!window.__tvPaused) v.paused && v.play?.().catch(() => {});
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
    clearTimeout(autoTimer);
    if (k.key === 'Escape') hideTV(); else togglePanel();
  });
}
// 二维码面板直接盖在主窗口里，避免子窗口抢不到键盘焦点
const center = () => { const [w, h] = win.getContentSize(); panel?.setBounds({ x: Math.round((w - 400) / 2), y: Math.max(0, Math.round((h - 580) / 2)), width: 400, height: Math.min(580, h) }); };
function closePanel() {
  if (!panel) return;
  const v = panel;
  panel = null;
  win.contentView.removeChildView(v);
  v.webContents.close();
  win.webContents.focus();
}
function togglePanel(auto) {
  if (panel) return closePanel();
  panel = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  panel.setBorderRadius?.(20);
  keys(panel);
  win.contentView.addChildView(panel);
  center();
  panel.webContents.loadFile(path.join(__dirname, 'panel.html'));
  if (auto !== true) panel.webContents.focus();
}
function go(url) {
  if (!/^https?:|^file:/.test(url)) return;
  current = url;
  closePanel();
  showTV();
  win.loadURL(url).catch(() => {});
}
function command(k) {
  const h = win.webContents.navigationHistory;
  if (k === 'back' && h.canGoBack()) h.goBack();
  if (k === 'reload') win.webContents.reload();
  if (k === 'play') win.webContents.executeJavaScript(`(()=>{const v=[...document.querySelectorAll('video')].sort((a,b)=>b.clientWidth-a.clientWidth)[0];if(!v)return;window.__tvPaused=!v.paused;v.paused?v.play():v.pause()})()`, true).catch(() => {});
}

function setPaused(p) {
  win.webContents.setAudioMuted(p);
  win.webContents.executeJavaScript(`window.__tvPaused=${p};document.querySelectorAll('video,audio').forEach((v)=>${p}?v.pause():v.play().catch(()=>{}))`).catch(() => {});
}
function hideTV() {
  hidden = true;
  closePanel();
  setPaused(true);
  win.minimize();
  globalShortcut.register('Escape', showTV); // 最小化期间再按 Esc 恢复
}
function resume() {
  if (!hidden) return;
  hidden = false;
  globalShortcut.unregister('Escape');
  setPaused(false);
}
function showTV() {
  if (win.isMinimized()) win.restore();
  win.show(); win.setFullScreen(true); win.focus();
  resume();
}
// 加载画面：视频开始播放（或最多 20 秒）后移除
function splash() {
  const view = new WebContentsView();
  const fit = () => { const [width, height] = win.getContentSize(); view.setBounds({ x: 0, y: 0, width, height }); };
  win.contentView.addChildView(view);
  win.on('resize', fit); fit();
  view.webContents.loadFile(path.join(__dirname, 'loading.html'));
  keys(view);
  const start = Date.now();
  const timer = setInterval(async () => {
    const ok = await win.webContents.executeJavaScript(`[...document.querySelectorAll('video')].some((v)=>v.currentTime>0)||!!document.querySelector('[data-tvfill] canvas')`).catch(() => false);
    if (!ok && Date.now() - start < 20000) return;
    clearInterval(timer);
    win.removeListener('resize', fit);
    win.contentView.removeChildView(view);
    view.webContents.close();
    if (!panel) win.webContents.focus();
  }, 500);
}

ipcMain.handle('info', async () => ({
  auto: app.getLoginItemSettings(loginOpts).openAtLogin,
  list: await Promise.all(lanIPs().map(async (x) => ({ ...x, qr: await QRCode.toDataURL(`http://${x.ip}:${server.port}/?t=${server.token}`, { width: 560 }) }))),
}));
ipcMain.handle('firewall', () => firewall.allow(server.port));
ipcMain.handle('auto', (_e, v) => {
  app.setLoginItemSettings({ ...loginOpts, openAtLogin: !!v });
  return app.getLoginItemSettings(loginOpts).openAtLogin;
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showTV);
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    win = new BrowserWindow({ fullscreen: true, backgroundColor: '#fff', autoHideMenuBar: true });
    win.removeMenu();
    splash();
    server = await remote.start({ input, onShow: showTV, sites, onGo: go, onCmd: command, onText: (s) => { clipboard.writeText(s); input.key('paste'); } });
    powerSaveBlocker.start('prevent-display-sleep');
    keys(win);
    win.on('restore', resume);
    win.on('resize', center);
    win.on('focus', () => (panel || win).webContents.focus());
    // 第三方网站一律不给摄像头、定位、通知等权限
    win.webContents.session.setPermissionRequestHandler((_w, p, cb) => cb(p === 'fullscreen'));
    // 网页弹窗一律不打开
    win.webContents.setWindowOpenHandler(({ url }) => {
      // 电视频道拦掉弹窗；其他网站的新页面在本窗口打开，手机点“返回”可退回
      if (!current.includes('cctv.com') && /^https?:/.test(url)) win.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
    win.webContents.on('dom-ready', () => win.webContents.executeJavaScript(/cctv\.com|mock\.html/.test(win.webContents.getURL()) ? FILL : '0').catch(() => {}));
    win.webContents.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3) setTimeout(() => win.loadURL(current), 5000); });
    win.loadURL(URL_TV).catch(() => {});
    if (process.env.SMOKE) require('../test/smoke')(win, () => panel, showTV, go);
    // 首次没有放行规则时，弹一次系统授权
    else firewall.exists(server.port).then((ok) => ok || firewall.allow(server.port));
    autoTimer = setTimeout(() => {
      if (panel || hidden || win.isMinimized()) return;
      togglePanel(true);
      autoTimer = setTimeout(() => closePanel(), T.keep);
    }, T.show);
  });
}
