import {
  normalizeMarketConnectorPatch,
  normalizeNewMarketConnector,
  normalizeConnectorSlug,
} from '../domain/market-connectors.js';
import { HttpError } from '../errors.js';
import { newId } from '../ids.js';

/** Enterprise connector catalog: which official connector bundles are offered and how. */
export function createMarketConnectorService({ marketConnectors }) {
  function create(input) {
    const connector = normalizeNewMarketConnector(input);
    if (marketConnectors.findBySlug(connector.slug)) {
      throw new HttpError(409, 'connector_slug_exists', 'A connector with this slug already exists');
    }
    const now = Date.now();
    return marketConnectors.insert({
      ...connector,
      id: newId('conn'),
      createdAt: now,
      updatedAt: now,
    });
  }

  function list({ enabledOnly = false } = {}) {
    return marketConnectors.list({ enabledOnly });
  }

  function get(slug, { includeDisabled = false } = {}) {
    const normalizedSlug = normalizeConnectorSlug(slug);
    const connector = marketConnectors.findBySlug(normalizedSlug);
    if (!connector || (!includeDisabled && !connector.enabled)) {
      throw new HttpError(404, 'connector_not_found', 'Connector not found');
    }
    return connector;
  }

  function update(slug, input) {
    const connector = get(slug, { includeDisabled: true });
    const patch = normalizeMarketConnectorPatch(input);
    if (Object.keys(patch).length > 0) marketConnectors.update(connector.id, patch);
    return marketConnectors.findById(connector.id);
  }

  function remove(slug) {
    const connector = get(slug, { includeDisabled: true });
    marketConnectors.remove(connector.id);
  }

  function count() {
    return marketConnectors.count();
  }

  return { create, list, get, update, remove, count };
}
