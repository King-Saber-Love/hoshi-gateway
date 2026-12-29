const MIGRATIONS = [
  {
    version: 1,
    up(db) {
      db.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
          active INTEGER NOT NULL CHECK (active IN (0, 1)),
          password_salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE providers (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          base_url TEXT NOT NULL,
          description TEXT NOT NULL,
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE user_provider_keys (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
          label TEXT NOT NULL,
          secret_iv TEXT NOT NULL,
          secret_ciphertext TEXT NOT NULL,
          secret_auth_tag TEXT NOT NULL,
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE INDEX idx_user_provider_keys_user_provider
          ON user_provider_keys(user_id, provider_id);

        CREATE TABLE plugins (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          version TEXT NOT NULL,
          description TEXT NOT NULL,
          manifest_url TEXT NOT NULL,
          checksum TEXT NOT NULL,
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        CREATE TABLE tokens (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at INTEGER NOT NULL,
          revoked INTEGER NOT NULL CHECK (revoked IN (0, 1)),
          created_at INTEGER NOT NULL
        );

        CREATE INDEX idx_tokens_user_id ON tokens(user_id);
      `);
    },
  },
  {
    version: 2,
    up(db) {
      db.exec(`ALTER TABLE plugins ADD COLUMN github_url TEXT NOT NULL DEFAULT ''`);
    },
  },
  {
    version: 3,
    up(db) {
      db.exec(`ALTER TABLE providers ADD COLUMN models TEXT NOT NULL DEFAULT '[]'`);
    },
  },
  {
    version: 4,
    up(db) {
      db.exec(`
        CREATE TABLE experts (
          id TEXT PRIMARY KEY,
          owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
          origin TEXT NOT NULL CHECK (origin IN ('system', 'personal')),
          category TEXT NOT NULL,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          definition_json TEXT NOT NULL,
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)) DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX idx_experts_visibility ON experts(origin, owner_user_id, category);
      `);
    },
  },
  {
    version: 6,
    up(db) {
      db.exec(`
        CREATE TABLE gateway_market_skills (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT '',
          builtin INTEGER NOT NULL CHECK (builtin IN (0, 1)),
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
          latest_version TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE gateway_market_skill_versions (
          skill_id TEXT NOT NULL REFERENCES gateway_market_skills(id) ON DELETE CASCADE,
          version TEXT NOT NULL,
          files_json TEXT NOT NULL,
          checksum TEXT NOT NULL,
          published_at INTEGER NOT NULL,
          PRIMARY KEY (skill_id, version)
        );
        CREATE INDEX idx_gateway_market_skills_visible
          ON gateway_market_skills(enabled, builtin, category, name);
      `);
    },
  },
  {
    version: 7,
    up(db) {
      db.exec(`
        CREATE TABLE gateway_market_connectors (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT '',
          icon TEXT NOT NULL DEFAULT '',
          package_name TEXT NOT NULL,
          version TEXT NOT NULL,
          requires_account INTEGER NOT NULL DEFAULT 1 CHECK (requires_account IN (0, 1)),
          policy TEXT NOT NULL DEFAULT 'optional' CHECK (policy IN ('optional', 'required', 'blocked')),
          enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX idx_gateway_market_connectors_visible
          ON gateway_market_connectors(enabled, category, name);
      `);
    },
  },
  {
    version: 8,
    up(db) {
      const table = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'plugins'").get();
      if (Number(table.n) > 0) {
        db.exec(`ALTER TABLE plugins ADD COLUMN required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0, 1));`);
      }
    },
  },
];

/** Apply pending schema migrations in order. */
export function applyMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const row = db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get();
  const currentVersion = Number(row.version);
  const latestVersion = MIGRATIONS.at(-1)?.version ?? 0;
  if (currentVersion > latestVersion) {
    throw new Error(`Database schema version ${currentVersion} is newer than gateway version ${latestVersion}`);
  }

  for (const migration of MIGRATIONS.filter((item) => item.version > currentVersion)) {
    db.exec('BEGIN IMMEDIATE');
    try {
      migration.up(db);
      db.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)').run(
        migration.version,
        Date.now(),
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
