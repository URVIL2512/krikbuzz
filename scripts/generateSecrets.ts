import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateVAPIDKeys } from 'web-push';

const ENV_FILE = '.env';
if (!existsSync(ENV_FILE)) copyFileSync('.env.example', ENV_FILE);

const vapid = generateVAPIDKeys();
const groups = [
  { JWT_SECRET: randomBytes(48).toString('base64url') },
  { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey },
];

let content = readFileSync(ENV_FILE, 'utf8');
for (const group of groups) {
  const names = Object.keys(group);
  const areAllEmpty = names.every((name) => new RegExp(`^${name}=\\s*$`, 'm').test(content));
  if (!areAllEmpty) {
    console.log(`Kept existing ${names.join(', ')}`);
    continue;
  }
  for (const [name, value] of Object.entries(group)) {
    content = content.replace(new RegExp(`^${name}=.*$`, 'm'), () => `${name}=${value}`);
  }
  console.log(`Generated ${names.join(', ')}`);
}
writeFileSync(ENV_FILE, content);
console.log('Values were written to .env and are not printed here');
