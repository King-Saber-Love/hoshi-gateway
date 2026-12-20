import { HttpError } from './errors.js';

/** Require a non-empty trimmed string. */
export function requiredString(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'invalid_request', `${field} is required`);
  }
  return value.trim();
}

/** Accept an optional trimmed string with a fallback. */
export function optionalString(value, field, fallback = '') {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid_request', `${field} must be a string`);
  }
  return value.trim();
}

/** Accept an optional boolean with a fallback. */
export function optionalBoolean(value, field, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') {
    throw new HttpError(400, 'invalid_request', `${field} must be a boolean`);
  }
  return value;
}

/** Accept an optional model id list: trimmed non-empty strings, duplicates removed in order. */
export function optionalModels(value, field, fallback = []) {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) {
    throw new HttpError(400, 'invalid_request', `${field} must be an array of model ids`);
  }
  const models = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new HttpError(400, 'invalid_request', `${field} must contain only non-empty model id strings`);
    }
    const model = item.trim();
    if (!seen.has(model)) {
      seen.add(model);
      models.push(model);
    }
  }
  return models;
}

/** Validate the user role. */
export function validateRole(value, fallback = 'user') {
  if (value === undefined || value === null) return fallback;
  if (value !== 'admin' && value !== 'user') {
    throw new HttpError(400, 'invalid_request', 'role must be admin or user');
  }
  return value;
}

/** Pick allowed fields from a patch body. */
export function pickPatch(body, fields) {
  const patch = {};
  for (const field of fields) {
    if (field in body) patch[field] = body[field];
  }
  return patch;
}
