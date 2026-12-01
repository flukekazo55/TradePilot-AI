import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

function file(path) {
  return new URL(`../${path}`, import.meta.url);
}

function readEnv(path) {
  try { return readFileSync(file(path), 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}

function setting(contents, key) {
  const line = contents.match(new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=(.*)$`, 'm'))?.[1]?.trim();
  if (!line) return undefined;
  const [, doubleQuoted, singleQuoted, unquoted] = line.match(/^(?:"([^"]*)"|'([^']*)'|([^#]*))/);
  return doubleQuoted ?? singleQuoted ?? unquoted.trim();
}

function mongoSettings(current, template) {
  const user = setting(current, 'MONGO_USER') || setting(template, 'MONGO_USER');
  const password = setting(current, 'MONGO_PASSWORD') || randomBytes(32).toString('hex');
  const port = setting(current, 'MONGO_PORT') || setting(template, 'MONGO_PORT');
  const database = setting(current, 'MONGODB_DATABASE') || setting(template, 'MONGODB_DATABASE');
  const credentials = `${encodeURIComponent(user)}:${encodeURIComponent(password)}`;
  const uri = `mongodb://${credentials}@127.0.0.1:${port}/?authSource=admin&replicaSet=tradepilot&directConnection=true`;
  return { MONGO_USER: user, MONGO_PASSWORD: password, MONGO_PORT: port, MONGODB_DATABASE: database, MONGODB_URI: uri, TEST_MONGODB_URI: uri };
}

function fill(contents, settings) {
  for (const [key, value] of Object.entries(settings)) {
    const line = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`, 'm');
    if (setting(contents, key)) continue;
    contents = line.test(contents) ? contents.replace(line, () => `${key}=${value}`) : `${contents.trimEnd()}\n${key}=${value}\n`;
  }
  return contents;
}

function save(path, existing, updated) {
  if (updated === existing) return;
  writeFileSync(file(path), updated, { mode: 0o600, flag: existing === undefined ? 'wx' : 'w' });
  console.log(`${existing === undefined ? 'Created' : 'Updated'} ${path}`);
}

const backendPath = 'apps/api/.env';
const backendTemplate = readFileSync(file(`${backendPath}.example`), 'utf8');
const existingBackend = readEnv(backendPath);
const legacy = existingBackend === undefined ? readEnv('.env') : undefined;
const backend = existingBackend ?? legacy ?? backendTemplate;
const keyOnly = existingBackend !== undefined && process.argv[2] === '--investment-access';
const mongo = keyOnly || setting(backend, 'MONGODB_URI') ? {} : mongoSettings(backend, backendTemplate);
save(backendPath, existingBackend, fill(backend, { ...mongo, INVESTMENT_ACCESS_KEY: randomBytes(32).toString('hex') }));

const frontendPath = 'apps/web/.env';
const existingFrontend = readEnv(frontendPath);
if (existingFrontend === undefined) {
  const template = readFileSync(file(`${frontendPath}.example`), 'utf8');
  const port = Number(setting(backend, 'API_PORT') || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be a valid port');
  save(frontendPath, undefined, template.replace(/^WEB_API_PORT=.*$/m, `WEB_API_PORT=${port}`));
}
