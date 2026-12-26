import { type HydratedDocument, model, Schema } from 'mongoose';

export interface User {
  email: string;
  name: string;
  passwordHash: string;
  role: 'fan' | 'admin';
}

export type UserDocument = HydratedDocument<User>;

const userSchema = new Schema<User>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
  },
  { timestamps: true },
);

export const UserModel = model<User>('User', userSchema);
