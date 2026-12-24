import { createHash } from 'node:crypto';

import {
  HttpError,
  clearCookie,
  getCookie,
  readForm,
  readMultipartForm,
  sendHtml,
  sendRedirect,
  setCookie,
} from '../http.js';
import { extractSkillArchive } from '../domain/market-skills.js';
import {
  dashboardPage,
  expertFormPage,
  expertsPage,
  keyFormPage,
  keysPage,
  loginPage,
  marketConnectorFormPage,
  marketConnectorsPage,
  marketSkillFormPage,
  marketSkillsPage,
  pluginFormPage,
  pluginsPage,
  providerFormPage,
  providersPage,
  userFormPage,
  usersPage,
} from '../ui/pages.js';

const ADMIN_COOKIE = 'hoshi_admin';

function csrfFor(token) {
  return createHash('sha256').update(`csrf:${token}`).digest('base64url');
}

function currentUser(req, context) {
  const token = getCookie(req, ADMIN_COOKIE);
  if (!token) return null;
  try {
    const session = context.application.auth.resolveToken(token);
    if (session.user.role !== 'admin') return null;
    return {
      ...session.user,
      roleLabel: session.user.role === 'admin' ? '管理员' : '普通用户',
      token,
      csrf: csrfFor(token),
    };
  } catch {
    return null;
  }
}

function requireUser(req, res, context) {
  const user = currentUser(req, context);
  if (!user) sendRedirect(res, '/admin/login');
  return user;
}

function verifyCsrf(form, user) {
  if (form._csrf !== user.csrf) {
    throw new HttpError(403, 'invalid_csrf', 'Invalid CSRF token');
  }
}

function checkbox(form, field, fallback = false) {
  if (!(field in form)) return fallback;
  return form[field] === 'on' || form[field] === 'true';
}

/** Split a textarea value into one model id per line; blank lines are ignored. */
function modelsFromText(value) {
  if (typeof value !== 'string') return [];
  return value.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
}

function filesFromArchive(archive) {
  if (!archive) throw new HttpError(400, 'invalid_skill_archive', '请选择技能 ZIP 压缩包');
  if (!archive.filename.toLocaleLowerCase('en-US').endsWith('.zip')) {
    throw new HttpError(400, 'invalid_skill_archive', '技能文件必须是 .zip 压缩包');
  }
  return extractSkillArchive(archive.buffer);
}

function idFrom(match) {
  return decodeURIComponent(match[1]);
}

