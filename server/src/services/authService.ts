import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { UserView } from '../../../shared/types.js';
import type { Env } from '../config/env.js';
import { SessionModel } from '../models/Session.js';
import { type UserDocument, UserModel } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

const PASSWORD_ROUNDS = 10;
export const SESSION_DURATION_MS = 14 * 24 * 60 * 60 * 1000;
const UNKNOWN_USER_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), PASSWORD_ROUNDS);

export interface SignupInput {
  email: string;
  password: string;
  name: string;
}

export function toUserView(user: UserDocument): UserView {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class AuthService {
  constructor(private readonly env: Pick<Env, 'JWT_SECRET' | 'JWT_EXPIRES_IN'>) {}

  async signup({ email, password, name }: SignupInput): Promise<UserDocument> {
    const passwordHash = await bcrypt.hash(password, PASSWORD_ROUNDS);
    try {
      return await UserModel.create({ email, name, passwordHash, role: 'fan' });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new HttpError(409, 'email_taken', 'An account with this email already exists');
      }
      throw error;
    }
  }

  async login(email: string, password: string): Promise<UserDocument> {
    const user = await UserModel.findOne({ email }).select('+passwordHash');
    const isValid = await bcrypt.compare(password, user?.passwordHash ?? UNKNOWN_USER_HASH);
    if (!user || !isValid) {
      throw new HttpError(401, 'invalid_credentials', 'Incorrect email or password');
    }
    return user;
  }

  createAccessToken(user: UserDocument): string {
    return jwt.sign({}, this.env.JWT_SECRET, {
      subject: user.id,
      algorithm: 'HS256',
      expiresIn: this.env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  }

  async verifyAccessToken(token: string): Promise<UserDocument> {
    try {
      const payload = jwt.verify(token, this.env.JWT_SECRET, { algorithms: ['HS256'] });
      const user = await UserModel.findById(payload.sub);
      if (user) return user;
    } catch (error) {
      if (!(error instanceof jwt.JsonWebTokenError)) throw error;
    }
    throw new HttpError(401, 'invalid_token', 'Your session is invalid or has expired');
  }

  async createSession(user: UserDocument): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await SessionModel.create({
      tokenHash: hashSessionToken(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + SESSION_DURATION_MS),
    });
    return token;
  }

  async restoreSession(token: string | undefined): Promise<UserDocument | null> {
    if (!token) return null;
    const session = await SessionModel.findOne({
      tokenHash: hashSessionToken(token),
      expiresAt: { $gt: new Date() },
    });
    return session ? UserModel.findById(session.userId) : null;
  }

  async endSession(token: string | undefined): Promise<void> {
    if (token) await SessionModel.deleteOne({ tokenHash: hashSessionToken(token) });
  }
}
