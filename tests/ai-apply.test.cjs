'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');
function load(path){
  const code=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const m=new Module(path,module);m.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};return original.call(this,request,parent,isMain);};
  try{m._compile(code,path);return m.exports;}finally{Module._load=original;}
}
const {prepareImport,applyImport,ImportApplyError}=load('src/ai-exchange/apply.ts');
const {newExerciseMarkdown,readExerciseMarkdown}=load('src/domain/exercise.ts');
const {updateExerciseMarkdown}=load('src/domain/exercise-update.ts');
const {programToMarkdown,loadProgramMarkdown}=load('src/domain/markdown.ts');
const card=(id,title)=>({id,title,aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],body:'Technique'});
const old=card('push','Push'),added=card('squat','Squat');
const plan=(refs,version=1)=>({format:'fitness-plan',schemaVersion:1,id:'home',version,title:'Home',days:[{id:'day',title:'Day',blocks:[{id:'main',title:'Main',required:true,exercises:refs.map((c,i)=>({id:'item-'+i,name:c.title,exerciseId:c.id}))}]}]});
const response={schema:2,task:'update',program:plan([old,added],2),exercises:[{operation:'create',card:added},{operation:'update',id:'push',changes:{body:'New technique'}}]};
function fixture(){
  const files=new Map(),writes=[],folders={exercisesFolder:'Exercises',programsFolder:'Programs',reportsFolder:'Reports'};
  const put=(path,text)=>{const file={path};files.set(file,text);return file;};
  const oldFile=put('Exercises/push.md',newExerciseMarkdown(old).replace('title: Push','title: Push\ncustom: preserve'));
  const programFile=put('Programs/home.md',programToMarkdown(plan([old])));
  const history=put('Results/history.md','Historical snapshot');
  const app={vault:{read:async file=>files.get(file)}};
  const repo={
    getFolder:key=>folders[key],
    getReportFolder:()=>{if(!folders.reportsFolder)throw Error('Invalid report folder');return folders.reportsFolder;},
    saveAiReport:async(report,task,expected)=>{
      assert.equal(folders.reportsFolder,expected);
      const f=put(expected+'/report.md',YAML.stringify({report,task}));writes.push(f.path);return f;
    },
    assertFileInFolder:(file,key)=>assert.ok(files.has(file)&&file.path.startsWith(folders[key]+'/')),
    readExercises:async()=>[...files].filter(([f])=>f.path.startsWith(folders.exercisesFolder+'/')).map(([file,text])=>({file,exercise:readExerciseMarkdown(text)})),
    readPrograms:async()=>[...files].filter(([f])=>f.path.startsWith(folders.programsFolder+'/')&&!f.path.includes('/_history/')).map(([file,text])=>({file,program:loadProgramMarkdown(text)})),
    preflightImportDestinations:(ids,id)=>{for(const path of [...ids.map(x=>'Exercises/'+x+'.md'),...(id?['Programs/'+id+'.md']:[])])if([...files.keys()].some(f=>f.path===path))throw Error('Destination collision');},
    createExercise:async c=>{const f=put('Exercises/'+c.id+'.md',newExerciseMarkdown(c));writes.push(f.path);return f;},
    updateExercise:async(c,f,expected)=>{assert.equal(files.get(f),expected);files.set(f,updateExerciseMarkdown(expected,c));writes.push(f.path);return f;},
    saveProgram:async(p,f,previous,expected)=>{assert.equal(files.get(f),expected);assert.deepEqual(loadProgramMarkdown(expected),previous);put('Programs/_history/home.md',expected);files.set(f,programToMarkdown(p));writes.push(f.path);return f;}
  };
  return {app,repo,files,writes,folders,oldFile,programFile,history};
}
const choices={program:{action:'replace'},exercises:new Map([['push',{action:'update'}]])};
test('confirmed multi-file import saves cards before program and preserves unknown properties and history',async()=>{
  const f=fixture(),before=f.files.get(f.programFile);
  const prepared=await prepareImport(f.app,f.repo,response);
  assert.deepEqual(f.writes,[]);
  const done=await applyImport(f.app,f.repo,prepared,choices);
  assert.deepEqual(done,{created:['Exercises/squat.md'],updated:['Exercises/push.md'],program:'Programs/home.md'});
  assert.deepEqual(f.writes,['Exercises/squat.md','Exercises/push.md','Programs/home.md']);
  assert.match(f.files.get(f.oldFile),/custom: preserve/);
  assert.match(f.files.get(f.oldFile),/New technique/);
  assert.equal(f.files.get(f.history),'Historical snapshot');
  assert.equal([...f.files].find(([file])=>file.path.includes('_history'))[1],before);
  await assert.rejects(applyImport(f.app,f.repo,prepared,choices),/no longer valid/);
});
test('stale raw Markdown or folder selection blocks all writes and consumes review',async()=>{
  for(const kind of ['exercise','program','folder','program-folder']){
    const f=fixture(),prepared=await prepareImport(f.app,f.repo,response);
    if(kind==='folder'||kind==='program-folder'){
      f.folders[kind==='folder'?'exercisesFolder':'programsFolder']='Other';
      const forbidden=async()=>{throw Error('Unexpected read after folder change');};
      f.repo.readExercises=forbidden;f.repo.readPrograms=forbidden;
    }else {const file=kind==='exercise'?f.oldFile:f.programFile;f.files.set(file,f.files.get(file).replace('---\n','---\nother: changed\n'));}
    await assert.rejects(applyImport(f.app,f.repo,prepared,choices),/changed|storage/i);
    assert.deepEqual(f.writes,[]);
    await assert.rejects(applyImport(f.app,f.repo,prepared,choices),/no longer valid/);
  }
});
test('preflight collision prevents even unrelated exercise writes',async()=>{
  const f=fixture(),prepared=await prepareImport(f.app,f.repo,response);
  f.repo.preflightImportDestinations=()=>{throw Error('Destination collision');};
  await assert.rejects(applyImport(f.app,f.repo,prepared,choices),/Destination collision/);
  assert.deepEqual(f.writes,[]);
});
test('partial failure retains completed paths and never writes program or rolls back',async()=>{
  const f=fixture(),before=f.files.get(f.programFile),prepared=await prepareImport(f.app,f.repo,response);
  f.repo.updateExercise=async()=>{throw Error('Disk failure');};
  await assert.rejects(applyImport(f.app,f.repo,prepared,choices),error=>{
    assert.ok(error instanceof ImportApplyError);
    assert.deepEqual(error.completed,{created:['Exercises/squat.md'],updated:[]});
    return true;
  });
  assert.equal(f.files.get(f.programFile),before);
  assert.deepEqual(f.writes,['Exercises/squat.md']);
  assert.ok([...f.files.keys()].some(file=>file.path==='Exercises/squat.md'));
});

