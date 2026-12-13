/**
 * Cookie check for the optional single-user password gate.
 * Uses Web Crypto only, so middleware and route handlers share it.
 */

const SESSION_LABEL = 'photowarden-session-v1';

function toHex(bytes: Uint8Array) {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

export async function sessionToken(password: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(SESSION_LABEL));
  return toHex(new Uint8Array(signature));
}

export async function isAuthed(token: string | undefined, password: string | undefined) {
  if (!password) return true;
  if (!token) return false;
  const expected = await sessionToken(password);
  if (token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
