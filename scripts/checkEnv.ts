import { envSchema } from '../backend/src/config/env.js';

const features: [string, string[]][] = [
  ['Database', ['MONGODB_URI']],
  ['Authentication', ['JWT_SECRET']],
  ['AI features', ['GEMINI_API_KEY']],
  ['Push notifications', ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']],
  ['Multi-instance scaling (optional)', ['REDIS_URL']],
];

for (const [feature, names] of features) {
  const missing = names.filter((name) => !process.env[name]?.trim());
  console.log(`${missing.length === 0 ? 'READY  ' : 'MISSING'} ${feature}: ${(missing.length ? missing : names).join(', ')}`);
}

const result = envSchema.safeParse(process.env);
if (!result.success) {
  console.error('\nThe server cannot start:');
  for (const issue of result.error.issues) console.error(`- ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}
console.log('\nThe environment is valid. No values were printed.');
