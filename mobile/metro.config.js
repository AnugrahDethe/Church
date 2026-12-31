const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Defer evaluating non-startup route modules until visited (cuts iOS startup JS eval time)
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: true,
    inlineRequires: true,
  },
});

// Trace slow device downloads without logging query strings or request headers.
if (process.env.FAITHLY_TIMINGS === '1') {
  const enhance = config.server.enhanceMiddleware;
  config.server.enhanceMiddleware = (middleware, server) => {
    const next = enhance ? enhance(middleware, server) : middleware;
    return (req, res, done) => {
      const path = req.url.split('?')[0];
      if (path === '/' || path.endsWith('.bundle') || path.startsWith('/assets/')) {
        const start = Date.now();
        const kind = path === '/' ? 'manifest' : path.endsWith('.bundle') ? 'bundle' : 'asset';
        const source = req.socket.remoteAddress?.endsWith('127.0.0.1') ? 'local' : 'LAN';
        console.log('[MyChurchly]', source, kind, 'requested', new Date().toISOString());
        res.once('close', () => console.log('[MyChurchly]', source, kind,
          res.writableFinished ? res.statusCode : 'interrupted', Date.now() - start, 'ms'));
      }
      return next(req, res, done);
    };
  };
}

module.exports = config;
