const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(path.join(__dirname, 'google-services.json')) && './google-services.json');
  if (googleServicesFile) config.android.googleServicesFile = googleServicesFile;
  return config;
};
