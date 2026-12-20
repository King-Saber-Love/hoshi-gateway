import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from '../src/config.js';

const serverPath = fileURLToPath(new URL('../src/server.js', import.meta.url));
const rootDir = mkdtempSync(join(tmpdir(), 'hoshi-gateway-smoke-'));
const dataDir = join(rootDir, 'data');
const configDir = join(rootDir, 'config');
const configPath = join(configDir, 'gateway.json');
const adminUsername = 'config-admin';
const adminPassword = 'config-pass';

mkdirSync(configDir, { recursive: true });
writeFileSync(configPath, JSON.stringify({
  server: { host: '127.0.0.1', port: 0 },
  storage: { dataDir, databaseFile: 'gateway.sqlite', secretFile: 'secret.key' },
  bootstrapAdmin: { username: adminUsername, password: adminPassword },
  security: { tokenTtlSeconds: 604800, secret: '' },
}, null, 2));

const env = {
  ...process.env,
  PORT: '0',
  HOSHI_GATEWAY_CONFIG: configPath,
  HOSHI_GATEWAY_DATA_DIR: dataDir,
};
delete env.HOSHI_GATEWAY_ADMIN_USERNAME;
delete env.HOSHI_GATEWAY_ADMIN_PASSWORD;
delete env.HOSHI_GATEWAY_SECRET;
delete env.HOSHI_GATEWAY_HOST;
delete env.HOSHI_GATEWAY_TOKEN_TTL_SECONDS;

let child;
let baseUrl;

async function startServer() {
  child = spawn(process.execPath, [serverPath], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  baseUrl = await new Promise((resolve, reject) => {
    let output = '';
    let settled = false;
    const timer = setTimeout(
      () => reject(new Error(`server did not start; output: ${output}`)),
      10000,
    );
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/listening on (http:\/\/\S+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    child.once('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`server exited before listening with code ${code}`));
      }
    });
  });
}

async function stopServer() {
  if (!child) return;
  if (child.exitCode !== null) {
    child = undefined;
    return;
  }
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  await exited;
  child = undefined;
}

async function request(path, options = {}) {
  const { method = 'GET', token, body, form, cookie, redirect = 'follow' } = options;
  const headers = {};
  let payload;
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (form !== undefined) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(form).toString();
  }
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: payload,
    redirect,
  });
  const text = await response.text();
  const contentType = response.headers.get('content-type') ?? '';
  return {
    status: response.status,
    headers: response.headers,
    body: text && contentType.includes('application/json') ? JSON.parse(text) : text || null,
  };
}

