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
  const dirs={programsFolder:'Storage/programs',resultsFolder:'Storage/results',exercisesFolder:'Storage/exercises',reportsFolder:'Storage/reports'};
  const fileManager={trashFile:touch('trashFile')};
  const repo=new FitnessRepository({vault,fileManager},()=>dirs);
  return {repo,dirs,files,calls,vault,fileManager};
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
  await assert.rejects(repo.readExercises(),/Invalid storage folder/);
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

function writableFixture(){
  const env=fixture();
  const {files,vault,dirs}=env;
  const texts=new Map();
  for(const path of ['Storage',dirs.programsFolder,dirs.resultsFolder,dirs.exercisesFolder])
    files.set(path,new TFolder(path));
  const add=(path,text)=>{
    const file=new TFile(path);
    files.set(path,file);texts.set(file,text);return file;
  };
  vault.getAllLoadedFiles=()=>[...files.values()];
  vault.read=async file=>texts.get(file);
  vault.create=async(path,text)=>{
    assert.ok(!files.has(path),'must not overwrite');
    return add(path,text);
  };
  vault.createFolder=async path=>{
    assert.ok(!files.has(path));
    const folder=new TFolder(path);files.set(path,folder);return folder;
  };
  vault.process=async(file,update)=>{
    const next=update(texts.get(file));texts.set(file,next);return next;
  };
  env.fileManager.trashFile=async file=>{files.delete(file.path);texts.delete(file);};
  const putProgram=(path,value=program)=>add(path,'```fitness-plan\n'+JSON.stringify(value)+'\n```\n');
  const session={format:'fitness-result',schemaVersion:1,id:'session-fixture',programId:program.id,
    programVersion:program.version,workoutId:'day-1',workoutTitle:'Day',status:'recovery',
    occurredAt:'2026-11-08T08:00:00+03:00',planSnapshot:program.days[0]};
  const putResult=(path,value=session)=>add(path,'```fitness-result\n'+JSON.stringify(value)+'\n```\n');
  return {...env,texts,putProgram,putResult,session};
}
test('renamed program cannot be duplicated or replaced implicitly',async()=>{
  const {repo,putProgram,files,texts,dirs}=writableFixture();
  const old=putProgram(dirs.programsFolder+'/renamed.md');
  const before=texts.get(old),count=files.size;
  await assert.rejects(repo.saveProgram(program),/Program ID already exists/);
  assert.equal(files.size,count);
  assert.equal(texts.get(old),before);
});
test('ambiguous program and session identities fail closed without modifying files',async()=>{
  const {repo,putProgram,putResult,dirs,session,files,texts}=writableFixture();
  const first=putProgram(dirs.programsFolder+'/first.md');
  putProgram(dirs.programsFolder+'/second.md');
  const old=putResult(dirs.resultsFolder+'/first.md');
  putResult(dirs.resultsFolder+'/copy.md');
  const before=[...texts],count=files.size;
  await assert.rejects(repo.readPrograms(),/Duplicate program ID.*first.md.*second.md/);
  await assert.rejects(repo.saveProgram({...program,version:3},first),/Duplicate program ID/);
  await assert.rejects(repo.readResults(),/Duplicate session ID/);
  await assert.rejects(repo.saveResult(session,old),/Duplicate session ID/);
  assert.equal(files.size,count);
  assert.deepEqual([...texts],before);
});
test('renamed result cannot be recreated with the same ID on another date',async()=>{
  const {repo,putResult,dirs,session,files}=writableFixture();
  putResult(dirs.resultsFolder+'/renamed.md');
  const count=files.size;
  await assert.rejects(repo.saveResult({...session,occurredAt:'2026-11-09T08:00:00+03:00'}),/Session ID already exists/);
  assert.equal(files.size,count);
});
test('portable filename collision is rejected, including a non-program note and a folder',async()=>{
  const {repo,putProgram,files,dirs}=writableFixture();
  putProgram(dirs.programsFolder+'/renamed.md',{...program,id:'sample_id'});
  await assert.rejects(repo.saveProgram({...program,id:'sample-id'}),/filename collision/);
  const note=new TFile(dirs.programsFolder+'/OTHER.md');
  files.set(note.path,note);
  await assert.rejects(repo.saveProgram({...program,id:'other'}),/File path already exists/);
  const folder=new TFolder(dirs.programsFolder+'/FOLDER.md');
  files.set(folder.path,folder);
  await assert.rejects(repo.saveProgram({...program,id:'folder'}),/File path already exists/);
  assert.equal(files.get(note.path),note);
  assert.equal(files.get(folder.path),folder);
});
test('archived versions do not block unique active program creation',async()=>{
  const {repo,putProgram,dirs}=writableFixture();
  putProgram(dirs.programsFolder+'/_history/old.md');
  const saved=await repo.saveProgram(program);
  assert.equal(saved.path,dirs.programsFolder+'/sample.md');
  assert.equal((await repo.readPrograms()).length,1);
});

