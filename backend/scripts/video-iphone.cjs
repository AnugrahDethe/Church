const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const dir = path.resolve(__dirname, '../.local-video');
const marker = path.join(dir, 'iphone.json');
const config = path.join(dir, 'iphone.yaml');
const network = () => execFileSync('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-Command',
  "$ErrorActionPreference='Stop'; Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Private' -and $_.InterfaceAlias -like 'Wi-Fi*' } | ForEach-Object { Get-NetIPAddress -InterfaceIndex $_.InterfaceIndex -AddressFamily IPv4 | Select-Object -ExpandProperty IPAddress }",
], { encoding: 'utf8' }).trim().split(/\s+/).find(ip => net.isIPv4(ip) &&
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));

const ip = network();
if (!ip) {
  console.error('No private network available. Connect to trusted private Wi-Fi for iPhone testing.');
  process.exit(1);
}
if (fs.existsSync(marker)) {
  const { pid } = JSON.parse(fs.readFileSync(marker, 'utf8'));
  try { process.kill(pid, 0); console.error('A test server is already running.'); process.exit(1); }
  catch (err) {
    if (err.code !== 'ESRCH') throw err;
    // A crashed server's marker would prevent the health check publishing the new PID.
    fs.unlinkSync(marker);
  }
}
const base = fs.readFileSync(path.join(dir, 'local.yaml'), 'utf8');
const keys = base.slice(base.indexOf('\nkeys:'));
if (!keys.startsWith('\nkeys:')) throw Error('Missing local LiveKit credentials.');
fs.writeFileSync(config, [
  'port: 7890', 'bind_addresses: ["127.0.0.1", "' + ip + '"]',
  'rtc:', '  tcp_port: 0', '  udp_port: 7892', '  use_external_ip: false',
  '  node_ip: ' + ip, '  enable_loopback_candidate: true',
  '  ips:', '    includes: ["127.0.0.0/8", "' + ip + '/32"]', keys,
].join('\n'));
const server = spawn(path.join(dir, 'livekit-server.exe'), ['--config', config],
  { windowsHide: true, stdio: 'inherit' });
let checking = false;
const timer = setInterval(async () => {
  if (checking) return;
  checking = true;
  try {
    if (network() !== ip) throw Error('The private network changed.');
    const health = await fetch('http://127.0.0.1:7890', {signal: AbortSignal.timeout(2500)});
    if (!health.ok) throw Error('Local video service unavailable.');
    if (server.exitCode === null && !server.killed && !fs.existsSync(marker)) {
      fs.writeFileSync(marker, JSON.stringify({ ip, pid: server.pid }));
      console.log('Faithly Wi-Fi test server ready at ' + ip + '. Keep this terminal open.');
    }
  } catch (error) {
    console.error(error.message);
    server.kill();
  } finally { checking = false; }
}, 4000);
process.on('SIGINT', () => server.kill());
process.on('SIGTERM', () => server.kill());
server.once('exit', () => {
  clearInterval(timer);
  fs.rmSync(marker, {force:true});
  fs.rmSync(config, {force:true});
});
