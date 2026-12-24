import { presentExpert } from '../presenters.js';

/** Client use cases exposed to HTTP adapters. */
export function createClientApplication({ client, experts }) {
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

  function listExperts(actor, filters) {
    return experts.list(actor, filters).map((item) => presentExpert(item, false));
  }

  function getExpert(actor, id) {
    return presentExpert(experts.get(actor, id));
  }

  function createExpert(actor, input) {
    return presentExpert(experts.create(actor, input));
  }

  function updateExpert(actor, id, patch) {
    return presentExpert(experts.update(actor, id, patch));
  }

  function deleteExpert(actor, id) {
    experts.remove(actor, id);
  }

  return { login, identity, logout, contract, listExperts, getExpert, createExpert, updateExpert, deleteExpert };
}
