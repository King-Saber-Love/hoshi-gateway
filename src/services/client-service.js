import { decryptSecret } from '../crypto.js';
import { presentPlugin, presentProvider, presentUser } from '../presenters.js';
import { requiredString } from '../validation.js';

/** Client-facing login and configuration delivery. */
export function createClientService({ auth, repositories, encryptionKey, pluginMarketIndexUrl = '' }) {
  function login(input) {
    const username = requiredString(input.username, 'username');
    const password = requiredString(input.password, 'password');
    const user = auth.authenticate(username, password);
    const issued = auth.issueToken(user);

    const providers = repositories.providers.list()
      .filter((provider) => provider.enabled)
      .map((provider) => {
        const keys = repositories.keys.list({ userId: user.id, providerId: provider.id })
          .filter((key) => key.enabled)
          .map((key) => ({
            id: key.id,
            label: key.label,
            apiKey: decryptSecret(
              { iv: key.secretIv, ciphertext: key.secretCiphertext, authTag: key.secretAuthTag },
              encryptionKey,
            ),
            enabled: key.enabled,
          }));
        return { ...presentProvider(provider), keys };
      })
      .filter((provider) => provider.keys.length > 0);

    const plugins = repositories.plugins.list()
      .filter((plugin) => plugin.enabled)
      .map(presentPlugin);

    const policyRevision = plugins.reduce((revision, plugin) => Math.max(revision, plugin.updatedAt), 0);

    return {
      token: issued.token,
      tokenType: issued.tokenType,
      expiresAt: issued.expiresAt,
      user: presentUser(user),
      providers,
      plugins,
      pluginPolicy: {
        revision: policyRevision,
        indexUrl: pluginMarketIndexUrl,
        required: plugins.filter((plugin) => plugin.required),
      },
    };
  }

  function identity(token) {
    const session = auth.resolveToken(token);
    return { user: presentUser(session.user), expiresAt: session.expiresAt };
  }

  function plugins() {
    const items = repositories.plugins.list().filter((plugin) => plugin.enabled).map(presentPlugin);
    const revision = items.reduce((value, plugin) => Math.max(value, plugin.updatedAt), 0);
    return { plugins: items, pluginPolicy: { revision, indexUrl: pluginMarketIndexUrl, required: items.filter((plugin) => plugin.required) } };
  }

  function logout(token) {
    auth.logout(token);
  }

  return { login, identity, logout, plugins };
}
