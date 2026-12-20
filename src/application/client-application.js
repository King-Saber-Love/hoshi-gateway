/** Client use cases exposed to HTTP adapters. */
export function createClientApplication({ client }) {
  function login(input) {
    return client.login(input);
  }

  function identity(token) {
    const session = client.identity(token);
    return { user: session.user, expiresAt: session.expiresAt };
  }

  function logout(token) {
    client.logout(token);
  }

  function contract() {
    return { product: 'hoshi-gateway', authProtocol: '/api/v0/client' };
  }

  return { login, identity, logout, contract };
}
