'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const e2e = path.resolve(__dirname, '..', 'tests', 'e2e');
const read = name => JSON.parse(fs.readFileSync(path.join(e2e, name), 'utf8'));
const manifest = read('package.json');
const lock = read('package-lock.json');

assert.equal(lock.lockfileVersion, 3, 'Expected npm lockfile version 3');
assert.equal(lock.name, manifest.name);
assert.equal(lock.version, manifest.version);
assert.equal(lock.packages[''].name, manifest.name);
assert.equal(lock.packages[''].version, manifest.version);
for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
  assert.deepEqual(lock.packages[''][field] ?? {}, manifest[field] ?? {}, 'Lockfile mismatch: ' + field);
}
for (const [name, version] of Object.entries(manifest.devDependencies ?? {})) {
  assert.equal(lock.packages['node_modules/' + name]?.version, version, 'Expected exact locked dependency: ' + name);
}
let count = 0;
for (const [name, entry] of Object.entries(lock.packages)) {
  if (!name) continue;
  assert.ok(name.startsWith('node_modules/') && !entry.link, 'Unexpected package entry: ' + name);
  assert.ok(typeof entry.version === 'string' && entry.version, 'Missing package version: ' + name);
  const url = new URL(entry.resolved);
  assert.ok(url.origin === 'https://registry.npmjs.org' && !url.username && !url.password && !url.search && !url.hash && url.pathname.endsWith('.tgz'), 'Unexpected tarball source: ' + name);
  assert.match(entry.integrity ?? '', /^sha512-[A-Za-z0-9+/]{86}==$/, 'Missing or invalid SHA-512 integrity: ' + name);
  count++;
}
assert.ok(count > 0, 'Empty E2E dependency lock');
console.log('E2E lockfile verified: ' + count + ' registry packages with SHA-512 integrity.');
