// Prepare the exact Hermes bundles that Expo Go requests, before the phone connects.
const { setTimeout: delay } = require('node:timers/promises');

async function warm(port) {
  const origin = 'http://127.0.0.1:' + port;
  for (let attempt = 0; attempt < 60; attempt++) {
    await delay(500, undefined, { ref: process.argv[2] === '--warm-only' });
    const status = await fetch(origin + '/status', { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (status?.ok && (await status.text().catch(() => '')).includes('packager-status:running')) break;
    if (attempt === 59) throw new Error('Metro did not start on port ' + port);
  }

  for (const platform of ['ios', 'android']) {
    const response = await fetch(origin + '/', {
      headers: { 'expo-platform': platform, accept: 'application/expo+json' },
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error('Manifest request failed ' + response.status);
    const manifest = await response.json();
    if (manifest.extra?.expoClient?.slug !== 'graceconnect') return;
    const url = new URL(manifest.launchAsset.url);
    const bundle = await fetch(origin + url.pathname + url.search, {
      signal: AbortSignal.timeout(180000),
    });
    if (!bundle.ok) throw new Error(platform + ' bundle failed ' + bundle.status);
    for await (const chunk of bundle.body) { /* drain without retaining the bundle */ }
    console.log('MyChurchly ' + platform + ' ready. You can scan the Expo Go QR code.');
  }
}

if (process.argv[2] === '--warm-only') {
  warm(Number(process.argv[3] || 8081)).catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const args = process.argv.slice(2);
  if (args.includes('--offline')) process.env.FAITHLY_TIMINGS = '1';
  const portIndex = args.findIndex(arg => arg === '--port' || arg === '-p');
  const port = Number(portIndex < 0 ? process.env.RCT_METRO_PORT || 8081 : args[portIndex + 1]);
  const cli = require.resolve('expo/bin/cli');
  const options = ['start'];
  if (!args.includes('--dev-client')) options.push('--go');
  if (!args.some(arg => ['--tunnel', '--host', '--localhost', '--lan', '--offline'].includes(arg))) {
    options.push('--lan');
  }
  process.argv = [process.execPath, cli, ...options, ...args];
  require(cli);
  if (!args.includes('--dev-client') && port > 0) {
    warm(port).catch(error => console.warn('Expo Go warm-up skipped.', error.message));
  }
}
