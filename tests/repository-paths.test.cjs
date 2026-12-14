'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');

class TFile { constructor(path){this.path=path;} }
class TFolder { constructor(path){this.path=path;} }
const source=esbuild.buildSync({entryPoints:['src/domain/repository.ts'],bundle:true,write:false,format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
const loaded=new Module('repository-test',module);
loaded.paths=Module._nodeModulePaths(process.cwd());
const original=Module._load;
Module._load=function(request,parent,isMain){
  if(request==='obsidian')return {TFile,TFolder,normalizePath:p=>p,parseYaml:YAML.parse,stringifyYaml:YAML.stringify};
  return original.call(this,request,parent,isMain);
};
try{loaded._compile(source,'repository-test');}finally{Module._load=original;}
const {FitnessRepository}=loaded.exports;

function fixture(configDir='Storage/Config'){
  const calls=[];
  const files=new Map();
  const touch=name=>async()=>{calls.push(name);throw Error('Unexpected vault mutation: '+name);};
  const vault={configDir,getMarkdownFiles:()=>{calls.push('list');return [...files.values()].filter(x=>x instanceof TFile);},
    getAbstractFileByPath:path=>files.get(path)??null,
    read:touch('read'),create:touch('create'),createFolder:touch('createFolder'),
    modify:touch('modify'),process:touch('process')};
  const dirs={programsFolder:'Storage/programs',resultsFolder:'Storage/results',exercisesFolder:'Storage/exercises'};
  const repo=new FitnessRepository({vault,fileManager:{trashFile:touch('trashFile')}},()=>dirs);
  return {repo,dirs,files,calls};
}
const program={format:'fitness-plan',schemaVersion:1,id:'sample',version:2,title:'Sample',
  days:[{id:'day-1',title:'Day',kind:'recovery',blocks:[]}]};
const result={id:'session-fixture'};
test('invalid configured paths prevent reads and writes before any vault operation',async()=>{
  const {repo,dirs,calls}=fixture();
  dirs.programsFolder='Storage';
  dirs.resultsFolder='Storage/Config/results';
  dirs.exercisesFolder='Storage/Config/exercises';
  assert.equal(repo.storageReady(),false);
  await assert.rejects(repo.readPrograms(),/Invalid storage folder/);
  await assert.rejects(repo.readResults(),/Invalid storage folder/);
  await assert.rejects(repo.saveProgram(program),/Invalid storage folder/);
  await assert.rejects(repo.saveResult(result),/Invalid storage folder/);
  await assert.rejects(repo.ensureFolder('Storage/Config/notes'),/Unsafe/);
  assert.throws(()=>repo.exercisePath('fixture'),/Invalid storage folder/);
  assert.deepEqual(calls,[]);
});
test('moved, stale and archived files cannot be overwritten or trashed',async()=>{
  const {repo,files,calls}=fixture();
  for(const path of ['Other/program.md','Storage/programs-old/program.md','Storage/programs/_history/old.md','Storage/Config/program.md']){
    const file=new TFile(path);files.set(path,file);
    await assert.rejects(repo.saveProgram(program,file),/no longer/);
    await assert.rejects(repo.deleteProgram(program,file),/no longer/);
  }
  const stale=new TFile('Storage/programs/program.md');
  files.set(stale.path,new TFile(stale.path));
  await assert.rejects(repo.saveProgram(program,stale),/no longer/);
  const movedResult=new TFile('Other/result.md');files.set(movedResult.path,movedResult);
  await assert.rejects(repo.saveResult(result,movedResult),/no longer/);
  assert.deepEqual(calls,[]);
});
test('valid literal files pass the boundary guard and a later folder change invalidates them',()=>{
  const {repo,files,dirs}=fixture();
  const file=new TFile('Storage/results/session.md');files.set(file.path,file);
  assert.equal(repo.storageReady(),true);
  assert.doesNotThrow(()=>repo.assertFileInFolder(file,'resultsFolder'));
  assert.equal(repo.exercisePath('Push-Ups'),'Storage/exercises/push-ups.md');
  dirs.resultsFolder='Other/results';
  assert.throws(()=>repo.assertFileInFolder(file,'resultsFolder'),/no longer/);
});
