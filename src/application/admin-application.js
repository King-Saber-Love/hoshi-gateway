import {
  presentExpert, presentKey, presentMarketConnector, presentMarketSkill, presentPlugin, presentProvider, presentUser,
} from '../presenters.js';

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
        experts: services.experts.listAll().length,
        skills: services.marketSkills.count(),
        connectors: services.marketConnectors.count(),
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

  const adminActor = { role: 'admin', id: '' };

  function listExperts() {
    return services.experts.listAll().map((item) => presentExpert(item));
  }

  function getExpert(id) {
    return presentExpert(services.experts.get(adminActor, id));
  }

  function createExpert(input) {
    return presentExpert(services.experts.create(adminActor, input, { allowOrigin: true }));
  }

  function updateExpert(id, patch) {
    return presentExpert(services.experts.update(adminActor, id, patch, { allowSystem: true }));
  }

  function deleteExpert(id) {
    services.experts.remove(adminActor, id, { allowSystem: true });
  }

  function listSkills() {
    return services.marketSkills.list().map(presentMarketSkill);
  }

  function getSkill(slug) {
    const skill = services.marketSkills.getBundle(slug, { includeDisabled: true });
    return { ...presentMarketSkill(skill), files: skill.files };
  }

  function createSkill(input) {
    return presentMarketSkill(services.marketSkills.create(input));
  }

  function updateSkill(slug, patch) {
    return presentMarketSkill(services.marketSkills.update(slug, patch));
  }

  function deleteSkill(slug) {
    services.marketSkills.remove(slug);
  }

  function listConnectors() {
    return services.marketConnectors.list().map(presentMarketConnector);
  }

  function getConnector(slug) {
    return presentMarketConnector(services.marketConnectors.get(slug, { includeDisabled: true }));
  }

  function createConnector(input) {
    return presentMarketConnector(services.marketConnectors.create(input));
  }

  function updateConnector(slug, patch) {
    return presentMarketConnector(services.marketConnectors.update(slug, patch));
  }

  function deleteConnector(slug) {
    services.marketConnectors.remove(slug);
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
    listExperts,
    getExpert,
    createExpert,
    updateExpert,
    deleteExpert,
    listSkills,
    getSkill,
    createSkill,
    updateSkill,
    deleteSkill,
    listConnectors,
    getConnector,
    createConnector,
    updateConnector,
    deleteConnector,
  };
}