/** Handle server-rendered administrator UI routes through the application boundary. */
export async function handleUi(req, res, context, path, method) {
  if (!path.startsWith('/admin')) return false;
  const { auth, admin } = context.application;

  if (path === '/admin/login' && method === 'GET') {
    return sendHtml(res, 200, loginPage());
  }
  if (path === '/admin/login' && method === 'POST') {
    const form = await readForm(req);
    try {
      const user = auth.authenticate(form.username ?? '', form.password ?? '');
      if (user.role !== 'admin') {
        throw new HttpError(403, 'forbidden', 'Administrator role is required');
      }
      const issued = auth.issueToken(user);
      setCookie(res, ADMIN_COOKIE, issued.token);
      return sendRedirect(res, '/admin');
    } catch (error) {
      return sendHtml(res, 401, loginPage(error.message));
    }
  }

  const user = requireUser(req, res, context);
  if (!user) return true;

  if (path === '/admin/logout' && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    auth.logout(user.token);
    clearCookie(res, ADMIN_COOKIE);
    return sendRedirect(res, '/admin/login');
  }

  if (path === '/admin' && method === 'GET') {
    return sendHtml(res, 200, dashboardPage({ user, ...admin.dashboard() }));
  }

  if (path === '/admin/users' && method === 'GET') {
    return sendHtml(res, 200, usersPage({ user, users: admin.listUsers() }));
  }
  if (path === '/admin/users/new' && method === 'GET') {
    return sendHtml(res, 200, userFormPage({ user, values: { role: 'user', active: true } }));
  }
  if (path === '/admin/users' && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.createUser({
      username: form.username,
      password: form.password,
      displayName: form.displayName,
      role: form.role,
      active: checkbox(form, 'active', true),
    });
    return sendRedirect(res, '/admin/users');
  }

  let match = path.match(/^\/admin\/users\/([^/]+)\/edit$/);
  if (match && method === 'GET') {
    return sendHtml(res, 200, userFormPage({ user, values: admin.getUser(idFrom(match)) }));
  }
  if (match && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    const patch = {
      displayName: form.displayName ?? '',
      role: form.role,
      active: checkbox(form, 'active'),
    };
    if (form.password) patch.password = form.password;
    admin.updateUser(idFrom(match), patch);
    return sendRedirect(res, '/admin/users');
  }

  match = path.match(/^\/admin\/users\/([^/]+)\/deactivate$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deactivateUser(idFrom(match));
    return sendRedirect(res, '/admin/users');
  }

  if (path === '/admin/providers' && method === 'GET') {
    return sendHtml(res, 200, providersPage({ user, providers: admin.listProviders() }));
  }
  if (path === '/admin/providers/new' && method === 'GET') {
    return sendHtml(res, 200, providerFormPage({ user, values: { type: 'custom', enabled: true } }));
  }
  if (path === '/admin/providers' && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.createProvider({
      name: form.name,
      type: form.type,
      baseUrl: form.baseUrl,
      description: form.description,
      models: modelsFromText(form.models),
      enabled: checkbox(form, 'enabled', true),
    });
    return sendRedirect(res, '/admin/providers');
  }

  match = path.match(/^\/admin\/providers\/([^/]+)\/edit$/);
  if (match && method === 'GET') {
    return sendHtml(res, 200, providerFormPage({ user, values: admin.getProvider(idFrom(match)) }));
  }
  if (match && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.updateProvider(idFrom(match), {
      name: form.name,
      type: form.type,
      baseUrl: form.baseUrl,
      description: form.description,
      models: modelsFromText(form.models),
      enabled: checkbox(form, 'enabled'),
    });
    return sendRedirect(res, '/admin/providers');
  }

  match = path.match(/^\/admin\/providers\/([^/]+)\/delete$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deleteProvider(idFrom(match));
    return sendRedirect(res, '/admin/providers');
  }

  if (path === '/admin/keys' && method === 'GET') {
    return sendHtml(res, 200, keysPage({
      user,
      keys: admin.listKeys(),
      users: admin.listUsers(),
      providers: admin.listProviders(),
    }));
  }
  if (path === '/admin/keys/new' && method === 'GET') {
    return sendHtml(res, 200, keyFormPage({
      user,
      users: admin.listUsers(),
      providers: admin.listProviders(),
    }));
  }
  if (path === '/admin/keys' && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.createKey({
      userId: form.userId,
      providerId: form.providerId,
      label: form.label,
      apiKey: form.apiKey,
      enabled: checkbox(form, 'enabled', true),
    });
    return sendRedirect(res, '/admin/keys');
  }

  match = path.match(/^\/admin\/keys\/([^/]+)\/delete$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deleteKey(idFrom(match));
    return sendRedirect(res, '/admin/keys');
  }

  if (path === '/admin/plugins' && method === 'GET') {
    return sendHtml(res, 200, pluginsPage({ user, plugins: admin.listPlugins() }));
  }
  if (path === '/admin/plugins/new' && method === 'GET') {
    return sendHtml(res, 200, pluginFormPage({ user, values: { enabled: true } }));
  }
  if (path === '/admin/plugins' && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.createPlugin({
      name: form.name,
      version: form.version,
      description: form.description,
      githubUrl: form.githubUrl,
      manifestUrl: form.manifestUrl,
      checksum: form.checksum,
      enabled: checkbox(form, 'enabled', true),
    });
    return sendRedirect(res, '/admin/plugins');
  }

  match = path.match(/^\/admin\/plugins\/([^/]+)\/edit$/);
  if (match && method === 'GET') {
    return sendHtml(res, 200, pluginFormPage({ user, values: admin.getPlugin(idFrom(match)) }));
  }
  if (match && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.updatePlugin(idFrom(match), {
      name: form.name,
      version: form.version,
      description: form.description,
      githubUrl: form.githubUrl,
      manifestUrl: form.manifestUrl,
      checksum: form.checksum,
      enabled: checkbox(form, 'enabled'),
    });
    return sendRedirect(res, '/admin/plugins');
  }

  match = path.match(/^\/admin\/plugins\/([^/]+)\/delete$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deletePlugin(idFrom(match));
    return sendRedirect(res, '/admin/plugins');
  }

  if (path === '/admin/experts' && method === 'GET') {
    return sendHtml(res, 200, expertsPage({ user, experts: admin.listExperts() }));
  }
  if (path === '/admin/experts/new' && method === 'GET') {
    return sendHtml(res, 200, expertFormPage({ user, values: { origin: 'system', enabled: true } }));
  }
  if (path === '/admin/experts' && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.createExpert({
      name: form.name,
      category: form.category,
      description: form.description,
      origin: form.origin,
      definition: {
        persona: form.persona ?? '',
      },
      enabled: checkbox(form, 'enabled', true),
    });
    return sendRedirect(res, '/admin/experts');
  }

  match = path.match(/^\/admin\/experts\/([^/]+)\/edit$/);
  if (match && method === 'GET') {
    return sendHtml(res, 200, expertFormPage({ user, values: admin.getExpert(idFrom(match)) }));
  }
  if (match && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.updateExpert(idFrom(match), {
      name: form.name,
      category: form.category,
      description: form.description,
      origin: form.origin,
      definition: {
        persona: form.persona ?? '',
      },
      enabled: checkbox(form, 'enabled'),
    });
    return sendRedirect(res, '/admin/experts');
  }

  match = path.match(/^\/admin\/experts\/([^/]+)\/delete$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deleteExpert(idFrom(match));
    return sendRedirect(res, '/admin/experts');
  }

  if (path === '/admin/skills' && method === 'GET') {
    return sendHtml(res, 200, marketSkillsPage({ user, skills: admin.listSkills() }));
  }
  if (path === '/admin/skills/new' && method === 'GET') {
    return sendHtml(res, 200, marketSkillFormPage({
      user,
      values: { version: '1.0.0', enabled: true, builtin: false },
    }));
  }
  if (path === '/admin/skills' && method === 'POST') {
    const { fields: form, archive } = await readMultipartForm(req);
    verifyCsrf(form, user);
    admin.createSkill({
      slug: form.slug,
      name: form.name,
      category: form.category,
      description: form.description,
      version: form.version,
      files: filesFromArchive(archive),
      builtin: checkbox(form, 'builtin'),
      enabled: checkbox(form, 'enabled', true),
    });
    return sendRedirect(res, '/admin/skills');
  }

  match = path.match(/^\/admin\/skills\/([^/]+)\/edit$/);
  if (match && method === 'GET') {
    const values = Object.fromEntries(
      Object.entries(admin.getSkill(idFrom(match))).filter(([key]) => key !== 'files'),
    );
    return sendHtml(res, 200, marketSkillFormPage({ user, values }));
  }
  if (match && method === 'POST') {
    const { fields: form, archive } = await readMultipartForm(req);
    verifyCsrf(form, user);
    const slug = idFrom(match);
    const current = admin.getSkill(slug);
    const patch = {
      name: form.name,
      category: form.category,
      description: form.description,
      builtin: checkbox(form, 'builtin'),
      enabled: checkbox(form, 'enabled'),
    };
    if (form.version !== current.version) {
      patch.version = form.version;
      patch.files = filesFromArchive(archive);
    } else if (archive) {
      throw new HttpError(409, 'skill_version_not_newer', '修改技能内容时必须发布新版本');
    }
    admin.updateSkill(slug, patch);
    return sendRedirect(res, '/admin/skills');
  }

  match = path.match(/^\/admin\/skills\/([^/]+)\/delete$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deleteSkill(idFrom(match));
    return sendRedirect(res, '/admin/skills');
  }

  if (path === '/admin/connectors' && method === 'GET') {
    return sendHtml(res, 200, marketConnectorsPage({ user, connectors: admin.listConnectors() }));
  }
  if (path === '/admin/connectors/new' && method === 'GET') {
    return sendHtml(res, 200, marketConnectorFormPage({
      user,
      values: { version: '0.3.0', policy: 'optional', requiresAccount: true, enabled: true },
    }));
  }
  if (path === '/admin/connectors' && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.createConnector({
      slug: form.slug,
      name: form.name,
      category: form.category,
      description: form.description,
      icon: form.icon,
      packageName: form.packageName,
      version: form.version,
      requiresAccount: checkbox(form, 'requiresAccount', true),
      policy: form.policy,
      enabled: checkbox(form, 'enabled', true),
    });
    return sendRedirect(res, '/admin/connectors');
  }

  match = path.match(/^\/admin\/connectors\/([^/]+)\/edit$/);
  if (match && method === 'GET') {
    return sendHtml(res, 200, marketConnectorFormPage({ user, values: admin.getConnector(idFrom(match)) }));
  }
  if (match && method === 'POST') {
    const form = await readForm(req);
    verifyCsrf(form, user);
    admin.updateConnector(idFrom(match), {
      name: form.name,
      category: form.category,
      description: form.description,
      icon: form.icon,
      packageName: form.packageName,
      version: form.version,
      requiresAccount: checkbox(form, 'requiresAccount'),
      policy: form.policy,
      enabled: checkbox(form, 'enabled'),
    });
    return sendRedirect(res, '/admin/connectors');
  }

  match = path.match(/^\/admin\/connectors\/([^/]+)\/delete$/);
  if (match && method === 'POST') {
    verifyCsrf(await readForm(req), user);
    admin.deleteConnector(idFrom(match));
    return sendRedirect(res, '/admin/connectors');
  }

  return sendHtml(res, 404, '<h1>Not found</h1>');
}
