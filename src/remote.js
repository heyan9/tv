// 局域网遥控服务：网页 + WebSocket，带随机令牌
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { KEYS, BTN } = require('./input');

const num = (v, max) => Math.max(-max, Math.min(max, Math.round(Number(v)) || 0));

function start({ input, onText, onShow, onGo, onCmd, sites = [], port = 8913 }) {
  const token = crypto.randomBytes(12).toString('hex');
  const page = fs.readFileSync(path.join(__dirname, 'phone.html'));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(page);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  server.on('upgrade', (req, sock, head) => {
    if (new URL(req.url, 'http://x').searchParams.get('t') !== token) return sock.destroy();
    wss.handleUpgrade(req, sock, head, (ws) => {
      ws.send(JSON.stringify({ sites: sites.map((s) => s[0]) }));
      const held = new Set();
      ws.on('message', (raw) => {
        try {
          const m = JSON.parse(raw);
          if (m.a === 'move') input.move(num(m.x, 500), num(m.y, 500));
          else if (m.a === 'wheel') input.wheel(num(m.d, 1200));
          else if ((m.a === 'down' || m.a === 'up') && Object.hasOwn(BTN, m.b)) {
            input.button(m.b, m.a === 'down');
            m.a === 'down' ? held.add(m.b) : held.delete(m.b);
          } else if (m.a === 'key' && Object.hasOwn(KEYS, m.k)) input.key(m.k);
          else if (m.a === 'text' && typeof m.s === 'string') onText(m.s.slice(0, 2000));
          else if (m.a === 'show') onShow();
          else if (m.a === 'site' && sites[m.i]) onGo(sites[m.i][1]);
          else if (m.a === 'url' && /^https?:\/\//i.test(m.s)) onGo(m.s);
          else if (m.a === 'cmd' && ['back', 'reload', 'play'].includes(m.k)) onCmd(m.k);
        } catch (e) { console.error(e.message); }
      });
      ws.on('close', () => held.forEach((b) => input.button(b, false))); // 断线时松开按键
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', (e) => {
      if (e.code !== 'EADDRINUSE') return reject(e);
      server.listen(0, '0.0.0.0');
    });
    server.once('listening', () => resolve({ token, port: server.address().port, close: () => { wss.clients.forEach((c) => c.terminate()); server.close(); } }));
    server.listen(port, '0.0.0.0');
  });
}
module.exports = { start };
