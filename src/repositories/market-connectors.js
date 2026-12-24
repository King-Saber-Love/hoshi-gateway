import { mapMarketConnector } from '../db/rows.js';

const CONNECTOR_COLUMNS = `
  id, slug, name, description, category, icon, package_name, version,
  requires_account, policy, enabled, created_at, updated_at
`;

/** Persistence for the enterprise connector catalog. */
export function createMarketConnectorsRepository(db) {
  function findBySlug(slug) {
    return mapMarketConnector(
      db.prepare(`SELECT ${CONNECTOR_COLUMNS} FROM gateway_market_connectors WHERE slug = ?`).get(slug),
    );
  }

  function findById(id) {
    return mapMarketConnector(
      db.prepare(`SELECT ${CONNECTOR_COLUMNS} FROM gateway_market_connectors WHERE id = ?`).get(id),
    );
  }

  function list({ enabledOnly = false } = {}) {
    const filter = enabledOnly ? 'WHERE enabled = 1' : '';
    return db.prepare(
      `SELECT ${CONNECTOR_COLUMNS} FROM gateway_market_connectors ${filter}
       ORDER BY category COLLATE NOCASE, name COLLATE NOCASE`,
    ).all().map(mapMarketConnector);
  }

  function insert(connector) {
    db.prepare(`
      INSERT INTO gateway_market_connectors (
        id, slug, name, description, category, icon, package_name, version,
        requires_account, policy, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      connector.id, connector.slug, connector.name, connector.description, connector.category,
      connector.icon, connector.packageName, connector.version,
      Number(connector.requiresAccount), connector.policy, Number(connector.enabled),
      connector.createdAt, connector.updatedAt,
    );
    return findById(connector.id);
  }

  function update(id, patch) {
    const columns = {
      name: 'name',
      description: 'description',
      category: 'category',
      icon: 'icon',
      packageName: 'package_name',
      version: 'version',
      requiresAccount: 'requires_account',
      policy: 'policy',
      enabled: 'enabled',
    };
    const fields = Object.keys(patch).filter((field) => field in columns);
    if (fields.length > 0) {
      const assignments = fields.map((field) => `${columns[field]} = ?`);
      const values = fields.map((field) =>
        field === 'enabled' || field === 'requiresAccount' ? Number(patch[field]) : patch[field]);
      db.prepare(`
        UPDATE gateway_market_connectors SET ${assignments.join(', ')}, updated_at = ? WHERE id = ?
      `).run(...values, Date.now(), id);
    }
    return findById(id);
  }

  function remove(id) {
    return db.prepare('DELETE FROM gateway_market_connectors WHERE id = ?').run(id).changes > 0;
  }

  function count() {
    return db.prepare('SELECT COUNT(*) AS total FROM gateway_market_connectors').get().total;
  }

  return { findBySlug, findById, list, insert, update, remove, count };
}
