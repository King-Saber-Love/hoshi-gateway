import { HttpError } from '../errors.js';
import { bearerToken } from '../http.js';

/** Resolve the bearer token for a request. */
export function requireSession(req, context) {
  return context.application.auth.resolveToken(bearerToken(req));
}

/** Require an administrator bearer token. */
export function requireAdmin(req, context) {
  const session = requireSession(req, context);
  if (session.user.role !== 'admin') {
    throw new HttpError(403, 'forbidden', 'Administrator role is required');
  }
  return session;
}