test('program update archives exact original Markdown before replacing the plan',async()=>{
  const {repo,putProgram,putResult,dirs,texts,files}=writableFixture();
  const file=putProgram(dirs.programsFolder+'/sample.md');
  texts.set(file,texts.get(file)+'\nManual note\n');
  const before=texts.get(file);
  const result=putResult(dirs.resultsFolder+'/history.md');
  const originalResult=texts.get(result);
  const next={...program,version:3,title:'Revised'};
  assert.equal(await repo.saveProgram(next,file,program),file);
  const backups=[...files.values()].filter(f=>f instanceof TFile&&f.path.startsWith(dirs.programsFolder+'/_history/'));
  assert.equal(backups.length,1);
  assert.equal(texts.get(backups[0]),before);
  assert.deepEqual((await repo.readPrograms())[0].program,next);
  assert.equal(texts.get(result),originalResult);
});
test('archive failure prevents any write to the active program',async()=>{
  const {repo,putProgram,dirs,texts,vault}=writableFixture();
  const file=putProgram(dirs.programsFolder+'/sample.md');
  const before=texts.get(file);
  vault.create=async()=>{throw Error('archive unavailable');};
  vault.process=async()=>{assert.fail('must not attempt active write');};
  await assert.rejects(repo.saveProgram({...program,version:3},file,program),/archive unavailable/);
  assert.equal(texts.get(file),before);
});
test('failed active write leaves a complete recovery copy',async()=>{
  const {repo,putProgram,dirs,texts,files,vault}=writableFixture();
  const file=putProgram(dirs.programsFolder+'/sample.md');
  const before=texts.get(file);
  vault.process=async()=>{throw Error('write unavailable');};
  await assert.rejects(repo.saveProgram({...program,version:3},file,program),/backup retained.*write unavailable/);
  const backups=[...files.values()].filter(f=>f instanceof TFile&&f.path.startsWith(dirs.programsFolder+'/_history/'));
  assert.equal(backups.length,1);
  assert.equal(texts.get(backups[0]),before);
  assert.equal(texts.get(file),before);
});
test('concurrent note edit between backup and process is not overwritten or rolled back',async()=>{
  const {repo,putProgram,dirs,texts,files,vault}=writableFixture();
  const file=putProgram(dirs.programsFolder+'/sample.md');
  const before=texts.get(file),concurrent=before+'\nConcurrent note\n';
  const process=vault.process;
  vault.process=async(target,update)=>{texts.set(target,concurrent);return process(target,update);};
  await assert.rejects(repo.saveProgram({...program,version:3},file,program),/changed during archival/);
  assert.equal(texts.get(file),concurrent);
  const backups=[...files.values()].filter(f=>f instanceof TFile&&f.path.startsWith(dirs.programsFolder+'/_history/'));
  assert.equal(backups.length,1);
  assert.equal(texts.get(backups[0]),before);
});
test('stale program editor or import preview cannot overwrite changed plan of the same version',async()=>{
  const {repo,putProgram,dirs,texts,files}=writableFixture();
  const file=putProgram(dirs.programsFolder+'/sample.md',{...program,title:'Edited externally'});
  const before=texts.get(file),count=files.size;
  await assert.rejects(repo.saveProgram({...program,version:3},file,program),/changed since it was opened/);
  assert.equal(texts.get(file),before);
  assert.equal(files.size,count);
});
test('deleting a program keeps all results and archived plan versions unchanged',async()=>{
  const {repo,putProgram,putResult,dirs,texts,files,session}=writableFixture();
  const file=putProgram(dirs.programsFolder+'/sample.md');
  const archive=putProgram(dirs.programsFolder+'/_history/previous.md',{...program,version:1});
  const old=putResult(dirs.resultsFolder+'/history.md');
  const other=putResult(dirs.resultsFolder+'/other.md',{...session,id:'different-session',programId:'other-program'});
  const unchanged=[archive,old,other].map(f=>[f,texts.get(f)]);
  await repo.deleteProgram(program,file);
  assert.equal(files.has(file.path),false);
  assert.deepEqual(await repo.readPrograms(),[]);
  assert.equal((await repo.readResults()).length,2);
  for(const [f,text] of unchanged){
    assert.equal(files.get(f.path),f);
    assert.equal(texts.get(f),text);
  }
});

