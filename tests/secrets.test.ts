import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptSecret, encryptSecret } from '../lib/secrets';

test('a token survives a round trip', () => {
  process.env.TOKEN_KEY = 'a'.repeat(64);
  const encrypted = encryptSecret(JSON.stringify({ refreshToken: 'r-123' }));
  assert.ok(encrypted?.startsWith('v1:'));
  assert.notEqual(encrypted, JSON.stringify({ refreshToken: 'r-123' }));
  assert.equal(decryptSecret(encrypted), JSON.stringify({ refreshToken: 'r-123' }));
});

test('a changed ciphertext fails closed', () => {
  process.env.TOKEN_KEY = 'b'.repeat(64);
  const encrypted = encryptSecret('refresh-token')!;
  const parts = encrypted.split(':');
  parts[3] = Buffer.from('tampered').toString('base64');
  assert.equal(decryptSecret(parts.join(':')), undefined);
});

test('encryption refuses to run without a key', () => {
  delete process.env.TOKEN_KEY;
  assert.throws(() => encryptSecret('x'), /TOKEN_KEY/);
});