try {
  await startServer();

  const root = await request('/', { redirect: 'manual' });
  assert.equal(root.status, 303);
  assert.equal(root.headers.get('location'), '/admin');

  const health = await request('/healthz');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(existsSync(configPath), true);

  const badLogin = await request('/api/v0/client/login', {
    method: 'POST',
    body: { username: adminUsername, password: 'wrong-pass' },
  });
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.body.error, 'invalid_credentials');

  const adminLogin = await request('/api/v0/client/login', {
    method: 'POST',
    body: { username: adminUsername, password: adminPassword },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.body.user.role, 'admin');
  const adminToken = adminLogin.body.token;

  const contract = await request('/api/v0/client/contract');
  assert.equal(contract.status, 200);
  assert.equal(contract.body.product, 'hoshi-gateway');
  const identified = await request('/api/v0/client/me', { token: adminToken });
  assert.equal(identified.status, 200);
  assert.equal(identified.body.user.username, adminUsername);
  assert.equal(typeof identified.body.expiresAt, 'number');
  const anonymousIdentity = await request('/api/v0/client/me');
  assert.equal(anonymousIdentity.status, 401);

  const createdUser = await request('/api/v1/admin/users', {
    method: 'POST',
    token: adminToken,
    body: { username: 'alice', password: 'alice-pass', displayName: 'Alice', role: 'user' },
  });
  assert.equal(createdUser.status, 201);
  assert.equal(createdUser.body.user.role, 'user');
  const aliceId = createdUser.body.user.id;

  const createdProvider = await request('/api/v1/admin/providers', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'DeepSeek Enterprise',
      type: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      description: 'Enterprise endpoint',
    },
  });
  assert.equal(createdProvider.status, 201);
  assert.deepEqual(createdProvider.body.provider.models, []);
  const providerId = createdProvider.body.provider.id;

  const badProviderType = await request('/api/v1/admin/providers', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Invalid Type', type: 'unknown', baseUrl: 'https://example.invalid' },
  });
  assert.equal(badProviderType.status, 400);
  assert.equal(badProviderType.body.error, 'invalid_request');

  const modeledProvider = await request('/api/v1/admin/providers', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Modeled Provider',
      type: 'openai-compatible',
      baseUrl: 'https://models.example.invalid',
      models: [' model-b ', 'model-a', 'model-b', 'model-c'],
    },
  });
  assert.equal(modeledProvider.status, 201);
  assert.deepEqual(modeledProvider.body.provider.models, ['model-b', 'model-a', 'model-c']);
  const modeledId = modeledProvider.body.provider.id;

  for (const models of ['model-a', ['model-a', ''], ['model-a', 3], null, ['  ']]) {
    const badModels = await request('/api/v1/admin/providers', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Bad Models', baseUrl: 'https://example.invalid', models },
    });
    assert.equal(badModels.status, 400);
    assert.equal(badModels.body.error, 'invalid_request');
    const badModelsPatch = await request(`/api/v1/admin/providers/${modeledId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { models },
    });
    assert.equal(badModelsPatch.status, 400);
    assert.equal(badModelsPatch.body.error, 'invalid_request');
  }

  const patchedModels = await request(`/api/v1/admin/providers/${providerId}`, {
    method: 'PATCH',
    token: adminToken,
    body: { models: ['deepseek-chat', ' deepseek-reasoner', 'deepseek-chat'] },
  });
  assert.equal(patchedModels.status, 200);
  assert.deepEqual(patchedModels.body.provider.models, ['deepseek-chat', 'deepseek-reasoner']);

  const untouchedModels = await request(`/api/v1/admin/providers/${providerId}`, {
    method: 'PATCH',
    token: adminToken,
    body: { description: 'Enterprise endpoint' },
  });
  assert.deepEqual(untouchedModels.body.provider.models, ['deepseek-chat', 'deepseek-reasoner']);

  const fetchedProvider = await request(`/api/v1/admin/providers/${providerId}`, { token: adminToken });
  assert.deepEqual(fetchedProvider.body.provider.models, ['deepseek-chat', 'deepseek-reasoner']);
  const listedProviders = await request('/api/v1/admin/providers', { token: adminToken });
  assert.deepEqual(
    listedProviders.body.providers.find((item) => item.id === modeledId).models,
    ['model-b', 'model-a', 'model-c'],
  );

  const createdKey = await request('/api/v1/admin/keys', {
    method: 'POST',
    token: adminToken,
    body: { userId: aliceId, providerId, label: 'primary', apiKey: 'sk-hoshi-smoke-key' },
  });
  assert.equal(createdKey.status, 201);
  assert.match(createdKey.body.key.apiKeyPreview, /^sk-h.*key$/);

  const createdPlugin = await request('/api/v1/admin/plugins', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'web-search',
      version: '1.0.0',
      description: 'Web search tool',
      githubUrl: 'https://github.com/example/web-search',
      manifestUrl: 'https://example.invalid/plugin.json',
      checksum: 'sha256:abc',
    },
  });
  assert.equal(createdPlugin.status, 201);
  assert.equal(createdPlugin.body.plugin.githubUrl, 'https://github.com/example/web-search');

  const badPluginUrl = await request('/api/v1/admin/plugins', {
    method: 'POST',
    token: adminToken,
    body: { name: 'Bad URL', version: '1.0.0', githubUrl: 'javascript:alert(1)' },
  });
  assert.equal(badPluginUrl.status, 400);
  assert.equal(badPluginUrl.body.error, 'invalid_request');

  const aliceLogin = await request('/api/v0/client/login', {
    method: 'POST',
    body: { username: 'alice', password: 'alice-pass' },
  });
  assert.equal(aliceLogin.status, 200);
  assert.equal(aliceLogin.body.user.username, 'alice');
  assert.equal(aliceLogin.body.user.role, 'user');
  assert.equal(aliceLogin.body.providers.length, 1);
  assert.equal(aliceLogin.body.providers[0].keys[0].apiKey, 'sk-hoshi-smoke-key');
  assert.deepEqual(aliceLogin.body.providers[0].models, ['deepseek-chat', 'deepseek-reasoner']);
  assert.equal(aliceLogin.body.plugins.length, 1);
  assert.equal(aliceLogin.body.plugins[0].name, 'web-search');
  assert.equal(aliceLogin.body.plugins[0].githubUrl, 'https://github.com/example/web-search');

  const forbidden = await request('/api/v1/admin/users', { token: aliceLogin.body.token });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.body.error, 'forbidden');

  assert.equal(existsSync(join(dataDir, 'gateway.sqlite')), true);

  await stopServer();
  await startServer();

  const persistedToken = await request('/api/v1/admin/users', { token: adminToken });
  assert.equal(persistedToken.status, 200);
  assert.equal(persistedToken.body.users.length, 2);

  const persistedLogin = await request('/api/v0/client/login', {
    method: 'POST',
    body: { username: 'alice', password: 'alice-pass' },
  });
  assert.equal(persistedLogin.status, 200);
  assert.equal(persistedLogin.body.providers[0].keys[0].apiKey, 'sk-hoshi-smoke-key');
  assert.deepEqual(persistedLogin.body.providers[0].models, ['deepseek-chat', 'deepseek-reasoner']);
  assert.equal(persistedLogin.body.plugins[0].name, 'web-search');

  const logout = await request('/api/v0/client/logout', {
    method: 'POST',
    token: persistedLogin.body.token,
  });
  assert.equal(logout.status, 200);
  const afterLogout = await request('/api/v1/admin/users', {
    token: persistedLogin.body.token,
  });
  assert.equal(afterLogout.status, 401);

  const unauthUi = await request('/admin', { redirect: 'manual' });
  assert.equal(unauthUi.status, 303);
  assert.equal(unauthUi.headers.get('location'), '/admin/login');

  const signInPage = await request('/admin/login');
  assert.equal(signInPage.status, 200);
  assert.match(signInPage.body, /管理员登录/);

  const uiLogin = await request('/admin/login', {
    method: 'POST',
    form: { username: adminUsername, password: adminPassword },
    redirect: 'manual',
  });
  assert.equal(uiLogin.status, 303);
  const cookie = uiLogin.headers.get('set-cookie').split(';')[0];

  const dashboard = await request('/admin', { cookie });
  assert.equal(dashboard.status, 200);
  assert.match(dashboard.body, /总览/);

  const providerForm = await request('/admin/providers/new', { cookie });
  assert.match(providerForm.body, /name="type"/);
  assert.match(providerForm.body, /value="openai-compatible"/);
  assert.match(providerForm.body, /OpenAI 兼容/);
  assert.match(providerForm.body, /<textarea id="models" name="models"/);

  const editProviderPage = await request(`/admin/providers/${providerId}/edit`, { cookie });
  assert.equal(editProviderPage.status, 200);
  assert.match(editProviderPage.body, /deepseek-chat\ndeepseek-reasoner<\/textarea>/);
  const providerCsrf = editProviderPage.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(providerCsrf);

  const uiEditProvider = await request(`/admin/providers/${providerId}/edit`, {
    method: 'POST',
    cookie,
    form: {
      _csrf: providerCsrf,
      name: 'DeepSeek Enterprise',
      type: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      description: 'Enterprise endpoint',
      models: 'deepseek-chat\r\n\r\n deepseek-v4 \r\ndeepseek-chat\r\n',
      enabled: 'on',
    },
    redirect: 'manual',
  });
  assert.equal(uiEditProvider.status, 303);
  const uiEditedProvider = await request(`/api/v1/admin/providers/${providerId}`, { token: adminToken });
  assert.deepEqual(uiEditedProvider.body.provider.models, ['deepseek-chat', 'deepseek-v4']);
  const providersUi = await request('/admin/providers', { cookie });
  assert.match(providersUi.body, /模型列表/);
  assert.match(providersUi.body, /deepseek-chat, deepseek-v4/);

  const uiLoginAlice = await request('/api/v0/client/login', {
    method: 'POST',
    body: { username: 'alice', password: 'alice-pass' },
  });
  assert.deepEqual(uiLoginAlice.body.providers[0].models, ['deepseek-chat', 'deepseek-v4']);

  // A database created before the models column existed migrates and reads as an empty list.
  const legacyRoot = mkdtempSync(join(tmpdir(), 'hoshi-gateway-legacy-'));
  try {
    const legacyData = join(legacyRoot, 'data');
    mkdirSync(legacyData, { recursive: true });
    const legacyDb = new DatabaseSync(join(legacyData, 'gateway.sqlite'));
    legacyDb.exec(`
      CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
      INSERT INTO schema_migrations(version, applied_at) VALUES (1, 0), (2, 0);
      CREATE TABLE providers (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, base_url TEXT NOT NULL,
        description TEXT NOT NULL, enabled INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      INSERT INTO providers VALUES ('prv_legacy', 'Legacy', 'deepseek', 'https://api.deepseek.com', '', 1, 0, 0);
    `);
    legacyDb.close();
    const { openDatabase } = await import('../src/db/database.js');
    const { createProvidersRepository } = await import('../src/repositories/providers.js');
    const migrated = openDatabase({ dataDir: legacyData, databaseFile: 'gateway.sqlite' });
    assert.deepEqual(createProvidersRepository(migrated).findById('prv_legacy').models, []);
    assert.equal(migrated.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v, 3);
    migrated.close();
  } finally {
    rmSync(legacyRoot, { recursive: true, force: true });
  }

  const pluginForm = await request('/admin/plugins/new', { cookie });
  assert.match(pluginForm.body, /name="githubUrl"/);
  assert.match(pluginForm.body, /GitHub 地址/);

  const newUserPage = await request('/admin/users/new', { cookie });
  const csrf = newUserPage.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(csrf);

  const uiCreateUser = await request('/admin/users', {
    method: 'POST',
    cookie,
    form: {
      _csrf: csrf,
      username: 'ui-user',
      password: 'ui-pass',
      displayName: 'UI User',
      role: 'user',
      active: 'on',
    },
    redirect: 'manual',
  });
  assert.equal(uiCreateUser.status, 303);
  const usersUi = await request('/admin/users', { cookie });
  assert.match(usersUi.body, /ui-user/);

  const generatedConfigPath = join(rootDir, 'generated', 'gateway.json');
  const generated = loadConfig({
    HOSHI_GATEWAY_CONFIG: generatedConfigPath,
    HOSHI_GATEWAY_DATA_DIR: join(rootDir, 'generated-data'),
    PORT: '0',
  });
  assert.equal(generated.configCreated, true);
  assert.equal(existsSync(generatedConfigPath), true);
  assert.notEqual(generated.bootstrapAdmin.password, 'change-me');
  assert.ok(generated.bootstrapAdmin.password.length >= 20);

  console.log('hoshi-gateway smoke test passed');
} finally {
  await stopServer();
  rmSync(rootDir, { recursive: true, force: true });
}
