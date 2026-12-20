import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

const PASSWORD_SALT_BYTES = 16;
const PASSWORD_KEY_BYTES = 64;
const IV_BYTES = 12;

/** Hash a password with a fresh salt. */
export function hashPassword(password) {
  const salt = randomBytes(PASSWORD_SALT_BYTES).toString('base64url');
  const hash = scryptSync(password, salt, PASSWORD_KEY_BYTES).toString('base64url');
  return { salt, hash };
}

/** Verify a password against a stored scrypt hash. */
export function verifyPassword(password, salt, hash) {
  try {
    const candidate = scryptSync(password, salt, PASSWORD_KEY_BYTES);
    const expected = Buffer.from(hash, 'base64url');
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

/** Create an opaque bearer token. */
export function newToken() {
  return randomBytes(32).toString('base64url');
}

/** Hash a bearer token for storage. */
export function tokenDigest(token) {
  return createHash('sha256').update(token).digest('base64url');
}

/** Derive the AES-GCM key from the configured secret. */
export function deriveEncryptionKey(secret) {
  return scryptSync(secret, 'hoshi-gateway/aes-gcm', 32);
}

/** Encrypt a provider API key. */
export function encryptSecret(plaintext, key) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
    authTag: cipher.getAuthTag().toString('base64url'),
  };
}

/** Decrypt a provider API key. */
export function decryptSecret(payload, key) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
