import { createAdminApplication } from './admin-application.js';
import { createAuthApplication } from './auth-application.js';
import { createClientApplication } from './client-application.js';

/** Create the application boundary used by HTTP adapters. */
export function createApplication({ services, encryptionKey, configPath }) {
  return {
    auth: createAuthApplication({ auth: services.auth }),
    admin: createAdminApplication({ services, encryptionKey, configPath }),
    client: createClientApplication({
      client: { ...services.client, marketSkills: services.marketSkills, marketConnectors: services.marketConnectors },
      experts: services.experts,
    }),
  };
}
