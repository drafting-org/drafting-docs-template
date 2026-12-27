import crypto from 'node:crypto';
import zlib from 'node:zlib';

const globalCryptoStore = globalThis as typeof globalThis & {
  __draftingCookieFallbackKey?: Buffer;
};

/**
 * Generates a cryptographically secure 32-byte hex string suitable for SESSION_SECRET.
 */
export function generateSessionSecretHex(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Derives a 32-byte AES-256 key from SESSION_SECRET (or an ephemeral process-scoped key
 * strictly for the short-lived 5-minute manifest handoff before SESSION_SECRET is added to env).
 */
export function resolveCookieEncryptionKey(namespace = 'session', secretOverride?: string): Buffer {
  const configured =
    secretOverride?.trim() ||
    process.env['SESSION_SECRET']?.trim() ||
    process.env['ADMIN_PASSWORD']?.trim();

  if (configured) {
    return crypto
      .createHash('sha256')
      .update(`${namespace}:${configured}`, 'utf8')
      .digest();
  }

  if (!globalCryptoStore.__draftingCookieFallbackKey) {
    globalCryptoStore.__draftingCookieFallbackKey = crypto.randomBytes(32);
  }

  return crypto
    .createHash('sha256')
    .update(globalCryptoStore.__draftingCookieFallbackKey)
    .update(`:${namespace}`, 'utf8')
    .digest();
}

/**
 * Encrypts any JSON-serializable payload with AES-256-GCM (deflate-compressed) for HttpOnly cookies.
 */
export function encryptCookiePayload(
  payload: unknown,
  options?: { namespace?: string; secretOverride?: string; ttlMs?: number }
): string {
  const key = resolveCookieEncryptionKey(options?.namespace, options?.secretOverride);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const envelope =
    typeof options?.ttlMs === 'number' && options.ttlMs > 0
      ? { __data: payload, __exp: Date.now() + options.ttlMs }
      : { __data: payload };

  const compressed = zlib.deflateRawSync(Buffer.from(JSON.stringify(envelope), 'utf8'));
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts and validates an AES-256-GCM encrypted cookie payload. Returns null if tampered or expired.
 */
export function decryptCookiePayload<T>(
  sealed: string | undefined,
  options?: { namespace?: string; secretOverride?: string }
): T | null {
  if (!sealed) return null;
  const parts = sealed.split('.');
  const isV1 = parts.length === 4 && parts[0] === 'v1';
  if (!isV1) return null;

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    const key = resolveCookieEncryptionKey(options?.namespace, options?.secretOverride);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    const decryptedBytes = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    const jsonText = zlib.inflateRawSync(decryptedBytes).toString('utf8');
    const envelope = JSON.parse(jsonText) as { __data?: T; __exp?: number };

    if (typeof envelope.__exp === 'number' && envelope.__exp <= Date.now()) {
      return null;
    }

    return envelope.__data ?? null;
  } catch {
    return null;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function timingSafeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
