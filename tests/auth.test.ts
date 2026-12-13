import test from 'node:test';
import assert from 'node:assert/strict';
import { isAuthed, sessionToken } from '../lib/auth';

test('session token is stable for one password', async () => {
  const first = await sessionToken('correct horse');
  const second = await sessionToken('correct horse');
  const other = await sessionToken('wrong horse');
  assert.equal(first, second);
  assert.notEqual(first, other);
  assert.match(first, /^[0-9a-f]{64}$/);
});

test('authentication needs the right cookie', async () => {
  const token = await sessionToken('secret');
  assert.equal(await isAuthed(undefined, 'secret'), false);
  assert.equal(await isAuthed('bad', 'secret'), false);
  assert.equal(await isAuthed(token, 'secret'), true);
  assert.equal(await isAuthed(token, 'other'), false);
});

test('no password means the gate is open', async () => {
  assert.equal(await isAuthed(undefined, undefined), true);
});
