import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db/database.js';
import { applyMigrations } from '../src/db/migrations.js';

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
  const { method = 'GET', token, body, form, multipart, cookie, redirect = 'follow' } = options;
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
  if (multipart !== undefined) payload = multipart;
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
  const compatibleDb = new DatabaseSync(':memory:');
  compatibleDb.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations(version, applied_at) VALUES (5, 0);
  `);
  applyMigrations(compatibleDb);
  assert.equal(compatibleDb.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v, 7);
  assert.equal(
    compatibleDb.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'gateway_market_skills'").get().n,
    1,
  );
  assert.equal(
    compatibleDb.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'gateway_market_connectors'").get().n,
    1,
  );
  compatibleDb.close();

  const unsupportedDb = new DatabaseSync(':memory:');
  unsupportedDb.exec(`
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);
    INSERT INTO schema_migrations(version, applied_at) VALUES (8, 0);
  `);
  assert.throws(
    () => applyMigrations(unsupportedDb),
    /Database schema version 8 is newer than gateway version 7/,
  );
  unsupportedDb.close();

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

  // --- Market skills: versioned bundles, access control, and admin UI ---
  const unauthSkills = await request('/api/v0/client/skills');
  assert.equal(unauthSkills.status, 401);

  const skillMarkdown = '---\nname: meeting-notes\ndescription: Turn meeting transcripts into concise notes.\n---\n\nSummarize decisions and actions.';
  const createdMarketSkill = await request('/api/v1/admin/skills', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'meeting-notes',
      name: 'Meeting notes',
      description: 'Turn meeting transcripts into concise notes.',
      category: 'productivity',
      builtin: true,
      version: '1.0.0',
      files: { 'SKILL.md': skillMarkdown, 'references/format.md': 'Format examples.' },
    },
  });
  assert.equal(createdMarketSkill.status, 201);
  assert.equal(createdMarketSkill.body.skill.builtin, true);
  assert.equal(createdMarketSkill.body.skill.version, '1.0.0');
  assert.match(createdMarketSkill.body.skill.checksum, /^[a-f0-9]{64}$/u);

  const aliceMarketSkills = await request('/api/v0/client/skills', { token: uiLoginAlice.body.token });
  assert.equal(aliceMarketSkills.status, 200);
  assert.equal(aliceMarketSkills.body.skills.length, 1);
  assert.equal(aliceMarketSkills.body.skills[0].slug, 'meeting-notes');
  assert.equal(aliceMarketSkills.body.skills[0].files, undefined);
  const marketBundle = await request('/api/v0/client/skills/meeting-notes', { token: uiLoginAlice.body.token });
  assert.equal(marketBundle.status, 200);
  assert.equal(marketBundle.body.skill.files['SKILL.md'], skillMarkdown);
  assert.equal(marketBundle.body.skill.files['references/format.md'], 'Format examples.');

  const duplicateSkill = await request('/api/v1/admin/skills', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'meeting-notes', name: 'Duplicate', version: '1.0.0',
      files: { 'SKILL.md': skillMarkdown },
    },
  });
  assert.equal(duplicateSkill.status, 409);
  const unsafeSkill = await request('/api/v1/admin/skills', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'unsafe', name: 'Unsafe', version: '1.0.0',
      files: { 'SKILL.md': skillMarkdown, '../escape.md': 'not allowed' },
    },
  });
  assert.equal(unsafeSkill.status, 400);
  const invalidSkillVersion = await request('/api/v1/admin/skills', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'invalid-version', name: 'Invalid version', version: '1.0.0-01',
      files: { 'SKILL.md': skillMarkdown },
    },
  });
  assert.equal(invalidSkillVersion.status, 400);

  const publishedSkill = await request('/api/v1/admin/skills/meeting-notes', {
    method: 'PATCH',
    token: adminToken,
    body: {
      version: '1.1.0',
      files: { 'SKILL.md': `${skillMarkdown}\n\nPrefer short headings.` },
    },
  });
  assert.equal(publishedSkill.status, 200);
  assert.equal(publishedSkill.body.skill.version, '1.1.0');
  const duplicateVersion = await request('/api/v1/admin/skills/meeting-notes', {
    method: 'PATCH',
    token: adminToken,
    body: { version: '1.1.0', files: { 'SKILL.md': skillMarkdown } },
  });
  assert.equal(duplicateVersion.status, 409);
  const latestBundle = await request('/api/v0/client/skills/meeting-notes', { token: uiLoginAlice.body.token });
  assert.equal(latestBundle.body.skill.version, '1.1.0');
  assert.match(latestBundle.body.skill.files['SKILL.md'], /Prefer short headings/);

  const skillsUi = await request('/admin/skills', { cookie });
  assert.equal(skillsUi.status, 200);
  assert.match(skillsUi.body, /技能市场/);
  assert.match(skillsUi.body, /meeting-notes/);
  const skillForm = await request('/admin/skills/new', { cookie });
  assert.match(skillForm.body, /enctype="multipart\/form-data"/);
  assert.match(skillForm.body, /type="file" accept="\.zip,application\/zip"/);
  assert.doesNotMatch(skillForm.body, /skillMarkdown|extraFilesJson/);
  const skillCsrf = skillForm.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(skillCsrf);
  const uiSkillArchive = new FormData();
  uiSkillArchive.append('_csrf', skillCsrf);
  uiSkillArchive.append('slug', 'ui-skill');
  uiSkillArchive.append('name', 'UI Skill');
  uiSkillArchive.append('category', 'testing');
  uiSkillArchive.append('description', 'Created from the admin UI.');
  uiSkillArchive.append('version', '1.0.0');
  uiSkillArchive.append('enabled', 'on');
  uiSkillArchive.append('archive', new Blob([zipSync({
    'ui-skill/SKILL.md': strToU8('---\nname: ui-skill\ndescription: UI test skill.\n---\n\nTest body.'),
    'ui-skill/scripts/run.sh': strToU8('#!/bin/sh\necho test\n'),
    'ui-skill/assets/sample.bin': new Uint8Array([0x00, 0xff, 0x01]),
  })]), 'ui-skill.zip');
  const uiCreateSkill = await request('/admin/skills', {
    method: 'POST',
    cookie,
    multipart: uiSkillArchive,
    redirect: 'manual',
  });
  assert.equal(uiCreateSkill.status, 303);
  const uiSkillBundle = await request('/api/v0/client/skills/ui-skill', { token: uiLoginAlice.body.token });
  assert.equal(uiSkillBundle.body.skill.files['SKILL.md'], '---\nname: ui-skill\ndescription: UI test skill.\n---\n\nTest body.');
  assert.equal(uiSkillBundle.body.skill.files['scripts/run.sh'], '#!/bin/sh\necho test\n');
  assert.deepEqual(uiSkillBundle.body.skill.files['assets/sample.bin'], {
    encoding: 'base64',
    content: 'AP8B',
  });

  const editForm = await request('/admin/skills/ui-skill/edit', { cookie });
  const skillEditCsrf = editForm.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  const metadataOnlyEdit = new FormData();
  metadataOnlyEdit.append('_csrf', skillEditCsrf);
  metadataOnlyEdit.append('name', 'UI Skill Updated');
  metadataOnlyEdit.append('category', 'testing');
  metadataOnlyEdit.append('description', 'Updated metadata without replacing the archive.');
  metadataOnlyEdit.append('version', '1.0.0');
  metadataOnlyEdit.append('enabled', 'on');
  const editedSkill = await request('/admin/skills/ui-skill/edit', {
    method: 'POST',
    cookie,
    multipart: metadataOnlyEdit,
    redirect: 'manual',
  });
  assert.equal(editedSkill.status, 303);
  const updatedMetadata = await request('/api/v0/client/skills/ui-skill', { token: uiLoginAlice.body.token });
  assert.equal(updatedMetadata.body.skill.name, 'UI Skill Updated');
  assert.equal(updatedMetadata.body.skill.version, '1.0.0');

  const missingVersionArchive = new FormData();
  missingVersionArchive.append('_csrf', skillEditCsrf);
  missingVersionArchive.append('name', 'UI Skill Updated');
  missingVersionArchive.append('category', 'testing');
  missingVersionArchive.append('description', 'Updated metadata without replacing the archive.');
  missingVersionArchive.append('version', '1.1.0');
  missingVersionArchive.append('enabled', 'on');
  const versionWithoutArchive = await request('/admin/skills/ui-skill/edit', {
    method: 'POST',
    cookie,
    multipart: missingVersionArchive,
  });
  assert.equal(versionWithoutArchive.status, 400);

  const unsafeArchiveForm = new FormData();
  unsafeArchiveForm.append('_csrf', skillCsrf);
  unsafeArchiveForm.append('archive', new Blob([zipSync({
    '../escape.md': strToU8('not allowed'),
  })]), 'unsafe.zip');
  const unsafeArchiveUpload = await request('/admin/skills', {
    method: 'POST',
    cookie,
    multipart: unsafeArchiveForm,
  });
  assert.equal(unsafeArchiveUpload.status, 400);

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
    const { createProvidersRepository } = await import('../src/repositories/providers.js');
    const migrated = openDatabase({ dataDir: legacyData, databaseFile: 'gateway.sqlite' });
    try {
      assert.deepEqual(createProvidersRepository(migrated).findById('prv_legacy').models, []);
      assert.equal(migrated.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v, 7);
    } finally {
      migrated.close();
    }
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

  // --- Experts: system seed, visibility, CRUD, validation ---
  const seeded = await request('/api/v0/client/experts', { token: aliceLogin.body.token });
  assert.equal(seeded.status, 200);
  assert.ok(seeded.body.experts.length >= 3);
  assert.ok(seeded.body.experts.every((item) => item.origin === 'system'));
  assert.ok(seeded.body.experts.every((item) => item.definition === undefined));

  const systemDetail = await request(`/api/v0/client/experts/${seeded.body.experts[0].id}`, {
    token: aliceLogin.body.token,
  });
  assert.equal(systemDetail.status, 200);
  assert.ok(typeof systemDetail.body.expert.definition.persona === 'string');
  assert.ok(systemDetail.body.expert.definition.persona.length > 0);

  const categorized = await request('/api/v0/client/experts?category=' + encodeURIComponent('研发'), {
    token: aliceLogin.body.token,
  });
  assert.equal(categorized.status, 200);
  assert.ok(categorized.body.experts.every((item) => item.category === '研发'));
  assert.equal(categorized.body.experts.length, 1);

  const spoofedOrigin = await request('/api/v0/client/experts', {
    method: 'POST',
    token: aliceLogin.body.token,
    body: {
      name: 'Fake System',
      category: '研发',
      origin: 'system',
      definition: { persona: 'I am fake system' },
    },
  });
  assert.equal(spoofedOrigin.status, 201);
  assert.equal(spoofedOrigin.body.expert.origin, 'personal');
  assert.equal(spoofedOrigin.body.expert.ownerUserId, aliceId);
  const aliceExpertId = spoofedOrigin.body.expert.id;

  const badExpertCategory = await request('/api/v0/client/experts', {
    method: 'POST',
    token: aliceLogin.body.token,
    body: { name: 'Bad', category: '不存在的领域', definition: { persona: 'x' } },
  });
  assert.equal(badExpertCategory.status, 400);
  assert.equal(badExpertCategory.body.error, 'invalid_request');

  const badExpertDefinition = await request('/api/v0/client/experts', {
    method: 'POST',
    token: aliceLogin.body.token,
    body: { name: 'Bad', category: '研发', definition: {} },
  });
  assert.equal(badExpertDefinition.status, 400);

  const patchedExpert = await request(`/api/v0/client/experts/${aliceExpertId}`, {
    method: 'PATCH',
    token: aliceLogin.body.token,
    body: { name: 'Renamed', definition: { persona: 'Updated persona' } },
  });
  assert.equal(patchedExpert.status, 200);
  assert.equal(patchedExpert.body.expert.name, 'Renamed');
  assert.equal(patchedExpert.body.expert.definition.persona, 'Updated persona');

  const adminExperts = await request('/api/v0/client/experts', { token: adminToken });
  assert.ok(adminExperts.body.experts.some((item) => item.id === aliceExpertId));
  const adminList = await request('/api/v1/admin/experts', { token: adminToken });
  assert.equal(adminList.status, 200);
  assert.ok(adminList.body.experts.length >= 4);

  const createdSystemExpert = await request('/api/v1/admin/experts', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Admin System Expert',
      category: '设计',
      origin: 'system',
      definition: { persona: 'System persona' },
    },
  });
  assert.equal(createdSystemExpert.status, 201);
  assert.equal(createdSystemExpert.body.expert.origin, 'system');
  assert.equal(createdSystemExpert.body.expert.ownerUserId, null);

  const aliceCannotEditSystem = await request(
    `/api/v0/client/experts/${createdSystemExpert.body.expert.id}`,
    { method: 'PATCH', token: aliceLogin.body.token, body: { name: 'Hijack' } },
  );
  assert.equal(aliceCannotEditSystem.status, 404);
  const adminCannotEditSystemViaClient = await request(
    `/api/v0/client/experts/${createdSystemExpert.body.expert.id}`,
    { method: 'PATCH', token: adminToken, body: { name: 'Hijack' } },
  );
  assert.equal(adminCannotEditSystemViaClient.status, 404);
  const adminCannotDeleteSystemViaClient = await request(
    `/api/v0/client/experts/${createdSystemExpert.body.expert.id}`,
    { method: 'DELETE', token: adminToken },
  );
  assert.equal(adminCannotDeleteSystemViaClient.status, 404);

  const aliceCannotDeleteOthers = await request(
    `/api/v0/client/experts/${aliceExpertId}`,
    { method: 'DELETE', token: adminToken },
  );
  assert.equal(aliceCannotDeleteOthers.status, 204);
  const afterDelete = await request(`/api/v0/client/experts/${aliceExpertId}`, {
    token: aliceLogin.body.token,
  });
  assert.equal(afterDelete.status, 404);

  const unauthExperts = await request('/api/v0/client/experts');
  assert.equal(unauthExperts.status, 401);

  const expertsUi = await request('/admin/experts', { cookie });
  assert.equal(expertsUi.status, 200);
  assert.match(expertsUi.body, /专家管理/);
  assert.match(expertsUi.body, /需求分析顾问/);
  assert.match(expertsUi.body, /系统/);

  const expertForm = await request('/admin/experts/new', { cookie });
  assert.equal(expertForm.status, 200);
  assert.match(expertForm.body, /name="persona"/);
  assert.match(expertForm.body, /name="category"/);
  assert.match(expertForm.body, /研发/);
  const expertCsrf = expertForm.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(expertCsrf);

  const uiCreateExpert = await request('/admin/experts', {
    method: 'POST',
    cookie,
    form: {
      _csrf: expertCsrf,
      name: 'UI 测试专家',
      category: '数据分析',
      description: '从管理后台创建',
      origin: 'system',
      persona: '你是一名数据分析师。',
      enabled: 'on',
    },
    redirect: 'manual',
  });
  assert.equal(uiCreateExpert.status, 303);
  const uiExpertsList = await request('/admin/experts', { cookie });
  assert.match(uiExpertsList.body, /UI 测试专家/);
  assert.match(uiExpertsList.body, /数据分析/);

  const adminListAfter = await request('/api/v1/admin/experts', { token: adminToken });
  const uiExpert = adminListAfter.body.experts.find((item) => item.name === 'UI 测试专家');
  assert.ok(uiExpert);
  const editExpertPage = await request(`/admin/experts/${uiExpert.id}/edit`, { cookie });
  assert.equal(editExpertPage.status, 200);
  assert.match(editExpertPage.body, /你是一名数据分析师。/);
  const editCsrf = editExpertPage.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(editCsrf);
  const uiEditExpert = await request(`/admin/experts/${uiExpert.id}/edit`, {
    method: 'POST',
    cookie,
    form: {
      _csrf: editCsrf,
      name: 'UI 测试专家改名',
      category: '数据分析',
      description: '从管理后台创建',
      origin: 'system',
      persona: '你是一名资深数据分析师。',
      enabled: 'on',
    },
    redirect: 'manual',
  });
  assert.equal(uiEditExpert.status, 303);
  const editedExpert = await request(`/api/v1/admin/experts/${uiExpert.id}`, { token: adminToken });
  assert.equal(editedExpert.body.expert.name, 'UI 测试专家改名');
  assert.equal(editedExpert.body.expert.definition.persona, '你是一名资深数据分析师。');

  const uiDeleteExpert = await request(`/admin/experts/${uiExpert.id}/delete`, {
    method: 'POST',
    cookie,
    form: { _csrf: editCsrf },
    redirect: 'manual',
  });
  assert.equal(uiDeleteExpert.status, 303);
  const deletedExpert = await request(`/api/v1/admin/experts/${uiExpert.id}`, { token: adminToken });
  assert.equal(deletedExpert.status, 404);

  // --- Enterprise connectors: catalog, policy validation, and client listing ---
  const unauthConnectors = await request('/api/v0/client/connectors');
  assert.equal(unauthConnectors.status, 401);

  const createdConnector = await request('/api/v1/admin/connectors', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'feishu',
      name: '飞书',
      description: '使用飞书文档和消息。',
      category: '办公协作',
      icon: 'feishu',
      packageName: '@deepseek-ai/dsh-feishu',
      version: '0.3.0-rc.4',
      requiresAccount: true,
      policy: 'required',
      enabled: true,
    },
  });
  assert.equal(createdConnector.status, 201);
  assert.equal(createdConnector.body.connector.slug, 'feishu');
  assert.equal(createdConnector.body.connector.policy, 'required');
  assert.equal(createdConnector.body.connector.requiresAccount, true);

  const duplicateConnector = await request('/api/v1/admin/connectors', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'feishu',
      name: '飞书',
      packageName: '@deepseek-ai/dsh-feishu',
      version: '0.3.0-rc.4',
    },
  });
  assert.equal(duplicateConnector.status, 409);
  assert.equal(duplicateConnector.body.error, 'connector_slug_exists');

  const invalidConnectorPackage = await request('/api/v1/admin/connectors', {
    method: 'POST',
    token: adminToken,
    body: { slug: 'bad-package', name: 'Bad', packageName: 'not a package', version: '1.0.0' },
  });
  assert.equal(invalidConnectorPackage.status, 400);

  const invalidConnectorPolicy = await request('/api/v1/admin/connectors', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'bad-policy',
      name: 'Bad',
      packageName: '@deepseek-ai/dsh-linear',
      version: '1.0.0',
      policy: 'always',
    },
  });
  assert.equal(invalidConnectorPolicy.status, 400);

  const disabledConnector = await request('/api/v1/admin/connectors', {
    method: 'POST',
    token: adminToken,
    body: {
      slug: 'notion',
      name: 'Notion',
      packageName: '@deepseek-ai/dsh-notion',
      version: '0.3.0-rc.4',
      enabled: false,
    },
  });
  assert.equal(disabledConnector.status, 201);
  assert.equal(disabledConnector.body.connector.policy, 'optional');

  const clientConnectors = await request('/api/v0/client/connectors', { token: uiLoginAlice.body.token });
  assert.equal(clientConnectors.status, 200);
  assert.equal(clientConnectors.body.connectors.length, 1);
  assert.equal(clientConnectors.body.connectors[0].slug, 'feishu');

  const updatedConnector = await request('/api/v1/admin/connectors/feishu', {
    method: 'PATCH',
    token: adminToken,
    body: { policy: 'blocked', version: '0.3.1' },
  });
  assert.equal(updatedConnector.status, 200);
  assert.equal(updatedConnector.body.connector.policy, 'blocked');
  assert.equal(updatedConnector.body.connector.version, '0.3.1');

  const connectorsUi = await request('/admin/connectors', { cookie });
  assert.equal(connectorsUi.status, 200);
  assert.match(connectorsUi.body, /连接器管理/);
  assert.match(connectorsUi.body, /feishu/);
  const connectorForm = await request('/admin/connectors/new', { cookie });
  assert.match(connectorForm.body, /name="packageName"/);
  assert.match(connectorForm.body, /name="policy"/);
  const connectorCsrf = connectorForm.body.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(connectorCsrf);
  const uiCreateConnector = await request('/admin/connectors', {
    method: 'POST',
    cookie,
    form: {
      _csrf: connectorCsrf,
      slug: 'dingtalk',
      name: '钉钉',
      category: '办公协作',
      description: '使用钉钉消息。',
      icon: 'dingtalk',
      packageName: '@deepseek-ai/dsh-dingtalk',
      version: '0.3.0-rc.4',
      policy: 'optional',
      requiresAccount: 'on',
      enabled: 'on',
    },
    redirect: 'manual',
  });
  assert.equal(uiCreateConnector.status, 303);
  const uiConnector = await request('/api/v1/admin/connectors/dingtalk', { token: adminToken });
  assert.equal(uiConnector.body.connector.name, '钉钉');

  const deletedConnector = await request('/api/v1/admin/connectors/dingtalk', {
    method: 'DELETE',
    token: adminToken,
  });
  assert.equal(deletedConnector.status, 204);

  console.log('hoshi-gateway smoke test passed');
} finally {
  await stopServer();
  rmSync(rootDir, { recursive: true, force: true });
}
