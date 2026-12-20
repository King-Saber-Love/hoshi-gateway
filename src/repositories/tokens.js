import { mapToken } from '../db/rows.js';

/** Bearer token persistence. */
export function createTokensRepository(db) {
  function findValid(tokenHash, now = Date.now()) {
    return mapToken(db.prepare(`
      SELECT * FROM tokens
      WHERE token_hash = ? AND revoked = 0 AND expires_at > ?
    `).get(tokenHash, now));
  }

  function insert(token) {
    db.prepare(`
      INSERT INTO tokens (token_hash, user_id, expires_at, revoked, created_at)
      VALUES (?, ?, ?, 0, ?)
    `).run(token.tokenHash, token.userId, token.expiresAt, token.createdAt);
    return mapToken(db.prepare('SELECT * FROM tokens WHERE token_hash = ?').get(token.tokenHash));
  }

  function revoke(tokenHash) {
    return db.prepare('UPDATE tokens SET revoked = 1 WHERE token_hash = ?').run(tokenHash).changes > 0;
  }

  function revokeForUser(userId) {
    return db.prepare('UPDATE tokens SET revoked = 1 WHERE user_id = ?').run(userId).changes > 0;
  }

  return { findValid, insert, revoke, revokeForUser };
}
