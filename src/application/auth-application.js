import { presentUser } from '../presenters.js';

/** Authentication use cases exposed to HTTP adapters. */
export function createAuthApplication({ auth }) {
  function authenticate(username, password) {
    return presentUser(auth.authenticate(username, password));
  }

  function issueToken(user) {
    return auth.issueToken({ id: user.id });
  }

  function resolveToken(token) {
    const session = auth.resolveToken(token);
    return {
      user: presentUser(session.user),
      token: session.token,
      expiresAt: session.expiresAt,
    };
  }

  function logout(token) {
    auth.logout(token);
  }

  return { authenticate, issueToken, resolveToken, logout };
}
