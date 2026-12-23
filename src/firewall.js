// 放行遥控端口（仅限局域网），需要用户在系统授权框点一次“是”
const { execFile } = require('child_process');
const run = (cmd, args) => new Promise((r) => execFile(cmd, args, { windowsHide: true }, (e) => r(!e)));
const exists = async (port) => process.platform !== 'win32' || run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=CCTV13-${port}`]);

async function allow(port) {
  if (process.platform !== 'win32') return true;
  const exe = process.execPath.replace(/'/g, "''");
  const script = `netsh advfirewall firewall delete rule name=all dir=in program='${exe}'
netsh advfirewall firewall delete rule name=CCTV13-${port}
netsh advfirewall firewall add rule name=CCTV13-${port} dir=in action=allow protocol=TCP localport=${port} remoteip=localsubnet profile=any`;
  const b64 = Buffer.from(script, 'utf16le').toString('base64');
  await run('powershell', ['-NoProfile', '-Command', `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${b64}'`]);
  return exists(port);
}
module.exports = { exists, allow };
