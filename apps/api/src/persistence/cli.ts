import { Database } from './database';
import { migrate, seed } from './migrate';

async function main(): Promise<void> {
  const db = new Database();
  try {
    const command = process.argv[2];
    if (command === 'migrate') await migrate(db.mongo);
    else if (command === 'seed') await seed(db.mongo);
    else throw new Error('Expected migrate or seed');
    console.log(`${command} complete`);
  } finally { await db.onApplicationShutdown(); }
}

void main().catch(() => {
  console.error('Database command failed. Check MONGODB_URI, database permissions, and network access.');
  process.exitCode = 1;
});
