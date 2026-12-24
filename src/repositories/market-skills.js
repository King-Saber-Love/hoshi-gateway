import { mapMarketSkill } from '../db/rows.js';

const SKILL_SELECT = `
  SELECT skills.*, versions.checksum
  FROM gateway_market_skills AS skills
  JOIN gateway_market_skill_versions AS versions
    ON versions.skill_id = skills.id AND versions.version = skills.latest_version
`;

/** Persistence for versioned market skills. */
export function createMarketSkillsRepository(db) {
  function findBySlug(slug) {
    return mapMarketSkill(db.prepare(`${SKILL_SELECT} WHERE skills.slug = ?`).get(slug));
  }

  function findById(id) {
    return mapMarketSkill(db.prepare(`${SKILL_SELECT} WHERE skills.id = ?`).get(id));
  }

  function list({ enabledOnly = false } = {}) {
    const filter = enabledOnly ? 'WHERE skills.enabled = 1' : '';
    return db.prepare(
      `${SKILL_SELECT} ${filter} ORDER BY skills.builtin DESC, skills.category COLLATE NOCASE, skills.name COLLATE NOCASE`,
    ).all().map(mapMarketSkill);
  }

  function insert(skill, version) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`
        INSERT INTO gateway_market_skills (
          id, slug, name, description, category, builtin, enabled, latest_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        skill.id, skill.slug, skill.name, skill.description, skill.category,
        Number(skill.builtin), Number(skill.enabled), version.version, skill.createdAt, skill.updatedAt,
      );
      insertVersion(skill.id, version);
      db.exec('COMMIT');
      return findById(skill.id);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function insertVersion(skillId, version) {
    db.prepare(`
      INSERT INTO gateway_market_skill_versions (skill_id, version, files_json, checksum, published_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(skillId, version.version, version.filesJson, version.checksum, version.publishedAt);
  }

  function publishVersion(id, version, patch = {}) {
    db.exec('BEGIN IMMEDIATE');
    try {
      insertVersion(id, version);
      const columns = {
        name: 'name',
        description: 'description',
        category: 'category',
        builtin: 'builtin',
        enabled: 'enabled',
      };
      const fields = Object.keys(patch).filter((field) => field in columns);
      const assignments = ['latest_version = ?'];
      const values = [version.version];
      for (const field of fields) {
        assignments.push(`${columns[field]} = ?`);
        values.push(field === 'builtin' || field === 'enabled' ? Number(patch[field]) : patch[field]);
      }
      assignments.push('updated_at = ?');
      values.push(version.publishedAt, id);
      db.prepare(`UPDATE gateway_market_skills SET ${assignments.join(', ')} WHERE id = ?`).run(...values);
      db.exec('COMMIT');
      return findById(id);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function update(id, patch) {
    const columns = {
      name: 'name',
      description: 'description',
      category: 'category',
      builtin: 'builtin',
      enabled: 'enabled',
    };
    const fields = Object.keys(patch).filter((field) => field in columns);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${columns[field]} = ?`);
      const values = fields.map((field) =>
        field === 'enabled' || field === 'builtin' ? Number(patch[field]) : patch[field]);
      db.prepare(`
        UPDATE gateway_market_skills SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  function getVersion(id, version) {
    const row = db.prepare(`
      SELECT version, files_json, checksum, published_at
      FROM gateway_market_skill_versions WHERE skill_id = ? AND version = ?
    `).get(id, version);
    if (!row) return null;
    return {
      version: row.version,
      files: JSON.parse(row.files_json),
      checksum: row.checksum,
      publishedAt: Number(row.published_at),
    };
  }

  function latestVersion(id) {
    const skill = findById(id);
    return skill ? getVersion(id, skill.version) : null;
  }

  function remove(id) {
    return db.prepare('DELETE FROM gateway_market_skills WHERE id = ?').run(id).changes > 0;
  }

  function count() {
    return db.prepare('SELECT COUNT(*) AS total FROM gateway_market_skills').get().total;
  }

  return { findBySlug, findById, list, insert, publishVersion, update, getVersion, latestVersion, remove, count };
}
