// Windows 鼠标/键盘注入
const KEYS = { enter: [0x0D], back: [0x08], space: [0x20], esc: [0x1B], tab: [0x09], up: [0x26], down: [0x28], left: [0x25], right: [0x27], volup: [0xAF], voldown: [0xAE], mute: [0xAD], desktop: [0x5B, 0x44], paste: [0x11, 0x56] };
const BTN = { left: [0x02, 0x04], right: [0x08, 0x10] };

function create() {
  if (process.platform !== 'win32') return { move() {}, button() {}, wheel() {}, key() {} };
  const u = require('koffi').load('user32.dll');
  const mouse = u.func('void __stdcall mouse_event(uint32 f, int32 dx, int32 dy, int32 d, uintptr_t e)');
  const kbd = u.func('void __stdcall keybd_event(uint8 vk, uint8 sc, uint32 f, uintptr_t e)');
  return {
    move: (x, y) => mouse(0x01, x, y, 0, 0),
    button: (b, down) => mouse(BTN[b][down ? 0 : 1], 0, 0, 0, 0),
    wheel: (d) => mouse(0x800, 0, 0, d, 0),
    key(name) {
      const k = KEYS[name];
      const ext = (v) => (v >= 0x25 && v <= 0x28) || v === 0x5B ? 1 : 0;
      k.forEach((v) => kbd(v, 0, ext(v), 0));
      [...k].reverse().forEach((v) => kbd(v, 0, ext(v) | 2, 0));
    },
  };
}
module.exports = { create, KEYS, BTN };
