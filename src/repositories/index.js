import { createExpertsRepository } from './experts.js';
import { createKeysRepository } from './keys.js';
import { createPluginsRepository } from './plugins.js';
import { createProvidersRepository } from './providers.js';
import { createTokensRepository } from './tokens.js';
import { createUsersRepository } from './users.js';

/** Create all repository instances for a database connection. */
export function createRepositories(db) {
  return {
    users: createUsersRepository(db),
    providers: createProvidersRepository(db),
    keys: createKeysRepository(db),
    plugins: createPluginsRepository(db),
    experts: createExpertsRepository(db),
    tokens: createTokensRepository(db),
  };
}
