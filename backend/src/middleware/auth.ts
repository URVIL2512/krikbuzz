import type { RequestHandler, Response } from 'express';
import type { UserDocument } from '../models/User.js';
import type { AuthService } from '../services/authService.js';
import { HttpError } from '../utils/httpError.js';

export function requireAuth(authService: AuthService): RequestHandler {
  return async (request, response, next) => {
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new HttpError(401, 'authentication_required', 'Please log in to continue');
    }
    response.locals.user = await authService.verifyAccessToken(token);
    next();
  };
}

export const requireAdmin: RequestHandler = (_request, response, next) => {
  if (currentUser(response).role !== 'admin') {
    throw new HttpError(403, 'admin_required', 'Only administrators can do this');
  }
  next();
};

export function currentUser(response: Response): UserDocument {
  return response.locals.user as UserDocument;
}
