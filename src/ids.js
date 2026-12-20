import { randomBytes } from 'node:crypto';

/** Create a prefixed opaque identifier. */
export function newId(prefix) {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}
