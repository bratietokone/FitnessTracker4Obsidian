'use strict';

// Stage exactly the current checkout's compiled plugin for the isolated
// desktop Obsidian harness. This never writes into a user's Obsidian vault.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'tests', 'e2e', 'dist', 'build');
const manifestPath = path.join(root, 'manifest.json');
const bundlePath = path.join(root, 'main.js');
const stylesPath = path.join(root, 'styles.css');

if (!fs.existsSync(bundlePath)) {
  throw new Error('Missing main.js. Run npm run build before staging E2E tests.');
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.id !== 'fitness-tracker') {
  throw new Error('Unexpected plugin ID in manifest.json; refusing to stage.');
}
fs.mkdirSync(output, { recursive: true });
fs.copyFileSync(bundlePath, path.join(output, 'main.js'));
fs.copyFileSync(manifestPath, path.join(output, 'manifest.json'));
fs.copyFileSync(stylesPath, path.join(output, 'styles.css'));
console.log('Staged Fitness Tracker for E2E:', output);
