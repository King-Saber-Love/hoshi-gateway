import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const DEFAULT_CONFIG_PATH = resolve(process.cwd(), 'config', 'gateway.json');

function defaultConfig() {
  return {
    server: { host: '127.0.0.1', port: 8787 },
    storage: { dataDir: './data', databaseFile: 'gateway.sqlite', secretFile: 'secret.key' },
    bootstrapAdmin: { username: 'admin', password: 'change-me' },
    security: { tokenTtlSeconds: 604800, secret: '' },
    pluginMarket: { indexUrl: '' },
  };
}

function generatedPassword() {
  return randomBytes(18).toString('base64url');
}

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Config section "${label}" must be an object`);
  }
  return value;
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function numberSetting(value, label, fallback) {
  const raw = firstDefined(value, fallback);
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) throw new Error(`Config value "${label}" must be a number`);
  return parsed;
}

function stringSetting(value, label, fallback, { trim = false } = {}) {
  const raw = firstDefined(value, fallback);
  if (typeof raw !== 'string') throw new Error(`Config value "${label}" must be a string`);
  return trim ? raw.trim() : raw;
}

function readOrCreateConfig(configPath) {
  if (!existsSync(configPath)) {
    mkdirSync(dirname(configPath), { recursive: true });
    const initial = defaultConfig();
    initial.bootstrapAdmin.password = generatedPassword();
    writeFileSync(configPath, JSON.stringify(initial, null, 2), { mode: 0o600 });
    return { fileConfig: initial, created: true };
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid gateway config at ${configPath}: ${error.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Gateway config at ${configPath} must be a JSON object`);
  }
  return { fileConfig: parsed, created: false };
}

/** Load global config, with environment variables overriding file values. */
export function loadConfig(env = process.env) {
  const configPath = env.HOSHI_GATEWAY_CONFIG
    ? resolve(env.HOSHI_GATEWAY_CONFIG)
    : DEFAULT_CONFIG_PATH;
  const { fileConfig, created } = readOrCreateConfig(configPath);
  const defaults = defaultConfig();

  const server = requireObject(fileConfig.server ?? {}, 'server');
  const storage = requireObject(fileConfig.storage ?? {}, 'storage');
  const bootstrapAdmin = requireObject(fileConfig.bootstrapAdmin ?? {}, 'bootstrapAdmin');
  const security = requireObject(fileConfig.security ?? {}, 'security');
  const pluginMarket = requireObject(fileConfig.pluginMarket ?? {}, 'pluginMarket');

  const port = numberSetting(firstDefined(env.PORT, server.port, defaults.server.port), 'server.port', defaults.server.port);
  const tokenTtlSeconds = numberSetting(
    firstDefined(
      env.HOSHI_GATEWAY_TOKEN_TTL_SECONDS,
      security.tokenTtlSeconds,
      defaults.security.tokenTtlSeconds,
    ),
    'security.tokenTtlSeconds',
    defaults.security.tokenTtlSeconds,
  );
  const host = stringSetting(firstDefined(env.HOSHI_GATEWAY_HOST, server.host, defaults.server.host), 'server.host', defaults.server.host, { trim: true });
  const dataDirValue = stringSetting(
    firstDefined(env.HOSHI_GATEWAY_DATA_DIR, storage.dataDir, defaults.storage.dataDir),
    'storage.dataDir',
    defaults.storage.dataDir,
    { trim: true },
  );
  const bootstrap = {
    username: stringSetting(
      firstDefined(env.HOSHI_GATEWAY_ADMIN_USERNAME, bootstrapAdmin.username, defaults.bootstrapAdmin.username),
      'bootstrapAdmin.username',
      defaults.bootstrapAdmin.username,
      { trim: true },
    ),
    password: stringSetting(
      firstDefined(env.HOSHI_GATEWAY_ADMIN_PASSWORD, bootstrapAdmin.password, defaults.bootstrapAdmin.password),
      'bootstrapAdmin.password',
      defaults.bootstrapAdmin.password,
    ),
  };
  const pluginMarketIndexUrl = String(env.HOSHI_PLUGIN_MARKET_INDEX_URL ?? pluginMarket.indexUrl ?? defaults.pluginMarket.indexUrl).trim();
  if (pluginMarketIndexUrl) {
    let parsed;
    try { parsed = new URL(pluginMarketIndexUrl); } catch { throw new Error('pluginMarket.indexUrl must be a valid URL'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) {
      throw new Error('pluginMarket.indexUrl must be an HTTPS URL without credentials or a fragment');
    }
  }

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('server.port must be an integer between 0 and 65535');
  }
  if (tokenTtlSeconds <= 0) {
    throw new Error('security.tokenTtlSeconds must be positive');
  }
  if (!host || !bootstrap.username || !bootstrap.password.trim()) {
    throw new Error('Bootstrap admin username and password must be non-empty');
  }

  return {
    configPath,
    configCreated: created,
    port,
    host,
    dataDir: resolve(dataDirValue),
    databaseFile: stringSetting(storage.databaseFile, 'storage.databaseFile', defaults.storage.databaseFile, { trim: true }),
    secretFile: stringSetting(storage.secretFile, 'storage.secretFile', defaults.storage.secretFile, { trim: true }),
    configuredSecret: firstDefined(env.HOSHI_GATEWAY_SECRET, security.secret) || undefined,
    tokenTtlSeconds,
    bootstrapAdmin: bootstrap,
    pluginMarketIndexUrl,
  };
}
