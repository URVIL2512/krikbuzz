import type { ErrorRequestHandler, RequestHandler } from 'express';
import { HttpError } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';

export const notFound: RequestHandler = () => {
  throw new HttpError(404, 'not_found', 'This endpoint does not exist');
};

export const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) return next(error);

  if (error instanceof HttpError) {
    const retryAfter = error.details?.retryAfterSeconds;
    if (retryAfter !== undefined) response.set('Retry-After', String(retryAfter));
    response
      .status(error.status)
      .json({ error: error.message, code: error.code, ...error.details });
    return;
  }

  if (typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
    const message = error.status === 413 ? 'Request body is too large' : 'Malformed request';
    response.status(error.status).json({ error: message, code: 'bad_request' });
    return;
  }

  logger.error({ err: error, path: request.path }, 'Unhandled request error');
  response.status(500).json({ error: 'Something went wrong. Please try again.', code: 'internal' });
};
