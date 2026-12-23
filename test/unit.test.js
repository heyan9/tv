const test = require('node:test');
const assert = require('node:assert');
const WebSocket = require('ws');
const remote = require('../src/remote');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('遥控服务：校验令牌、指令分发、断线松键', async () => {
  const log = [];
  const rec = (n) => (...a) => log.push([n, ...a]);
  const s = await remote.start({ port: 0, input: { move: rec('move'), button: rec('button'), wheel: rec('wheel'), key: rec('key') }, onText: rec('text'), onShow: rec('show') });
  const bad = new WebSocket(`ws://127.0.0.1:${s.port}/?t=wrong`);
  await new Promise((r) => bad.on('error', r));
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/?t=${s.token}`);
  await new Promise((r) => ws.on('open', r));
  for (const m of [{ a: 'move', x: 9999, y: -3.4 }, { a: 'key', k: 'enter' }, { a: 'key', k: '__proto__' }, { a: 'text', s: '中文' }, { a: 'down', b: 'left' }]) ws.send(JSON.stringify(m));
  ws.send('garbage');
  await wait(100); ws.close(); await wait(100); s.close();
  assert.deepStrictEqual(log, [['move', 500, -3], ['key', 'enter'], ['text', '中文'], ['button', 'left', true], ['button', 'left', false]]);
});

test('Windows 上鼠标真的会动', { skip: process.platform !== 'win32' }, () => {
  const koffi = require('koffi');
  koffi.struct('POINT', { x: 'long', y: 'long' });
  const u = koffi.load('user32.dll');
  const get = u.func('bool __stdcall GetCursorPos(_Out_ POINT *p)');
  u.func('bool __stdcall SetCursorPos(int x, int y)')(100, 100);
  require('../src/input').create().move(50, 50);
  const p = {}; get(p);
  assert.ok(p.x > 100 && p.y > 100, JSON.stringify(p));
});
