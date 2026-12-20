import { mapUser } from '../db/rows.js';

const UPDATE_COLUMNS = {
  displayName: 'display_name',
  role: 'role',
  active: 'active',
  passwordSalt: 'password_salt',
  passwordHash: 'password_hash',
};

/** User persistence. */
export function createUsersRepository(db) {
  function findById(id) {
    return mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  }

  function findByUsername(username) {
    return mapUser(db.prepare('SELECT * FROM users WHERE username = ?').get(username));
  }

  function list() {
    return db.prepare('SELECT * FROM users ORDER BY username COLLATE NOCASE').all().map(mapUser);
  }

  function count() {
    return Number(db.prepare('SELECT COUNT(*) AS count FROM users').get().count);
  }

  function insert(user) {
    db.prepare(`
      INSERT INTO users (
        id, username, display_name, role, active,
        password_salt, password_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user.id,
      user.username,
      user.displayName,
      user.role,
      Number(user.active),
      user.passwordSalt,
      user.passwordHash,
      user.createdAt,
      user.updatedAt,
    );
    return findById(user.id);
  }

  function update(id, patch) {
    const fields = Object.keys(patch).filter((field) => field in UPDATE_COLUMNS);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${UPDATE_COLUMNS[field]} = ?`);
      const values = fields.map((field) =>
        field === 'active' ? Number(patch[field]) : patch[field],
      );
      db.prepare(`
        UPDATE users SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  return { findById, findByUsername, list, count, insert, update };
}
