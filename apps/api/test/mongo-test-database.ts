import { randomBytes } from 'node:crypto';
import { config } from '../src/config';

export function testDatabase() {
  const uri = config.testMongoUri;
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error('Set TEST_MONGODB_URI to a test MongoDB connection. See README.');
  }
  const name = `tradepilot_test_${randomBytes(12).toString('hex')}`;
  if (name === config.mongoDatabase) throw new Error('Test and application databases must differ');
  return { uri, name };
}
