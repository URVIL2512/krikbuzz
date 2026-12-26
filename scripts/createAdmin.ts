import mongoose from 'mongoose';
import { UserModel } from '../backend/src/models/User.js';

const email = process.argv[2]?.trim().toLowerCase();
const uri = process.env.MONGODB_URI;

if (!email || !uri) {
  console.error('Usage: npm run create:admin -- fan@example.com');
  console.error('Sign up with this email first. MONGODB_URI must be set.');
  process.exit(1);
}

await mongoose.connect(uri);
const user = await UserModel.findOneAndUpdate(
  { email },
  { $set: { role: 'admin' } },
  { returnDocument: 'after' },
);
await mongoose.disconnect();

if (!user) {
  console.error('No account uses this email. Sign up in the app first.');
  process.exit(1);
}
console.log(`${user.name} is now an administrator`);
