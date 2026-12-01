import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('favicon usa a flor e as cores da identidade rocheclinic', async () => {
  const icon = await source('src/app/icon.svg');

  assert.match(icon, /<svg[^>]+viewBox="0 0 64 64"/);
  assert.match(icon, /<title>rocheclinic<\/title>/);
  assert.match(icon, /#85405d/i);
  assert.match(icon, /#fffafc/i);
  assert.match(icon, /#c5a262/i);
});
