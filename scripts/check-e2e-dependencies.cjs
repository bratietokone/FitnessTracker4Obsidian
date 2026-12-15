'use strict';

// Do not run npm install on every E2E invocation. Keep tool dependencies
// isolated from Fitness Tracker's production/CI dependency graph.
const fs = require('node:fs');
const path = require('node:path');
const e2e = path.resolve(__dirname, '..', 'tests', 'e2e');
const manifest = JSON.parse(fs.readFileSync(path.join(e2e, 'package.json'), 'utf8'));
const missing = [];
for (const [name, expected] of Object.entries(manifest.devDependencies ?? {})) {
  const installedManifest = path.join(e2e, 'node_modules', ...name.split('/'), 'package.json');
  try {
    const installed = JSON.parse(fs.readFileSync(installedManifest, 'utf8'));
    if (installed.version !== expected) {
      missing.push(name + ': required ' + expected + ', installed ' + installed.version);
    }
  } catch {
    missing.push(name + ': not installed');
  }
}
if (missing.length) {
  console.error('E2E dependencies need setup:\n- ' + missing.join('\n- '));
  console.error('Run: npm run test:e2e:setup');
  process.exitCode = 1;
} else {
  console.log('E2E dependencies present (no reinstall needed).');
}
