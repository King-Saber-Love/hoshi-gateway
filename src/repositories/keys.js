import { mapKey } from '../db/rows.js';

const UPDATE_COLUMNS = {
  userId: 'user_id',
  providerId: 'provider_id',
  label: 'label',
  secretIv: 'secret_iv',
  secretCiphertext: 'secret_ciphertext',
  secretAuthTag: 'secret_auth_tag',
  enabled: 'enabled',
};

/** User-provider key persistence. */
export function createKeysRepository(db) {
  function findById(id) {
    return mapKey(db.prepare('SELECT * FROM user_provider_keys WHERE id = ?').get(id));
  }

  function list({ userId, providerId } = {}) {
    const clauses = [];
    const values = [];
    if (userId) {
      clauses.push('user_id = ?');
      values.push(userId);
    }
    if (providerId) {
      clauses.push('provider_id = ?');
      values.push(providerId);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return db.prepare(`SELECT * FROM user_provider_keys ${where} ORDER BY created_at`).all(...values).map(mapKey);
  }

  function insert(key) {
    db.prepare(`
      INSERT INTO user_provider_keys (
        id, user_id, provider_id, label,
        secret_iv, secret_ciphertext, secret_auth_tag,
        enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      key.id,
      key.userId,
      key.providerId,
      key.label,
      key.secretIv,
      key.secretCiphertext,
      key.secretAuthTag,
      Number(key.enabled),
      key.createdAt,
      key.updatedAt,
    );
    return findById(key.id);
  }

  function update(id, patch) {
    const fields = Object.keys(patch).filter((field) => field in UPDATE_COLUMNS);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${UPDATE_COLUMNS[field]} = ?`);
      const values = fields.map((field) =>
        field === 'enabled' ? Number(patch[field]) : patch[field],
      );
      db.prepare(`
        UPDATE user_provider_keys SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  function remove(id) {
    return db.prepare('DELETE FROM user_provider_keys WHERE id = ?').run(id).changes > 0;
  }

  return { findById, list, insert, update, remove };
}