test('invalid new result is rejected before creating any file',async()=>{
  const {repo,dirs,session,files,texts}=writableFixture();
  const count=files.size;
  await assert.rejects(repo.saveResult({...session,measured:[{exerciseId:'push',reps:'8'}]}),/Invalid workout result/);
  await assert.rejects(repo.saveResult({...session,occurredAt:'bad-date'}),/Invalid workout result/);
  assert.equal(files.size,count);
  assert.equal(texts.size,0);
});
test('result chronology uses actual instants across UTC offsets and leaves invalid notes untouched',async()=>{
  const {repo,putResult,dirs,session,texts}=writableFixture();
  putResult(dirs.resultsFolder+'/earlier.md',{...session,id:'earlier',occurredAt:'2026-11-08T10:00:00+03:00'});
  putResult(dirs.resultsFolder+'/later.md',{...session,id:'later',occurredAt:'2026-11-08T08:00:00Z'});
  const invalid=putResult(dirs.resultsFolder+'/invalid.md',{...session,id:'invalid',measured:[{exerciseId:'push',reps:'8'}]});
  const before=texts.get(invalid);
  assert.deepEqual((await repo.readResults()).map(entry=>entry.result.id),['later','earlier']);
  assert.equal(texts.get(invalid),before);
});

test('exercise cards discover legacy notes and renamed files by metadata, without altering Markdown',async()=>{
  const {repo,dirs,files,vault}=writableFixture();
  const original='---\ntype: fitness-exercise\nexercise_id: push-ups\ntitle: Push-ups\ncustom: keep\n---\n\n# Instructions\n![[image.webp]]\n';
  const file=await vault.create(dirs.exercisesFolder+'/renamed.md',original);
  await vault.create(dirs.exercisesFolder+'/other.md','# Ordinary note');
  await vault.create(dirs.exercisesFolder+'-other/foreign.md',original);
  const cards=await repo.readExercises();
  assert.equal(cards.length,1);
  assert.equal(cards[0].file,file);
  assert.deepEqual(cards[0].exercise,{id:'push-ups',title:'Push-ups',aliases:[],category:undefined,primaryMuscles:[],secondaryMuscles:[],equipment:[],image:undefined,body:'\n# Instructions\n![[image.webp]]\n'});
  assert.equal((await repo.findExercise('Push-Ups')).file,file);
  assert.equal(await vault.read(file),original);
  await assert.rejects(repo.createExercise(cards[0].exercise),/already exists/);
  const duplicate=await vault.create(dirs.exercisesFolder+'/duplicate.md',original.replace('push-ups','PUSH-UPS'));
  await assert.rejects(repo.readExercises(),/Duplicate exercise ID/);
  files.delete(duplicate.path);
  assert.equal((await repo.readExercises()).length,1);
});

