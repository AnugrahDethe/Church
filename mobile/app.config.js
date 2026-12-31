const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE === 'development') {
    const plist = config.ios.infoPlist;
    plist.NSLocalNetworkUsageDescription = 'Connect to the MyChurchly development server for calls on your local Wi-Fi.';
    plist.NSAppTransportSecurity = {
      ...plist.NSAppTransportSecurity,
      NSAllowsLocalNetworking: true,
    };
  }
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(path.join(__dirname, 'google-services.json')) && './google-services.json');
  if (googleServicesFile) config.android.googleServicesFile = googleServicesFile;
  return config;
};
