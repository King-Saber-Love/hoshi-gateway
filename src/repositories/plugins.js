import { mapPlugin } from '../db/rows.js';

const UPDATE_COLUMNS = {
  name: 'name',
  version: 'version',
  description: 'description',
  githubUrl: 'github_url',
  manifestUrl: 'manifest_url',
  checksum: 'checksum',
  enabled: 'enabled',
  required: 'required',
};

/** Plugin persistence. */
export function createPluginsRepository(db) {
  function findById(id) {
    return mapPlugin(db.prepare('SELECT * FROM plugins WHERE id = ?').get(id));
  }

  function list() {
    return db.prepare('SELECT * FROM plugins ORDER BY name COLLATE NOCASE').all().map(mapPlugin);
  }

  function insert(plugin) {
    db.prepare(`
      INSERT INTO plugins (
        id, name, version, description, github_url, manifest_url, checksum,
        enabled, required, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      plugin.id,
      plugin.name,
      plugin.version,
      plugin.description,
      plugin.githubUrl,
      plugin.manifestUrl,
      plugin.checksum,
      Number(plugin.enabled),
      Number(plugin.required),
      plugin.createdAt,
      plugin.updatedAt,
    );
    return findById(plugin.id);
  }

  function update(id, patch) {
    const fields = Object.keys(patch).filter((field) => field in UPDATE_COLUMNS);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${UPDATE_COLUMNS[field]} = ?`);
      const values = fields.map((field) =>
        field === 'enabled' ? Number(patch[field]) : patch[field],
      );
      db.prepare(`
        UPDATE plugins SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  function remove(id) {
    return db.prepare('DELETE FROM plugins WHERE id = ?').run(id).changes > 0;
  }

  return { findById, list, insert, update, remove };
}