const report={title:'Review',body:'## Results\n\nReport body\n'};
const analysis={schema:2,task:'analyze',exercises:[],report};
test('report-only import is read-only until explicit selection and writes only the report',async()=>{
  for(const saveReport of [false,true]){
    const f=fixture();
    f.repo.readExercises=f.repo.readPrograms=async()=>{throw Error('Unnecessary read');};
    f.repo.preflightImportDestinations=()=>{throw Error('Unnecessary preflight');};
    const prepared=await prepareImport(f.app,f.repo,analysis);
    assert.equal(prepared.reportFolder,'Reports');
    assert.deepEqual(f.writes,[]);
    const done=await applyImport(f.app,f.repo,prepared,{saveReport});
    assert.deepEqual(done,saveReport?{created:[],updated:[],report:'Reports/report.md'}:{created:[],updated:[]});
    assert.deepEqual(f.writes,saveReport?['Reports/report.md']:[]);
    if(saveReport)assert.deepEqual(YAML.parse([...f.files].find(([file])=>file.path===done.report)[1]),{report,task:'analyze'});
    await assert.rejects(applyImport(f.app,f.repo,prepared,{saveReport:true}),/no longer valid/);
  }
});
test('optional report is saved last after cards and program, preserving history',async()=>{
  const f=fixture(),prepared=await prepareImport(f.app,f.repo,{...response,report});
  const done=await applyImport(f.app,f.repo,prepared,{...choices,saveReport:true});
  assert.deepEqual(done,{created:['Exercises/squat.md'],updated:['Exercises/push.md'],program:'Programs/home.md',report:'Reports/report.md'});
  assert.deepEqual(f.writes,['Exercises/squat.md','Exercises/push.md','Programs/home.md','Reports/report.md']);
  assert.equal(f.files.get(f.history),'Historical snapshot');
});
test('invalid or changed report folder blocks selected report before any writes but not unselected report',async()=>{
  for(const invalidAtReview of [false,true])for(const saveReport of [false,true]){
    const f=fixture();
    if(invalidAtReview)f.folders.reportsFolder='';
    const prepared=await prepareImport(f.app,f.repo,{...response,report});
    f.folders.reportsFolder='OtherReports';
    if(saveReport){
      await assert.rejects(applyImport(f.app,f.repo,prepared,{...choices,saveReport}),/storage.*(unavailable|changed)/i);
      assert.deepEqual(f.writes,[]);
    }else{
      const done=await applyImport(f.app,f.repo,prepared,{...choices,saveReport});
      assert.equal(done.report,undefined);
      assert.deepEqual(f.writes,['Exercises/squat.md','Exercises/push.md','Programs/home.md']);
    }
  }
});
test('report failure after program import reports all completed files without rollback',async()=>{
  const f=fixture(),prepared=await prepareImport(f.app,f.repo,{...response,report});
  f.repo.saveAiReport=async()=>{throw Error('Report disk failure');};
  await assert.rejects(applyImport(f.app,f.repo,prepared,{...choices,saveReport:true}),error=>{
    assert.ok(error instanceof ImportApplyError);
    assert.deepEqual(error.completed,{created:['Exercises/squat.md'],updated:['Exercises/push.md'],program:'Programs/home.md'});
    assert.match(error.message,/Report disk failure/);
    return true;
  });
  assert.equal(f.files.get(f.history),'Historical snapshot');
  assert.deepEqual(f.writes,['Exercises/squat.md','Exercises/push.md','Programs/home.md']);
  await assert.rejects(applyImport(f.app,f.repo,prepared,{...choices,saveReport:true}),/no longer valid/);
});
test('report folder change during another write prevents report save and reports partial import',async()=>{
  const f=fixture(),prepared=await prepareImport(f.app,f.repo,{...response,report});
  const save=f.repo.saveProgram;
  f.repo.saveProgram=async(...args)=>{const file=await save(...args);f.folders.reportsFolder='OtherReports';return file;};
  await assert.rejects(applyImport(f.app,f.repo,prepared,{...choices,saveReport:true}),error=>{
    assert.ok(error instanceof ImportApplyError);
    assert.equal(error.completed.program,'Programs/home.md');
    assert.match(error.message,/Report storage folder changed/);
    return true;
  });
  assert.deepEqual(f.writes,['Exercises/squat.md','Exercises/push.md','Programs/home.md']);
});
