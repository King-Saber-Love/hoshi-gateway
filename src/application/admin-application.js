import { presentKey, presentPlugin, presentProvider, presentUser } from '../presenters.js';

/** Administrator use cases returning DTOs only. */
export function createAdminApplication({ services, encryptionKey, configPath }) {
  function dashboard() {
    return {
      configPath,
      counts: {
        users: services.users.list().length,
        providers: services.providers.list().length,
        keys: services.keys.list().length,
        plugins: services.plugins.list().length,
      },
    };
  }

  function listUsers() {
    return services.users.list().map(presentUser);
  }

  function getUser(id) {
    return presentUser(services.users.get(id));
  }

  function createUser(input) {
    return presentUser(services.users.create(input));
  }

  function updateUser(id, patch) {
    return presentUser(services.users.update(id, patch));
  }

  function deactivateUser(id) {
    return presentUser(services.users.deactivate(id));
  }

  function listProviders() {
    return services.providers.list().map(presentProvider);
  }

  function getProvider(id) {
    return presentProvider(services.providers.get(id));
  }

  function createProvider(input) {
    return presentProvider(services.providers.create(input));
  }

  function updateProvider(id, patch) {
    return presentProvider(services.providers.update(id, patch));
  }

  function deleteProvider(id) {
    services.providers.remove(id);
  }

  function listKeys(filters) {
    return services.keys.list(filters).map((key) => presentKey(key, encryptionKey));
  }

  function getKey(id) {
    return presentKey(services.keys.get(id), encryptionKey);
  }

  function createKey(input) {
    return presentKey(services.keys.create(input), encryptionKey);
  }

  function updateKey(id, patch) {
    return presentKey(services.keys.update(id, patch), encryptionKey);
  }

  function deleteKey(id) {
    services.keys.remove(id);
  }

  function listPlugins() {
    return services.plugins.list().map(presentPlugin);
  }

  function getPlugin(id) {
    return presentPlugin(services.plugins.get(id));
  }

  function createPlugin(input) {
    return presentPlugin(services.plugins.create(input));
  }

  function updatePlugin(id, patch) {
    return presentPlugin(services.plugins.update(id, patch));
  }

  function deletePlugin(id) {
    services.plugins.remove(id);
  }

  return {
    dashboard,
    listUsers,
    getUser,
    createUser,
    updateUser,
    deactivateUser,
    listProviders,
    getProvider,
    createProvider,
    updateProvider,
    deleteProvider,
    listKeys,
    getKey,
    createKey,
    updateKey,
    deleteKey,
    listPlugins,
    getPlugin,
    createPlugin,
    updatePlugin,
    deletePlugin,
  };
}
