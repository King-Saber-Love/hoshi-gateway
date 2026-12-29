import { createAuthService } from './auth-service.js';
import { createExpertService } from './expert-service.js';
import { createClientService } from './client-service.js';
import { createKeyService } from './key-service.js';
import { createMarketConnectorService } from './market-connector-service.js';
import { createMarketSkillService } from './market-skill-service.js';
import { createPluginService } from './plugin-service.js';
import { createProviderService } from './provider-service.js';
import { createUserService } from './user-service.js';

/** Create the service layer. */
export function createServices({ config, repositories, encryptionKey }) {
  const auth = createAuthService({
    users: repositories.users,
    tokens: repositories.tokens,
    tokenTtlSeconds: config.tokenTtlSeconds,
  });

  return {
    auth,
    users: createUserService(repositories),
    providers: createProviderService(repositories),
    keys: createKeyService({ ...repositories, encryptionKey }),
    plugins: createPluginService(repositories),
    experts: createExpertService({ experts: repositories.experts }),
    marketSkills: createMarketSkillService({ marketSkills: repositories.marketSkills }),
    marketConnectors: createMarketConnectorService({ marketConnectors: repositories.marketConnectors }),
    client: createClientService({ auth, repositories, encryptionKey, pluginMarketIndexUrl: config.pluginMarketIndexUrl }),
  };
}
