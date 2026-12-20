import { readJson, sendJson } from '../http.js';
import { requireSession } from './auth.js';

/** Handle client login and logout routes. */
export async function handleClient(req, res, context, path, method) {
  if (method === 'POST' && path === '/api/v0/client/login') {
    const body = await readJson(req);
    sendJson(res, 200, context.application.client.login(body));
    return true;
  }
  if (method === 'GET' && path === '/api/v0/client/me') {
    const session = requireSession(req, context);
    sendJson(res, 200, context.application.client.identity(session.token));
    return true;
  }
  if (method === 'GET' && path === '/api/v0/client/contract') {
    sendJson(res, 200, context.application.client.contract());
    return true;
  }
  if (method === 'POST' && path === '/api/v0/client/logout') {
    const session = requireSession(req, context);
    context.application.client.logout(session.token);
    sendJson(res, 200, { ok: true });
    return true;
  }
  return false;
}
