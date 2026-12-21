'use strict';
// Parse every opt-in desktop E2E suite, not just the first file.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'tests', 'e2e');
const names = fs.readdirSync(dir).filter(name => name.endsWith('.e2e.test.mjs'));
if (names.length === 0) throw new Error('No E2E suites found.');
for (const name of names) {
  const fullPath = path.join(dir, name);
  const source = fs.readFileSync(fullPath, 'utf8');

  // Native Mod+V bypassed a mocked Electron clipboard on Fedora and pasted
  // the user's real clipboard (2026-12-13). Never test that shortcut on the
  // normal desktop. This catches accidental reintroduction of pressKey
  // Mod+V/Ctrl+V/Meta+V in the local GUI test suite.
  for (const match of source.matchAll(/\bpressKey\s*\(\s*\{([^}]{0,800})\}/gms)) {
    const argumentsText = match[1];
    const isPasteKey = /\bkey\s*:\s*['"`]v['"`]/i.test(argumentsText);
    const isNativeModifier = /\bmodifiers\s*:\s*\[[^\]]*['"`](?:Mod|Ctrl|Meta)['"`]/i.test(argumentsText);
    if (isPasteKey && isNativeModifier) {
      throw new Error('Unsafe native paste shortcut in ' + name +
        ': use a fixture ClipboardEvent, or isolate the OS clipboard in a separate display session.');
    }
  }

  execFileSync(process.execPath, ['--check', fullPath], { stdio: 'inherit' });
}
for (const name of ['permanent-workspace.mjs','verify-target.mjs'])
  execFileSync(process.execPath,['--check',path.join(dir,name)],{stdio:'inherit'});
for (const name of ['test-workspace.cjs','workspace/files.cjs','workspace/session.cjs'])
  execFileSync(process.execPath,['--check',path.join(root,'scripts',name)],{stdio:'inherit'});
console.log('E2E clipboard safety check and syntax verified for ' + names.length + ' ordinary suites.');
