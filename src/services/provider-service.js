import { DEFAULT_PROVIDER_TYPE, PROVIDER_TYPES, isProviderType } from '../domain/provider-types.js';
import { HttpError } from '../errors.js';
import { newId } from '../ids.js';
import { optionalBoolean, optionalModels, optionalString, requiredString } from '../validation.js';

function providerType(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!isProviderType(value)) {
    const allowed = PROVIDER_TYPES.map((item) => item.value).join(', ');
    throw new HttpError(400, 'invalid_request', `type must be one of: ${allowed}`);
  }
  return value;
}

/** Provider administration. */
export function createProviderService({ providers }) {
  function list() {
    return providers.list();
  }

  function get(id) {
    const provider = providers.findById(id);
    if (!provider) throw new HttpError(404, 'provider_not_found', 'Provider not found');
    return provider;
  }

  function create(input) {
    const now = Date.now();
    return providers.insert({
      id: newId('prv'),
      name: requiredString(input.name, 'name'),
      type: providerType(input.type, DEFAULT_PROVIDER_TYPE),
      baseUrl: requiredString(input.baseUrl, 'baseUrl'),
      description: optionalString(input.description, 'description'),
      models: optionalModels(input.models, 'models'),
      enabled: optionalBoolean(input.enabled, 'enabled', true),
      createdAt: now,
      updatedAt: now,
    });
  }

  function update(id, patch) {
    const provider = get(id);
    const next = {};
    if ('name' in patch) next.name = requiredString(patch.name, 'name');
    if ('baseUrl' in patch) next.baseUrl = requiredString(patch.baseUrl, 'baseUrl');
    if ('type' in patch) next.type = providerType(patch.type, provider.type);
    if ('description' in patch) next.description = optionalString(patch.description, 'description');
    if ('models' in patch) next.models = optionalModels(patch.models, 'models');
    if ('enabled' in patch) next.enabled = optionalBoolean(patch.enabled, 'enabled', true);
    return providers.update(id, next);
  }

  function remove(id) {
    get(id);
    providers.remove(id);
  }

  return { list, get, create, update, remove };
}
