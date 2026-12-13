import test from 'node:test';
import assert from 'node:assert/strict';
import { differenceHash, hamming } from '../lib/image';

test('difference hash is 64 bits written as hex', () => {
  const flat = Buffer.alloc(9 * 8, 10);
  assert.equal(differenceHash(flat), '0'.repeat(16));

  const falling = Buffer.from(Array.from({ length: 9 * 8 }, (_, i) => (9 * 8 - 1 - i) * 3));
  assert.equal(differenceHash(falling), 'f'.repeat(16));
});

test('hamming distance counts changed bits', () => {
  assert.equal(hamming('0000000000000000', '0000000000000000'), 0);
  assert.equal(hamming('0000000000000000', '000000000000000f'), 4);
  assert.equal(hamming('0000000000000000', 'ffffffffffffffff'), 64);
});
