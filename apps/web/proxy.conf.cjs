const { resolve } = require('node:path');
const { parsed } = require('dotenv').config({ path: resolve(__dirname, '.env'), processEnv: {} });
const port = Number(process.env.WEB_API_PORT || parsed?.WEB_API_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('WEB_API_PORT must be a valid port');

module.exports = {
  '/api': {
    target: `http://127.0.0.1:${port}`,
    secure: false,
    ws: true,
  },
};
