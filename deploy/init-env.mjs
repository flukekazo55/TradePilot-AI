import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const setting = key => template.match(new RegExp(`^${key}=(.+)$`, 'm'))[1];
const password = randomBytes(32).toString('hex');
const database = new URL('postgresql://127.0.0.1');
database.username = setting('POSTGRES_USER');
database.password = password;
database.port = setting('POSTGRES_PORT');
database.pathname = setting('POSTGRES_DB');
const accessKey = randomBytes(32).toString('hex');
const envFile = new URL('../.env', import.meta.url);
const config = template
  .replace(/^POSTGRES_PASSWORD=$/m, `POSTGRES_PASSWORD=${password}`)
  .replace(/^DATABASE_URL=$/m, `DATABASE_URL=${database.href}`)
  .replace(/^TEST_DATABASE_URL=$/m, `TEST_DATABASE_URL=${database.href}_test`)
  .replace(/^INVESTMENT_ACCESS_KEY=$/m, `INVESTMENT_ACCESS_KEY=${accessKey}`);

try {
  writeFileSync(envFile, config, { mode: 0o600, flag: 'wx' });
  console.log('Created .env with a unique local PostgreSQL password.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  if (process.argv[2] !== '--investment-access') {
    console.log('.env already exists. Left the existing configuration in place.');
  } else {
    const current = readFileSync(envFile, 'utf8');
    if (/^INVESTMENT_ACCESS_KEY=/m.test(current)) {
      console.log('INVESTMENT_ACCESS_KEY already exists in .env.');
    } else {
      writeFileSync(envFile, `\nINVESTMENT_ACCESS_KEY=${accessKey}\n`, { flag: 'a', mode: 0o600 });
      console.log('Added the workspace key to .env.');
    }
  }
}
