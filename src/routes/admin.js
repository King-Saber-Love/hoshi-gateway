import { readJson, sendJson, sendNoContent } from '../http.js';
import { pickPatch, requiredString, validateRole } from '../validation.js';
import { requireAdmin } from './auth.js';

const MAX_SKILL_REQUEST_BYTES = 70 * 1024 * 1024;

function idFrom(match) {
  return decodeURIComponent(match[1]);
}

/** Handle administrator API routes through the application boundary. */
export async function handleAdmin(req, res, context, url, path, method) {
  requireAdmin(req, context);
  const { admin } = context.application;

  if (path === '/api/v1/admin/users' && method === 'GET') {
    return sendJson(res, 200, { users: admin.listUsers() });
  }
  if (path === '/api/v1/admin/users' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 201, {
      user: admin.createUser({
        username: requiredString(body.username, 'username'),
        password: requiredString(body.password, 'password'),
        displayName: body.displayName,
        role: validateRole(body.role),
        active: body.active,
      }),
    });
  }

  let match = path.match(/^\/api\/v1\/admin\/users\/([^/]+)\/deactivate$/);
  if (match && method === 'POST') {
    return sendJson(res, 200, { ok: Boolean(admin.deactivateUser(idFrom(match))) });
  }

  match = path.match(/^\/api\/v1\/admin\/users\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { user: admin.getUser(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req);
    return sendJson(res, 200, {
      user: admin.updateUser(idFrom(match), pickPatch(body, ['displayName', 'password', 'role', 'active'])),
    });
  }

  if (path === '/api/v1/admin/providers' && method === 'GET') {
    return sendJson(res, 200, { providers: admin.listProviders() });
  }
  if (path === '/api/v1/admin/providers' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 201, {
      provider: admin.createProvider({
        name: requiredString(body.name, 'name'),
        baseUrl: requiredString(body.baseUrl, 'baseUrl'),
        type: body.type,
        description: body.description,
        models: body.models,
        enabled: body.enabled,
      }),
    });
  }

  match = path.match(/^\/api\/v1\/admin\/providers\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { provider: admin.getProvider(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req);
    return sendJson(res, 200, {
      provider: admin.updateProvider(
        idFrom(match),
        pickPatch(body, ['name', 'baseUrl', 'type', 'description', 'models', 'enabled']),
      ),
    });
  }
  if (match && method === 'DELETE') {
    admin.deleteProvider(idFrom(match));
    return sendNoContent(res);
  }

  if (path === '/api/v1/admin/keys' && method === 'GET') {
    return sendJson(res, 200, {
      keys: admin.listKeys({
        userId: url.searchParams.get('userId') || undefined,
        providerId: url.searchParams.get('providerId') || undefined,
      }),
    });
  }
  if (path === '/api/v1/admin/keys' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 201, {
      key: admin.createKey({
        userId: requiredString(body.userId, 'userId'),
        providerId: requiredString(body.providerId, 'providerId'),
        label: requiredString(body.label, 'label'),
        apiKey: requiredString(body.apiKey, 'apiKey'),
        enabled: body.enabled,
      }),
    });
  }

  match = path.match(/^\/api\/v1\/admin\/keys\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { key: admin.getKey(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req);
    return sendJson(res, 200, {
      key: admin.updateKey(
        idFrom(match),
        pickPatch(body, ['label', 'apiKey', 'enabled', 'userId', 'providerId']),
      ),
    });
  }
  if (match && method === 'DELETE') {
    admin.deleteKey(idFrom(match));
    return sendNoContent(res);
  }

  if (path === '/api/v1/admin/experts' && method === 'GET') {
    return sendJson(res, 200, { experts: admin.listExperts() });
  }
  if (path === '/api/v1/admin/experts' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 201, {
      expert: admin.createExpert({
        name: requiredString(body.name, 'name'),
        category: requiredString(body.category, 'category'),
        description: body.description,
        origin: body.origin,
        definition: body.definition,
        enabled: body.enabled,
      }),
    });
  }

  match = path.match(/^\/api\/v1\/admin\/experts\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { expert: admin.getExpert(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req);
    return sendJson(res, 200, {
      expert: admin.updateExpert(
        idFrom(match),
        pickPatch(body, ['name', 'category', 'description', 'definition', 'enabled', 'origin']),
      ),
    });
  }
  if (match && method === 'DELETE') {
    admin.deleteExpert(idFrom(match));
    return sendNoContent(res);
  }

  if (path === '/api/v1/admin/skills' && method === 'GET') {
    return sendJson(res, 200, { skills: admin.listSkills() });
  }
  if (path === '/api/v1/admin/skills' && method === 'POST') {
    const body = await readJson(req, { maxBytes: MAX_SKILL_REQUEST_BYTES });
    return sendJson(res, 201, { skill: admin.createSkill(body) });
  }

  match = path.match(/^\/api\/v1\/admin\/skills\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { skill: admin.getSkill(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req, { maxBytes: MAX_SKILL_REQUEST_BYTES });
    return sendJson(res, 200, { skill: admin.updateSkill(idFrom(match), body) });
  }
  if (match && method === 'DELETE') {
    admin.deleteSkill(idFrom(match));
    return sendNoContent(res);
  }

  if (path === '/api/v1/admin/connectors' && method === 'GET') {
    return sendJson(res, 200, { connectors: admin.listConnectors() });
  }
  if (path === '/api/v1/admin/connectors' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 201, { connector: admin.createConnector(body) });
  }

  match = path.match(/^\/api\/v1\/admin\/connectors\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { connector: admin.getConnector(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req);
    return sendJson(res, 200, { connector: admin.updateConnector(idFrom(match), body) });
  }
  if (match && method === 'DELETE') {
    admin.deleteConnector(idFrom(match));
    return sendNoContent(res);
  }

  if (path === '/api/v1/admin/plugins' && method === 'GET') {
    return sendJson(res, 200, { plugins: admin.listPlugins() });
  }
  if (path === '/api/v1/admin/plugins' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 201, {
      plugin: admin.createPlugin({
        name: requiredString(body.name, 'name'),
        version: requiredString(body.version, 'version'),
        description: body.description,
        githubUrl: body.githubUrl,
        manifestUrl: body.manifestUrl,
        checksum: body.checksum,
        enabled: body.enabled,
        required: body.required,
      }),
    });
  }

  match = path.match(/^\/api\/v1\/admin\/plugins\/([^/]+)$/);
  if (match && method === 'GET') {
    return sendJson(res, 200, { plugin: admin.getPlugin(idFrom(match)) });
  }
  if (match && method === 'PATCH') {
    const body = await readJson(req);
    return sendJson(res, 200, {
      plugin: admin.updatePlugin(
        idFrom(match),
        pickPatch(body, ['name', 'version', 'description', 'githubUrl', 'manifestUrl', 'checksum', 'enabled', 'required']),
      ),
    });
  }
  if (match && method === 'DELETE') {
    admin.deletePlugin(idFrom(match));
    return sendNoContent(res);
  }

  return sendJson(res, 404, { error: 'not_found', message: 'Admin route not found' });
}
