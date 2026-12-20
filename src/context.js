import { hashPassword } from './crypto.js';
import { openDatabase } from './db/database.js';
import { newId } from './ids.js';
import { createApplication } from './application/index.js';
import { createRepositories } from './repositories/index.js';
import { loadEncryptionKey } from './secret.js';
import { createServices } from './services/index.js';

/** Wire persistence, services, and the application boundary for one process. */
export function createContext(config) {
  const encryptionKey = loadEncryptionKey(config);
  const db = openDatabase(config);
  const repositories = createRepositories(db);

  if (repositories.users.count() === 0) {
    const { salt, hash } = hashPassword(config.bootstrapAdmin.password);
    const now = Date.now();
    repositories.users.insert({
      id: newId('usr'),
      username: config.bootstrapAdmin.username,
      displayName: 'Administrator',
      role: 'admin',
      active: true,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    });
  }

  const services = createServices({ config, repositories, encryptionKey });
  const application = createApplication({ services, encryptionKey, configPath: config.configPath });

  return {
    application,
    close() {
      db.close();
    },
  };
}
