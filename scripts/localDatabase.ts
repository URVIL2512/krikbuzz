import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const dbPath = path.resolve('.local-db');
mkdirSync(dbPath, { recursive: true });

const database = await MongoMemoryReplSet.create({
  replSet: { count: 1, name: 'krikbuzz', storageEngine: 'wiredTiger' },
  instanceOpts: [{ port: 27018, dbPath }],
});

console.log('Local MongoDB is running at');
console.log('mongodb://127.0.0.1:27018/krikbuzz?replicaSet=krikbuzz');

process.on('SIGINT', async () => {
  await database.stop({ doCleanup: false });
  process.exit(0);
});