test('new exercise cards support free-form multilingual properties and Markdown, refusing collisions',async()=>{
  const {repo,dirs,vault}=writableFixture();
  const card={id:'custom-exercise',title:'Тяга гантели',aliases:['Row','Тяга'],category:'Моя категория',primaryMuscles:['Спина'],secondaryMuscles:['Бицепсы'],equipment:['Гантели','Скамья'],image:'[[Fitness/exercises/attachments/row.webp]]',body:'\n## Описание\n\nТехника.\n\n![[row.gif]]\n'};
  const file=await repo.createExercise(card);
  assert.equal(file.path,dirs.exercisesFolder+'/custom-exercise.md');
  assert.match(await vault.read(file),/schema_version: 1/);
  assert.deepEqual((await repo.findExercise(card.id)).exercise,card);
  const minimal={id:'minimal',title:'Only title',aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],body:''};
  await repo.createExercise(minimal);
  assert.equal((await repo.findExercise('minimal')).exercise.title,'Only title');
  await vault.create(dirs.exercisesFolder+'/occupied.md','# Unrelated user note');
  await assert.rejects(repo.createExercise({...minimal,id:'occupied'}),/already exists/);
  assert.equal(await vault.read(await Promise.resolve(vault.getAbstractFileByPath(dirs.exercisesFolder+'/occupied.md'))),'# Unrelated user note');
  await assert.rejects(repo.createExercise({...minimal,id:'../unsafe'}),/Invalid exercise identifier/);
  await assert.rejects(repo.createExercise({...minimal,id:'blank',title:' '}),/Missing exercise title/);
  const invalid=await vault.create(dirs.exercisesFolder+'/unsupported.md','---\ntype: fitness-exercise\nschema_version: 2\nexercise_id: future\ntitle: Future\n---\n');
  await assert.rejects(repo.readExercises(),/Unsupported exercise schema/);
  assert.match(await vault.read(invalid),/schema_version: 2/);
});

test('exercise update preserves identity, unknown properties and exact unchanged body; stale edits fail',async()=>{
  const {repo,dirs,vault,texts}=writableFixture();
  const original='---\ntype: fitness-exercise\nexercise_id: stable\ntitle: Before\ncustom: { nested: [1, 2] } # keep comment\n---\n\n# User heading\n\n![[image.gif]]\n';
  const file=await vault.create(dirs.exercisesFolder+'/renamed.md',original);
  const {exercise}=await repo.findExercise('stable');
  await repo.updateExercise({...exercise,title:'After',aliases:['New alias'],image:''},file,original);
  const next=await vault.read(file);
  assert.match(next,/keep comment/);
  assert.deepEqual(YAML.parse(next.split('---')[1]).custom,{nested:[1,2]});
  assert.equal((await repo.findExercise('stable')).exercise.body,exercise.body);
  assert.equal((await repo.findExercise('stable')).exercise.image,'');
  assert.equal(file.path,dirs.exercisesFolder+'/renamed.md');
  await assert.rejects(repo.updateExercise({...exercise,title:'Stale'},file,original),/changed since/);
  await assert.rejects(repo.updateExercise({...exercise,id:'different'},file,next),/ID mismatch/);
  assert.equal(texts.get(file),next);
});
test('exercise deletion checks current programs, history confirmation, measurements and stale content',async()=>{
  const {repo,dirs,vault,files,putProgram,putResult,session,texts}=writableFixture();
  const original='---\ntype: fitness-exercise\nexercise_id: stable\ntitle: Card\n---\n';
  const file=await vault.create(dirs.exercisesFolder+'/card.md',original);
  const workout={id:'day-1',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:[{id:'item',name:'Card',exerciseId:'STABLE'}]}]};
  const p=putProgram(dirs.programsFolder+'/uses.md',{...program,days:[workout]});
  await assert.rejects(repo.deleteExercise('stable',file,original,true),/still used/);
  files.delete(p.path);
  const r=putResult(dirs.resultsFolder+'/history.md',{...session,status:'done',planSnapshot:workout});
  assert.deepEqual(await repo.exerciseDeletionStatus('stable'),{programs:0,history:1,measurements:0});
  await assert.rejects(repo.deleteExercise('stable',file,original),/requires confirmation/);
  const m=putResult(dirs.resultsFolder+'/measure.md',{...session,id:'measured',measured:[{exerciseId:'stable',reps:5}]});
  await assert.rejects(repo.deleteExercise('stable',file,original,true),/still used/);
  files.delete(m.path);
  const invalid=await vault.create(dirs.resultsFolder+'/broken.md','```fitness-result\nbroken');
  await assert.rejects(repo.deleteExercise('stable',file,original,true),/Cannot verify result/);
  files.delete(invalid.path);
  texts.set(file,original+'Changed');
  await assert.rejects(repo.deleteExercise('stable',file,original,true),/changed since/);
  const attachment=await vault.create(dirs.exercisesFolder+'/image.gif','attachment');
  await repo.deleteExercise('stable',file,original+'Changed',true);
  assert.equal(files.has(file.path),false);
  assert.equal(files.has(r.path),true);
  assert.equal(files.has(attachment.path),true);
});

