import test from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicates } from '../lib/dedupe';
import type { Photo } from '../lib/types';

function photo(overrides: Partial<Photo>): Photo {
  return {
    id: overrides.id ?? Math.random().toString(36),
    accountId: overrides.accountId ?? 'account-a',
    fileId: overrides.fileId ?? 'file',
    name: 'photo.jpg',
    folder: 'My Drive / Photos',
    mime: 'image/jpeg',
    size: 1000,
    width: 1200,
    height: 900,
    pHash: '0000000000000000',
    contentHash: 'sha1:x',
    sharpness: 0.4,
    thumb: 'thumb.webp',
    modifiedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('near copies group and the strongest copy is kept', () => {
  const small = photo({
    id: 'small',
    accountId: 'b',
    size: 40_000,
    width: 600,
    height: 450,
    sharpness: 0.2,
  });
  const large = photo({ id: 'large', accountId: 'a', size: 240_000, sharpness: 0.6 });
  const groups = findDuplicates([small, large], new Map([['a', 1], ['b', 2]]));

  assert.equal(groups.length, 1);
  assert.equal(groups[0].keep.photo.id, 'large');
  assert.deepEqual(groups[0].remove.map((entry) => entry.photo.id), ['small']);
  assert.equal(groups[0].reclaimable, 40_000);
});

test('identical bytes are reported as an exact match', () => {
  const one = photo({ id: 'one', contentHash: 'sha1:same' });
  const two = photo({ id: 'two', contentHash: 'sha1:same' });
  const groups = findDuplicates([one, two], new Map());

  assert.equal(groups[0].kind, 'exact');
});

test('a resized copy with the same layout still groups', () => {
  const signature = Array.from({ length: 144 }, (_, i) => Math.sin(i) * 20);
  const one = photo({ id: 'one', pHash: 'ffffffffffffffff', signature });
  const two = photo({
    id: 'two',
    pHash: '00000000000000ff',
    width: 600,
    height: 450,
    signature,
  });
  const groups = findDuplicates([one, two], new Map());

  assert.equal(groups.length, 1);
  assert.equal(groups[0].photos.length, 2);
});

test('different shapes never group', () => {
  const one = photo({ id: 'one', width: 1200, height: 900, contentHash: 'sha1:one' });
  const two = photo({ id: 'two', width: 900, height: 1200, contentHash: 'sha1:two' });
  assert.equal(findDuplicates([one, two], new Map()).length, 0);
});
