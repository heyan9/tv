// SMOKE=1 时运行：自动按键并检查结果
const { app } = require('electron');
const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = async (win, getPanel, showTV, go) => {
  const press = (w, keyCode) => w.webContents.sendInputEvent({ type: 'keyDown', keyCode });
  let minimized = false;
  const real = win.minimize.bind(win);
  win.minimize = () => { minimized = true; real(); };
  try {
    await wait(4000);
    const splashGone = win.contentView.children.length <= 1;
    const fill = await win.webContents.executeJavaScript(`(()=>{const r=document.querySelector('[data-tvfill]')?.getBoundingClientRect();return r&&r.width===innerWidth&&r.height===innerHeight})()`);
    await wait(3500); const autoShow = !!getPanel();
    await wait(3000); const autoHide = !getPanel();
    press(win, 'Space'); await wait(2000);
    const panel = getPanel();
    const qr = panel && await panel.webContents.executeJavaScript(`document.querySelector('#q').src.startsWith('data:image')`);
    if (panel) fs.writeFileSync('panel.png', (await panel.webContents.capturePage()).toPNG());
    press(win, 'Escape'); await wait(500);
    const paused = win.webContents.isAudioMuted(), closed = !getPanel();
    showTV(); await wait(500);
    go('data:'); go(win.webContents.getURL() + '?2'); await wait(2000);
    press(win, 'Space'); await wait(1000);
    const switched = win.webContents.getURL().endsWith('?2') && !!getPanel();
    const result = { switched, splashGone, autoShow, autoHide, paused, resumed: !win.webContents.isAudioMuted(), fill: !!fill, qr: !!qr, escMinimize: minimized, panelClosed: closed };
    console.log('SMOKE', JSON.stringify(result));
    app.exit(Object.values(result).every(Boolean) ? 0 : 1);
  } catch (e) { console.error(e); app.exit(1); }
};
