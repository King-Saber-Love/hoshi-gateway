/** Map a users row to the internal user record. */
export function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    active: Boolean(row.active),
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Parse the stored provider model list JSON, falling back to an empty list. */
function parseModels(value) {
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** Map a providers row to the internal provider record. */
export function mapProvider(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    baseUrl: row.base_url,
    description: row.description,
    models: parseModels(row.models),
    enabled: Boolean(row.enabled),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Map a user_provider_keys row to the internal key record. */
export function mapKey(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    providerId: row.provider_id,
    label: row.label,
    secretIv: row.secret_iv,
    secretCiphertext: row.secret_ciphertext,
    secretAuthTag: row.secret_auth_tag,
    enabled: Boolean(row.enabled),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Map a plugins row to the internal plugin record. */
export function mapPlugin(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    description: row.description,
    githubUrl: row.github_url ?? '',
    manifestUrl: row.manifest_url,
    checksum: row.checksum,
    enabled: Boolean(row.enabled),
    required: Boolean(row.required),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Map an experts row to the internal expert record. */
export function mapExpert(row) {
  if (!row) return null;
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    origin: row.origin,
    category: row.category,
    name: row.name,
    description: row.description,
    definitionJson: row.definition_json,
    enabled: Boolean(row.enabled),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Map a market skill row to its public metadata. */
export function mapMarketSkill(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    builtin: Boolean(row.builtin),
    enabled: Boolean(row.enabled),
    version: row.latest_version,
    checksum: row.checksum,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Map a market connector row to its public metadata. */
export function mapMarketConnector(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    icon: row.icon,
    packageName: row.package_name,
    version: row.version,
    requiresAccount: Boolean(row.requires_account),
    policy: row.policy,
    enabled: Boolean(row.enabled),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

/** Map a tokens row to the internal token record. */
export function mapToken(row) {
  if (!row) return null;
  return {
    tokenHash: row.token_hash,
    userId: row.user_id,
    expiresAt: Number(row.expires_at),
    revoked: Boolean(row.revoked),
    createdAt: Number(row.created_at),
  };
}
