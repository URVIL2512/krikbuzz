import type { UserView } from '../../../shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export interface AuthResponse {
  token: string;
  user: UserView;
}

let accessToken: string | null = null;
let handleSessionLoss = () => {};

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function onSessionLoss(handler: () => void): void {
  handleSessionLoss = handler;
}

async function send(path: string, method: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('You appear to be offline. Check your connection.', 0, 'network');
  }
}

export async function refreshSession(): Promise<AuthResponse | null> {
  const response = await send('/auth/refresh', 'POST');
  const session = response.ok ? ((await response.json()) as Partial<AuthResponse>) : {};
  accessToken = session.token ?? null;
  return session.token && session.user ? { token: session.token, user: session.user } : null;
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response = await send(path, method, body);
  if (response.status === 401 && accessToken) {
    if (await refreshSession()) response = await send(path, method, body);
    else handleSessionLoss();
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      data?.error ?? 'The server could not be reached. Please try again.',
      response.status,
      data?.code ?? 'unknown',
      data?.retryAfterSeconds,
    );
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
