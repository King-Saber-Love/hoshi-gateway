import { mapExpert } from '../db/rows.js';

const UPDATE_COLUMNS = {
  name: 'name',
  description: 'description',
  category: 'category',
  definitionJson: 'definition_json',
  enabled: 'enabled',
  origin: 'origin',
  ownerUserId: 'owner_user_id',
};

/** Expert persistence. */
export function createExpertsRepository(db) {
  function findById(id) {
    return mapExpert(db.prepare('SELECT * FROM experts WHERE id = ?').get(id));
  }

  function list() {
    return db.prepare('SELECT * FROM experts ORDER BY origin, category, name COLLATE NOCASE').all().map(mapExpert);
  }

  /** Visible experts: all system plus the actor's own personal (or all for admin). */
  function listVisible({ userId, isAdmin, origin, category }) {
    const clauses = [];
    const params = [];
    if (isAdmin) {
      clauses.push('1 = 1');
    } else {
      clauses.push("(origin = 'system' OR owner_user_id = ?)");
      params.push(userId);
    }
    if (origin) {
      clauses.push('origin = ?');
      params.push(origin);
    }
    if (category) {
      clauses.push('category = ?');
      params.push(category);
    }
    return db.prepare(
      `SELECT * FROM experts WHERE ${clauses.join(' AND ')} ORDER BY origin, category, name COLLATE NOCASE`,
    ).all(...params).map(mapExpert);
  }

  function insert(expert) {
    db.prepare(`
      INSERT INTO experts (
        id, owner_user_id, origin, category, name, description, definition_json,
        enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      expert.id,
      expert.ownerUserId,
      expert.origin,
      expert.category,
      expert.name,
      expert.description,
      expert.definitionJson,
      Number(expert.enabled),
      expert.createdAt,
      expert.updatedAt,
    );
    return findById(expert.id);
  }

  function update(id, patch) {
    const fields = Object.keys(patch).filter((field) => field in UPDATE_COLUMNS);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${UPDATE_COLUMNS[field]} = ?`);
      const values = fields.map((field) => (field === 'enabled' ? Number(patch[field]) : patch[field]));
      db.prepare(`
        UPDATE experts SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  function remove(id) {
    return db.prepare('DELETE FROM experts WHERE id = ?').run(id).changes > 0;
  }

  function count() {
    return db.prepare('SELECT COUNT(*) AS total FROM experts').get().total;
  }

  return { findById, list, listVisible, insert, update, remove, count };
}
