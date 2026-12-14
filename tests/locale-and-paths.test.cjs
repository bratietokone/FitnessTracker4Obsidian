'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const Module = require('node:module');

function loadTypescript(file) {
  const bundle = esbuild.buildSync({
    entryPoints: [file], bundle: true, write: false,
    format: 'cjs', platform: 'node', target: 'node22'
  });
  const result = new Module(path.resolve(file), module);
  result.filename = path.resolve(file);
  result.paths = Module._nodeModulePaths(process.cwd());
  result._compile(bundle.outputFiles[0].text, result.filename);
  return result.exports;
}
const { isValidVaultFolder } = loadTypescript('src/storage/paths.ts');
const { localeFromLanguage, resolveLocale, t } = loadTypescript('src/locales/index.ts');

test('accepts safe user-chosen vault-relative folders', () => {
  for (const folder of ['Fitness/programs', 'Fitness/results', 'Fitness/exercises', 'Тренировки/Результаты']) {
    assert.equal(isValidVaultFolder(folder), true, folder);
  }
});
test('rejects vault escapes, config paths and malformed folder names', () => {
  for (const folder of [
    '', '../outside', 'Fitness/../outside', '/home/user/vault',
    '/root', 'C:/secret', 'C:/Users/Example', '.obsidian/plugins', '.OBSIDIAn/plugins',
    'Fitness\\results', 'Fitness//results', 'Fitness/./results',
    'Fitness/', ' Fitness/results', 'Fitness/results ',
    'Fitness/\u0000'
  ]) {
    assert.equal(isValidVaultFolder(folder), false, JSON.stringify(folder));
  }
});
test('resolves Obsidian languages, English fallback and manual override', () => {
  assert.equal(localeFromLanguage('ru-RU'), 'ru');
  assert.equal(localeFromLanguage('es-ES'), 'es');
  assert.equal(localeFromLanguage('zh_Hans_CN'), 'zh-CN');
  assert.equal(localeFromLanguage('fi-FI'), 'en');
  assert.equal(localeFromLanguage('zh-TW'), 'en');
  assert.equal(resolveLocale('ru', 'en-US'), 'ru');
  assert.equal(resolveLocale('auto', 'es-MX'), 'es');
});
test('all supported languages have nonempty translations', () => {
  for (const locale of ['en', 'es', 'ru', 'zh-CN']) {
    for (const key of ['language', 'folders', 'programs', 'results', 'exercises', 'openCommand']) {
      const translation = t(locale, key);
      assert.ok(typeof translation === 'string' && translation.trim().length > 0, locale + ':' + key);
    }
  }
});
