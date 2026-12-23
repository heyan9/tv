// SMOKE=1 时运行：自动按键并检查结果
const { app } = require('electron');
const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = async (win, getPanel) => {
  const press = (w, keyCode) => w.webContents.sendInputEvent({ type: 'keyDown', keyCode });
  let minimized = false;
  const real = win.minimize.bind(win);
  win.minimize = () => { minimized = true; real(); };
  try {
    await wait(4000);
    const fill = await win.webContents.executeJavaScript(`(()=>{const r=document.querySelector('[data-tvfill]')?.getBoundingClientRect();return r&&r.width===innerWidth&&r.height===innerHeight})()`);
    press(win, 'Space'); await wait(2000);
    const panel = getPanel();
    const qr = panel && await panel.webContents.executeJavaScript(`document.querySelector('#q').src.startsWith('data:image')`);
    if (panel) fs.writeFileSync('panel.png', (await panel.webContents.capturePage()).toPNG());
    press(win, 'Escape'); await wait(500);
    const result = { fill: !!fill, qr: !!qr, escMinimize: minimized, panelClosed: !getPanel() };
    console.log('SMOKE', JSON.stringify(result));
    app.exit(Object.values(result).every(Boolean) ? 0 : 1);
  } catch (e) { console.error(e); app.exit(1); }
};
