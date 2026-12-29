import { readJson, sendJson, sendNoContent } from '../http.js';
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
  if (method === 'GET' && path === '/api/v0/client/plugins') {
    requireSession(req, context);
    sendJson(res, 200, context.application.client.plugins());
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

  if (path.startsWith('/api/v0/client/experts')) {
    const session = requireSession(req, context);
    const actor = session.user;
    const { client } = context.application;

    if (path === '/api/v0/client/experts') {
      if (method === 'GET') {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const filters = {
          origin: url.searchParams.get('origin') || undefined,
          category: url.searchParams.get('category') || undefined,
        };
        sendJson(res, 200, { experts: client.listExperts(actor, filters) });
        return true;
      }
      if (method === 'POST') {
        const body = await readJson(req);
        sendJson(res, 201, { expert: client.createExpert(actor, body) });
        return true;
      }
    }

    const match = path.match(/^\/api\/v0\/client\/experts\/([^/]+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (method === 'GET') {
        sendJson(res, 200, { expert: client.getExpert(actor, id) });
        return true;
      }
      if (method === 'PATCH') {
        const body = await readJson(req);
        sendJson(res, 200, { expert: client.updateExpert(actor, id, body) });
        return true;
      }
      if (method === 'DELETE') {
        client.deleteExpert(actor, id);
        sendNoContent(res);
        return true;
      }
    }
  }
  if (path === '/api/v0/client/skills') {
    requireSession(req, context);
    if (method === 'GET') {
      sendJson(res, 200, { skills: context.application.client.listMarketSkills() });
      return true;
    }
  }
  const skillMatch = path.match(/^\/api\/v0\/client\/skills\/([^/]+)$/);
  if (skillMatch && method === 'GET') {
    requireSession(req, context);
    sendJson(res, 200, { skill: context.application.client.getMarketSkill(decodeURIComponent(skillMatch[1])) });
    return true;
  }
  if (path === '/api/v0/client/connectors') {
    requireSession(req, context);
    if (method === 'GET') {
      sendJson(res, 200, { connectors: context.application.client.listMarketConnectors() });
      return true;
    }
  }
  return false;
}
