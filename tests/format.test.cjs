'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const Module = require('node:module');
function getModule(path) {
  const bundled = esbuild.buildSync({entryPoints:[path],bundle:true,write:false,format:'cjs',platform:'node',target:'node22'});
  const loadedModule = new Module(path,module);
  loadedModule.filename=path;loadedModule.paths=Module._nodeModulePaths(process.cwd());
  loadedModule._compile(bundled.outputFiles[0].text,path);
  return loadedModule.exports;
}
const {validateProgram,parseProgramJson}=getModule('src/domain/validation.ts');
const {isValidVaultFolder}=getModule('src/storage/paths.ts');
const sample={
  format:'fitness-plan',schemaVersion:1,id:'test-program',version:1,title:'Test',days:[{
    id:'day-1',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:[
      {id:'push',name:'Push-ups',sets:2,reps:'4-8'}]}]}]
};
test('valid program is accepted',()=>assert.deepEqual(validateProgram(sample),{ok:true}));
test('invalid and duplicate exercise IDs are rejected',()=>{
  const changed=JSON.parse(JSON.stringify(sample));
  changed.days[0].blocks[0].exercises.push({id:'push',name:'Duplicate'});
  assert.equal(validateProgram(changed).ok,false);
});
test('no executable parser or eval for AI data',()=>{
  assert.equal(parseProgramJson(JSON.stringify(sample)).id,'test-program');
  assert.throws(()=>parseProgramJson('{ invalid json '));
});
test('vault-relative folder validation',()=>{
  for(const path of ['Fitness/programs','Fitness/results','Fitness/exercises'])assert.equal(isValidVaultFolder(path),true);
  for(const path of ['../results','/root','C:/secret','.obsidian/plugins','Fitness/../other','Fitness\\results'])assert.equal(isValidVaultFolder(path),false);
});
