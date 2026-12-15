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
const { isValidVaultFolder, isVaultFileInFolder, exerciseFilename } = loadTypescript('src/storage/paths.ts');
const { localeFromLanguage, resolveLocale, t } = loadTypescript('src/locales/index.ts');

test('accepts safe user-chosen vault-relative folders', () => {
  for (const folder of ['Fitness/programs', 'Fitness/results', 'Fitness/exercises', 'Тренировки/Результаты']) {
    assert.equal(isValidVaultFolder(folder,'.obsidian'), true, folder);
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
    assert.equal(isValidVaultFolder(folder,'.obsidian'), false, JSON.stringify(folder));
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
    for (const key of ['language', 'folders', 'programs', 'results', 'exercises', 'reports', 'openCommand']) {
      const translation = t(locale, key);
      assert.ok(typeof translation === 'string' && translation.trim().length > 0, locale + ':' + key);
    }
  }
});

test('rejects custom config directory, its ancestors and its descendants without blocking sibling folders', () => {
  for (const folder of ['Storage','Storage/Config','storage/config/plugins','Storage/CONFIG','Storage/Config/Notes']) {
    assert.equal(isValidVaultFolder(folder,'Storage/Config'),false,folder);
  }
  assert.equal(isValidVaultFolder('Storage/ConfigBackup','Storage/Config'),true);
  assert.equal(isValidVaultFolder('Storage/Workouts','Storage/Config'),true);
  assert.equal(isValidVaultFolder('Café','Cafe\u0301/settings'),false);
});
test('rejects invalid persisted values and portable path aliases', () => {
  for (const folder of [null,undefined,123,{},[], 'Fitness/.git','Fitness/ .','Fitness/.. ','Fitness/results.','Fitness/ results','Fitness/notes?','Fitness/\u007f']) {
    assert.equal(isValidVaultFolder(folder,'.obsidian'),false,JSON.stringify(folder));
  }
  assert.equal(isValidVaultFolder('Fitness/results',''),false);
});
test('only literal Markdown files inside the configured boundary are accepted', () => {
  const folder='Fitness/results', config='.obsidian';
  assert.equal(isVaultFileInFolder(folder+'/nested/record.md',folder,config),true);
  for (const file of ['Fitness/results-old/record.md',folder+'/../record.md',folder+'/../results/record.md',folder+'/.hidden/record.md',folder+'/record.txt',folder+'/.record.md','Other/record.md']) {
    assert.equal(isVaultFileInFolder(file,folder,config),false,file);
  }
  assert.equal(isVaultFileInFolder('Storage/Config/record.md','Storage','Storage/Config'),false);
});
test('exercise identifiers cannot escape their folder or be silently normalized into another filename', () => {
  assert.equal(exerciseFilename('Push-Ups_1'),'push-ups_1.md');
  for(const id of ['','../note','a/b','a\\b','..','a b','a.md','я']) assert.throws(()=>exerciseFilename(id));
});

test('workspace translations share the canonical key set and have nonempty text', () => {
  const {EN_VIEW}=loadTypescript('src/locales/view/en.ts');
  const {viewText}=loadTypescript('src/locales/view/index.ts');
  for(const [locale,exportName] of [['en','EN_VIEW'],['es','ES_VIEW'],['ru','RU_VIEW'],['zh-CN','ZH_CN_VIEW']]){
    const messages=loadTypescript('src/locales/view/'+locale+'.ts')[exportName];
    assert.deepEqual(Object.keys(messages).sort(),Object.keys(EN_VIEW).sort());
    for(const [key,value] of Object.entries(messages)){
      assert.ok(typeof value==='string'&&value.trim().length>0,locale+':'+key);
      assert.equal(viewText(locale,key),value);
    }
  }
});
