import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

import { deriveEncryptionKey } from './crypto.js';

/** Load or create the AES-GCM key source for provider secrets. */
export function loadEncryptionKey({ dataDir, secretFile, configuredSecret }) {
  let secret;
  if (configuredSecret) {
    secret = configuredSecret;
  } else {
    mkdirSync(dataDir, { recursive: true });
    const path = join(dataDir, secretFile);
    if (existsSync(path)) {
      secret = readFileSync(path, 'utf8').trim();
    } else {
      secret = randomBytes(32).toString('base64url');
      writeFileSync(path, secret, { mode: 0o600 });
    }
  }
  return deriveEncryptionKey(secret);
}
