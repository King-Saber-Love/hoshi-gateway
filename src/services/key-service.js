import { encryptSecret } from '../crypto.js';
import { HttpError } from '../errors.js';
import { newId } from '../ids.js';
import { optionalBoolean, requiredString } from '../validation.js';

/** User-provider key administration. */
export function createKeyService({ keys, users, providers, encryptionKey }) {
  function list(filters) {
    return keys.list(filters);
  }

  function get(id) {
    const key = keys.findById(id);
    if (!key) throw new HttpError(404, 'key_not_found', 'Key assignment not found');
    return key;
  }

  function assertReferences(userId, providerId) {
    if (!users.findById(userId)) throw new HttpError(404, 'user_not_found', 'User not found');
    if (!providers.findById(providerId)) {
      throw new HttpError(404, 'provider_not_found', 'Provider not found');
    }
  }

  function create(input) {
    const userId = requiredString(input.userId, 'userId');
    const providerId = requiredString(input.providerId, 'providerId');
    assertReferences(userId, providerId);
    const secret = encryptSecret(requiredString(input.apiKey, 'apiKey'), encryptionKey);
    const now = Date.now();
    return keys.insert({
      id: newId('key'),
      userId,
      providerId,
      label: requiredString(input.label, 'label'),
      secretIv: secret.iv,
      secretCiphertext: secret.ciphertext,
      secretAuthTag: secret.authTag,
      enabled: optionalBoolean(input.enabled, 'enabled', true),
      createdAt: now,
      updatedAt: now,
    });
  }

  function update(id, patch) {
    const key = get(id);
    const next = {};
    if ('label' in patch) next.label = requiredString(patch.label, 'label');
    if ('enabled' in patch) next.enabled = optionalBoolean(patch.enabled, 'enabled', true);
    if ('apiKey' in patch) {
      const secret = encryptSecret(requiredString(patch.apiKey, 'apiKey'), encryptionKey);
      next.secretIv = secret.iv;
      next.secretCiphertext = secret.ciphertext;
      next.secretAuthTag = secret.authTag;
    }
    if ('userId' in patch) next.userId = requiredString(patch.userId, 'userId');
    if ('providerId' in patch) next.providerId = requiredString(patch.providerId, 'providerId');
    if (next.userId || next.providerId) {
      assertReferences(next.userId ?? key.userId, next.providerId ?? key.providerId);
    }
    return keys.update(id, next);
  }

  function remove(id) {
    get(id);
    keys.remove(id);
  }

  return { list, get, create, update, remove };
}
