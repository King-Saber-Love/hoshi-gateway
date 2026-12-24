import { HttpError } from '../errors.js';
import { optionalBoolean, optionalString, requiredString } from '../validation.js';

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u;
const POLICIES = new Set(['optional', 'required', 'blocked']);

function boundedString(value, field, max, fallback = '') {
  const result = field === 'name'
    ? requiredString(value, field)
    : optionalString(value, field, fallback);
  if ([...result].length > max) {
    throw new HttpError(400, 'invalid_request', `${field} exceeds ${max} characters`);
  }
  return result;
}

export function normalizeConnectorSlug(value) {
  const slug = requiredString(value, 'slug');
  if (slug.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug)) {
    throw new HttpError(400, 'invalid_request', 'slug must be lowercase kebab-case and at most 64 characters');
  }
  return slug;
}

export function normalizeConnectorPackageName(value) {
  const name = requiredString(value, 'packageName');
  if (name.length > 214 || !PACKAGE_NAME_PATTERN.test(name)) {
    throw new HttpError(400, 'invalid_request', 'packageName must be a valid npm package name');
  }
  return name;
}

export function normalizeConnectorVersion(value) {
  const version = requiredString(value, 'version');
  if (version.length > 128 || !VERSION_PATTERN.test(version)) {
    throw new HttpError(400, 'invalid_request', 'version must follow semantic versioning');
  }
  return version;
}

export function normalizeConnectorPolicy(value) {
  const policy = value === undefined ? 'optional' : value;
  if (typeof policy !== 'string' || !POLICIES.has(policy)) {
    throw new HttpError(400, 'invalid_request', 'policy must be optional, required, or blocked');
  }
  return policy;
}

export function normalizeNewMarketConnector(input) {
  return {
    slug: normalizeConnectorSlug(input.slug),
    name: boundedString(input.name, 'name', 100),
    description: boundedString(input.description, 'description', 2000),
    category: boundedString(input.category, 'category', 80),
    icon: boundedString(input.icon, 'icon', 200),
    packageName: normalizeConnectorPackageName(input.packageName),
    version: normalizeConnectorVersion(input.version),
    requiresAccount: optionalBoolean(input.requiresAccount, 'requiresAccount', true),
    policy: normalizeConnectorPolicy(input.policy),
    enabled: optionalBoolean(input.enabled, 'enabled', true),
  };
}

export function normalizeMarketConnectorPatch(input) {
  const patch = {};
  if ('name' in input) patch.name = boundedString(input.name, 'name', 100);
  if ('description' in input) patch.description = boundedString(input.description, 'description', 2000);
  if ('category' in input) patch.category = boundedString(input.category, 'category', 80);
  if ('icon' in input) patch.icon = boundedString(input.icon, 'icon', 200);
  if ('packageName' in input) patch.packageName = normalizeConnectorPackageName(input.packageName);
  if ('version' in input) patch.version = normalizeConnectorVersion(input.version);
  if ('requiresAccount' in input) patch.requiresAccount = optionalBoolean(input.requiresAccount, 'requiresAccount', true);
  if ('policy' in input) patch.policy = normalizeConnectorPolicy(input.policy);
  if ('enabled' in input) patch.enabled = optionalBoolean(input.enabled, 'enabled', true);
  return patch;
}
