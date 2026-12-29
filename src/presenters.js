import { decryptSecret } from './crypto.js';

/** Public user fields. */
export function presentUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** Public provider fields. */
export function presentProvider(provider) {
  return {
    id: provider.id,
    name: provider.name,
    type: provider.type,
    baseUrl: provider.baseUrl,
    description: provider.description,
    models: [...(provider.models ?? [])],
    enabled: provider.enabled,
    createdAt: provider.createdAt,
    updatedAt: provider.updatedAt,
  };
}

function maskSecret(plaintext) {
  if (plaintext.length <= 8) return '****';
  return `${plaintext.slice(0, 4)}****${plaintext.slice(-4)}`;
}

/** Public key assignment fields with optional decrypted secret. */
export function presentKey(key, encryptionKey, includeSecret = false) {
  const plaintext = decryptSecret(
    { iv: key.secretIv, ciphertext: key.secretCiphertext, authTag: key.secretAuthTag },
    encryptionKey,
  );
  return {
    id: key.id,
    userId: key.userId,
    providerId: key.providerId,
    label: key.label,
    enabled: key.enabled,
    apiKeyPreview: maskSecret(plaintext),
    ...(includeSecret ? { apiKey: plaintext } : {}),
    createdAt: key.createdAt,
    updatedAt: key.updatedAt,
  };
}

/** Public plugin fields. */
export function presentPlugin(plugin) {
  return {
    id: plugin.id,
    name: plugin.name,
    version: plugin.version,
    description: plugin.description,
    githubUrl: plugin.githubUrl,
    manifestUrl: plugin.manifestUrl,
    checksum: plugin.checksum,
    enabled: plugin.enabled,
    required: plugin.required,
    createdAt: plugin.createdAt,
    updatedAt: plugin.updatedAt,
  };
}

function parseDefinition(value) {
  try {
    return JSON.parse(value);
  } catch {
    return { persona: '', skillRequirements: [], connectorRequirements: [] };
  }
}

/** Public expert fields. Summary omits the definition body. */
export function presentExpert(expert, includeDefinition = true) {
  return {
    id: expert.id,
    ownerUserId: expert.ownerUserId,
    origin: expert.origin,
    category: expert.category,
    name: expert.name,
    description: expert.description,
    ...(includeDefinition ? { definition: parseDefinition(expert.definitionJson) } : {}),
    enabled: expert.enabled,
    createdAt: expert.createdAt,
    updatedAt: expert.updatedAt,
  };
}

/** Public market skill metadata; the bundle is served separately. */
export function presentMarketSkill(skill) {
  return {
    id: skill.id,
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    category: skill.category,
    builtin: skill.builtin,
    enabled: skill.enabled,
    version: skill.version,
    checksum: skill.checksum,
    createdAt: skill.createdAt,
    updatedAt: skill.updatedAt,
  };
}

/** Public enterprise connector metadata. */
export function presentMarketConnector(connector) {
  return {
    id: connector.id,
    slug: connector.slug,
    name: connector.name,
    description: connector.description,
    category: connector.category,
    icon: connector.icon,
    packageName: connector.packageName,
    version: connector.version,
    requiresAccount: connector.requiresAccount,
    policy: connector.policy,
    enabled: connector.enabled,
    createdAt: connector.createdAt,
    updatedAt: connector.updatedAt,
  };
}