test('AI reports are independent Markdown notes with locally assigned identity and preserved body',async()=>{
  const {repo,dirs,files,vault}=writableFixture();
  const report={title:'../Отчёт: тренировки\n---',body:'## Анализ\n\nТекст отчёта.\n\n- Рекомендации\n'};
  const one=await repo.saveAiReport(report,'analyze',dirs.reportsFolder);
  const two=await repo.saveAiReport(report,'analyze',dirs.reportsFolder);
  assert.notEqual(one.path,two.path);
  assert.match(one.path,/^Storage\/reports\/\d{4}-\d{2}-\d{2}-report-[a-zA-Z0-9-]+\.md$/);
  const source=await vault.read(one);
  const match=/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(source);
  const metadata=YAML.parse(match[1]);
  assert.equal(metadata.type,'fitness-ai-report');assert.equal(metadata.schema_version,1);
  assert.equal(metadata.title,report.title);assert.equal(metadata.task,'analyze');
  assert.ok(Number.isFinite(Date.parse(metadata.created_at)));
  assert.equal(match[2],report.body);
  assert.ok(files.has(one.path));assert.ok(files.has(two.path));
  assert.deepEqual(await repo.readPrograms(),[]);assert.deepEqual(await repo.readResults(),[]);assert.deepEqual(await repo.readExercises(),[]);
});
test('report storage rejects unsafe and overlapping paths without disabling other storage',async()=>{
  for(const path of ['../outside','Storage/Config/private','Storage/programs','storage/RESULTS/nested','Storage/exercises/attachments','Storage']){
    const {repo,dirs,calls}=fixture();
    dirs.reportsFolder=path;
    assert.equal(repo.storageReady(),true);
    await assert.rejects(repo.saveAiReport({title:'Report',body:'Body'},'analyze',path),/Invalid storage folder|separate/);
    assert.deepEqual(calls,[]);
  }
});
test('report storage rejects invalid text and changes of destination before writing',async()=>{
  const {repo,dirs,files,vault}=writableFixture();
  const count=files.size;
  await assert.rejects(repo.saveAiReport({title:'',body:'Body'},'analyze',dirs.reportsFolder),/Invalid report/);
  await assert.rejects(repo.saveAiReport({title:'Report',body:'Body'},'analyze','Other/reports'),/folder changed/);
  assert.equal(files.size,count);
  const createFolder=vault.createFolder;
  vault.createFolder=async path=>{
    const folder=await createFolder(path);
    dirs.reportsFolder='Other/reports';
    return folder;
  };
  await assert.rejects(repo.saveAiReport({title:'Report',body:'Body'},'analyze','Storage/reports'),/folder changed/);
  assert.ok([...files.values()].every(file=>file instanceof TFolder));
});
