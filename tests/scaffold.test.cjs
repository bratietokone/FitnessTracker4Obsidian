'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('localized modules define matching keys', () => {
  const files = ['en', 'es', 'ru', 'zh-CN'].map((id) => fs.readFileSync('src/locales/' + id + '.ts', 'utf8'));
  const keys = files.map((source) => [...source.matchAll(/^  ([a-zA-Z]+): /gm)].map((match) => match[1]).sort());
  assert.ok(keys[0].length >= 10);
  for (const other of keys.slice(1)) assert.deepEqual(other, keys[0]);
});
test('four language documents exist', () => {
  for (const prefix of ['README', 'CHANGELOG']) for (const suffix of ['', '.ru', '.es', '.zh-CN'])
    assert.ok(fs.statSync(prefix + suffix + '.md').isFile());
});
test('no release workflow exists', () => {
  assert.ok(!fs.existsSync('.github/workflows/release.yml'));
  assert.match(fs.readFileSync('.github/workflows/ci.yml','utf8'),/upload-artifact/);
});
