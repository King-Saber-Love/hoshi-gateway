import {
  SEED_SYSTEM_EXPERTS,
  expertCategory,
  normalizeDefinition,
} from '../domain/experts.js';
import { HttpError } from '../errors.js';
import { newId } from '../ids.js';
import { optionalBoolean, optionalString, requiredString } from '../validation.js';

function seedSystemExperts(experts) {
  if (experts.count() > 0) return;
  const now = Date.now();
  for (const item of SEED_SYSTEM_EXPERTS) {
    experts.insert({
      id: newId('exp'),
      ownerUserId: null,
      origin: 'system',
      category: item.category,
      name: item.name,
      description: item.description,
      definitionJson: JSON.stringify(normalizeDefinition({ persona: item.persona })),
      enabled: true,
      createdAt: now,
      updatedAt: now,
    });
  }
}

function canRead(expert, actor) {
  return expert.origin === 'system' || expert.ownerUserId === actor.id || actor.role === 'admin';
}

function canWrite(expert, actor) {
  return actor.role === 'admin' || (expert.origin === 'personal' && expert.ownerUserId === actor.id);
}

/** Expert registry with system/personal visibility and ownership rules. */
export function createExpertService({ experts }) {
  seedSystemExperts(experts);

  function visible(actor, id) {
    const expert = experts.findById(id);
    if (!expert || !canRead(expert, actor)) {
      throw new HttpError(404, 'expert_not_found', 'Expert not found');
    }
    return expert;
  }

  function writable(actor, id, { allowSystem = false } = {}) {
    const expert = experts.findById(id);
    if (!expert || !canWrite(expert, actor) || (expert.origin === 'system' && !allowSystem)) {
      throw new HttpError(404, 'expert_not_found', 'Expert not found');
    }
    return expert;
  }

  function list(actor, filters = {}) {
    const origin = filters.origin === undefined || filters.origin === '' ? undefined : filters.origin;
    if (origin !== undefined && origin !== 'system' && origin !== 'personal') {
      throw new HttpError(400, 'invalid_request', 'origin must be system or personal');
    }
    return experts.listVisible({
      userId: actor.id,
      isAdmin: actor.role === 'admin',
      origin,
      category: filters.category || undefined,
    });
  }

  function get(actor, id) {
    return visible(actor, id);
  }

  function create(actor, input, { allowOrigin = false } = {}) {
    let origin = 'personal';
    if (allowOrigin && input.origin !== undefined && input.origin !== null && input.origin !== '') {
      origin = input.origin === 'system' ? 'system' : 'personal';
      if (input.origin !== 'system' && input.origin !== 'personal') {
        throw new HttpError(400, 'invalid_request', 'origin must be system or personal');
      }
    }
    if (origin === 'system' && actor.role !== 'admin') {
      throw new HttpError(403, 'forbidden', 'Administrator role is required');
    }
    const now = Date.now();
    return experts.insert({
      id: newId('exp'),
      ownerUserId: origin === 'system' ? null : actor.id,
      origin,
      category: expertCategory(input.category),
      name: requiredString(input.name, 'name'),
      description: optionalString(input.description, 'description'),
      definitionJson: JSON.stringify(normalizeDefinition(input.definition)),
      enabled: optionalBoolean(input.enabled, 'enabled', true),
      createdAt: now,
      updatedAt: now,
    });
  }

  function update(actor, id, patch, options = {}) {
    const expert = writable(actor, id, options);
    const next = {};
    if ('name' in patch) next.name = requiredString(patch.name, 'name');
    if ('description' in patch) next.description = optionalString(patch.description, 'description');
    if ('category' in patch) next.category = expertCategory(patch.category);
    if ('definition' in patch) next.definitionJson = JSON.stringify(normalizeDefinition(patch.definition));
    if ('enabled' in patch) next.enabled = optionalBoolean(patch.enabled, 'enabled', true);
    if ('origin' in patch) {
      if (actor.role !== 'admin') {
        throw new HttpError(403, 'forbidden', 'Administrator role is required');
      }
      const origin = patch.origin === 'system' ? 'system' : 'personal';
      if (patch.origin !== 'system' && patch.origin !== 'personal') {
        throw new HttpError(400, 'invalid_request', 'origin must be system or personal');
      }
      next.origin = origin;
      if (origin === 'system') next.ownerUserId = null;
      else if (expert.ownerUserId === null) next.ownerUserId = actor.id;
    }
    return experts.update(id, next);
  }

  function remove(actor, id, options = {}) {
    writable(actor, id, options);
    experts.remove(id);
  }

  function listAll() {
    return experts.list();
  }

  return { list, listAll, get, create, update, remove };
}
