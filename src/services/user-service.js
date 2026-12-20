import { hashPassword } from '../crypto.js';
import { HttpError } from '../errors.js';
import { newId } from '../ids.js';
import { optionalBoolean, optionalString, requiredString, validateRole } from '../validation.js';

/** User administration. */
export function createUserService({ users, tokens }) {
  function list() {
    return users.list();
  }

  function get(id) {
    const user = users.findById(id);
    if (!user) throw new HttpError(404, 'user_not_found', 'User not found');
    return user;
  }

  function create(input) {
    const username = requiredString(input.username, 'username');
    if (users.findByUsername(username)) {
      throw new HttpError(409, 'user_exists', 'Username is already in use');
    }
    const password = requiredString(input.password, 'password');
    const { salt, hash } = hashPassword(password);
    const now = Date.now();
    return users.insert({
      id: newId('usr'),
      username,
      displayName: optionalString(input.displayName, 'displayName', username),
      role: validateRole(input.role),
      active: optionalBoolean(input.active, 'active', true),
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    });
  }

  function update(id, patch) {
    get(id);
    const next = {};
    if ('displayName' in patch) next.displayName = requiredString(patch.displayName, 'displayName');
    if ('role' in patch) next.role = validateRole(patch.role);
    if ('active' in patch) next.active = optionalBoolean(patch.active, 'active', true);
    if ('password' in patch) {
      const { salt, hash } = hashPassword(requiredString(patch.password, 'password'));
      next.passwordSalt = salt;
      next.passwordHash = hash;
    }
    return users.update(id, next);
  }

  function deactivate(id) {
    get(id);
    const user = users.update(id, { active: false });
    tokens.revokeForUser(id);
    return user;
  }

  return { list, get, create, update, deactivate };
}
