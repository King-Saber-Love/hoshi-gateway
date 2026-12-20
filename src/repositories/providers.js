import { mapProvider } from '../db/rows.js';

const UPDATE_COLUMNS = {
  name: 'name',
  type: 'type',
  baseUrl: 'base_url',
  description: 'description',
  models: 'models',
  enabled: 'enabled',
};

/** Provider persistence. */
export function createProvidersRepository(db) {
  function findById(id) {
    return mapProvider(db.prepare('SELECT * FROM providers WHERE id = ?').get(id));
  }

  function list() {
    return db.prepare('SELECT * FROM providers ORDER BY name COLLATE NOCASE').all().map(mapProvider);
  }

  function insert(provider) {
    db.prepare(`
      INSERT INTO providers (
        id, name, type, base_url, description, models, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      provider.id,
      provider.name,
      provider.type,
      provider.baseUrl,
      provider.description,
      JSON.stringify(provider.models ?? []),
      Number(provider.enabled),
      provider.createdAt,
      provider.updatedAt,
    );
    return findById(provider.id);
  }

  function update(id, patch) {
    const fields = Object.keys(patch).filter((field) => field in UPDATE_COLUMNS);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${UPDATE_COLUMNS[field]} = ?`);
      const values = fields.map((field) =>
        field === 'enabled'
          ? Number(patch[field])
          : field === 'models'
            ? JSON.stringify(patch[field])
            : patch[field],
      );
      db.prepare(`
        UPDATE providers SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  function remove(id) {
    return db.prepare('DELETE FROM providers WHERE id = ?').run(id).changes > 0;
  }

  return { findById, list, insert, update, remove };
}
