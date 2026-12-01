require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') });
module.exports = {
  '/api': {
    target: `http://127.0.0.1:${process.env.API_PORT || 3000}`,
    secure: false,
    ws: true,
  },
};
