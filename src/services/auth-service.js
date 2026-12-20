import { newToken, tokenDigest, verifyPassword } from '../crypto.js';
import { HttpError } from '../errors.js';

/** Authentication and bearer token lifecycle. */
export function createAuthService({ users, tokens, tokenTtlSeconds }) {
  function authenticate(username, password) {
    const user = users.findByUsername(username);
    if (!user || !user.active || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      throw new HttpError(401, 'invalid_credentials', 'Username or password is incorrect');
    }
    return user;
  }

  function issueToken(user) {
    const token = newToken();
    const expiresAt = Date.now() + tokenTtlSeconds * 1000;
    tokens.insert({
      tokenHash: tokenDigest(token),
      userId: user.id,
      expiresAt,
      createdAt: Date.now(),
    });
    return { token, tokenType: 'Bearer', expiresAt };
  }

  function resolveToken(token) {
    if (!token) {
      throw new HttpError(401, 'unauthorized', 'Authorization bearer token is required');
    }
    const record = tokens.findValid(tokenDigest(token));
    if (!record) {
      throw new HttpError(401, 'unauthorized', 'Token is missing, expired, or revoked');
    }
    const user = users.findById(record.userId);
    if (!user || !user.active) {
      throw new HttpError(401, 'unauthorized', 'Token is missing, expired, or revoked');
    }
    return { user, token, expiresAt: record.expiresAt };
  }

  function logout(token) {
    tokens.revoke(tokenDigest(token));
  }

  return { authenticate, issueToken, resolveToken, logout };
}
