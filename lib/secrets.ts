import crypto from 'node:crypto';

/** AES-256-GCM for OAuth tokens at rest. Format: v1:iv:tag:data (base64). */

function key() {
  const hex = process.env.TOKEN_KEY;
  if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) {
    throw new Error(
      'TOKEN_KEY is not set. Add a 64-character hex key to the environment before you connect an account.',
    );
  }
  return Buffer.from(hex, 'hex');
}

export function encryptSecret(value?: string | null): string | null {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(value?: string | null): string | undefined {
  if (!value) return undefined;
  const [version, iv64, tag64, data64] = value.split(':');
  if (version !== 'v1' || !iv64 || !tag64 || !data64) return undefined;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv64, 'base64'));
    decipher.setAuthTag(Buffer.from(tag64, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(data64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return undefined;
  }
}
