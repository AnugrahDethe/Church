const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Defer evaluating non-startup route modules until visited (cuts iOS startup JS eval time)
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: true,
    inlineRequires: true,
  },
});

module.exports = config;
