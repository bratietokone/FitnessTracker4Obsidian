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
const {prepareImport,prepareMediaImport,reviewedAttachment,applyImport,ImportApplyError}=load('src/ai-exchange/apply.ts');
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


// The real browser decoder is a separate increment. This fake verifier
// exercises the coordinator boundary without a DOM or private images.
const {zipSync}=require('fflate');
const imageBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const main='attachments/cover.png',step='attachments/step.png';
const fence=String.fromCharCode(96).repeat(3);
const zipResponse=(exercises,files,extra='')=>zipSync({
  'response.md':new TextEncoder().encode('---\nft_type: fitness_exchange\nft_schema: 2\ntask: library\n---\n'+fence+'fitness-exercises\n'+YAML.stringify({exercises})+fence+'\n'+extra),...files
});
const newCard={exercise_id:'media-new',title:'New with images',image:main,description:'## Technique\n\n![Step]('+step+')\n'};
const proposedUpdate={operation:'update',exercise_id:'push',image:main,description:'New technique\n\n![Step]('+step+')'};
function mediaFixture(){
  const f=fixture(),binary=new Map(),verified=[];
  f.repo.exercisePath=id=>f.folders.exercisesFolder+'/'+id+'.md';
  f.app.vault.getFiles=()=>[...binary.keys()];
  f.app.vault.getAbstractFileByPath=path=>[...binary.keys()].find(file=>file.path===path)??null;
  f.app.vault.readBinary=async file=>new Uint8Array(binary.get(file)).buffer;
  f.repo.addExerciseImage=async(_name,data,folder)=>{
    assert.equal(folder,f.folders.exercisesFolder);
    const file={path:folder+'/attachments/image-'+(binary.size+1)+'.png',stat:{size:data.byteLength}};
    binary.set(file,new Uint8Array(data));f.writes.push(file.path);return file;
  };
  const verify=async attachment=>{verified.push(attachment.name);assert.equal(attachment.info.width,3);};
  return {...f,binary,verified,verify};
}
test('media review verifies all attachments without writes, then saves shared bytes before dependent card',async()=>{
  const f=mediaFixture(),zip=zipResponse([newCard],{[main]:imageBytes,[step]:imageBytes});
  const prepared=await prepareMediaImport(f.app,f.repo,zip,f.verify);
  assert.deepEqual(f.writes,[]);
  assert.equal(prepared.exerciseFolder,'Exercises');
  assert.equal(prepared.images.length,2);
  assert.equal(prepared.mediaReferences[0].mainImage,main);
  assert.deepEqual(f.verified.sort(),[main,step].sort());
  const preview=reviewedAttachment(prepared,main);
  preview.bytes.fill(0);prepared.review.exercises[0].proposal.card.title='Changed outside session';
  const done=await applyImport(f.app,f.repo,prepared,{});
  assert.deepEqual(done,{created:['Exercises/media-new.md'],updated:[],attachments:['Exercises/attachments/image-1.png']});
  assert.deepEqual(f.writes,['Exercises/attachments/image-1.png','Exercises/media-new.md']);
  const card=readExerciseMarkdown([...f.files].find(([file])=>file.path==='Exercises/media-new.md')[1]);
  assert.equal(card.title,newCard.title);
  assert.equal(card.image,'[[Exercises/attachments/image-1.png]]');
  assert.equal(card.body,'## Technique\n\n![Step](attachments/image-1.png)\n');
  assert.deepEqual([...f.binary.values()][0],new Uint8Array(imageBytes));
  assert.throws(()=>reviewedAttachment(prepared,main),/no longer valid/);
  await assert.rejects(applyImport(f.app,f.repo,prepared,{}),/no longer valid/);
});
test('decoder rejection or missing verifier prevents review and any write',async()=>{
  const f=mediaFixture(),zip=zipResponse([newCard],{[main]:imageBytes,[step]:imageBytes});
  await assert.rejects(prepareMediaImport(f.app,f.repo,zip,async()=>{throw Error('Decode failed');}),/Decode failed/);
  await assert.rejects(prepareMediaImport(f.app,f.repo,zip),/decoder verification/);
  assert.deepEqual(f.writes,[]);
});
test('stale card, renamed file, destination change or collision rejects media before binary write',async()=>{
  for(const kind of ['card','rename','folder','collision']){
    const f=mediaFixture(),prepared=await prepareMediaImport(f.app,f.repo,zipResponse([newCard],{[main]:imageBytes,[step]:imageBytes}),f.verify);
    if(kind==='card')f.files.set(f.oldFile,f.files.get(f.oldFile).replace('Technique','Changed'));
    if(kind==='rename')f.oldFile.path='Exercises/moved.md';
    if(kind==='folder')f.folders.exercisesFolder='Other';
    if(kind==='collision')f.repo.preflightImportDestinations=()=>{throw Error('Destination collision');};
    await assert.rejects(applyImport(f.app,f.repo,prepared,{}),/changed|storage|collision/i);
    assert.deepEqual(f.writes,[]);
  }
});
test('declining existing-card proposal or declining image-only update does not write attachments',async()=>{
  for(const choose of [false,true]){
    const f=mediaFixture(),prepared=await prepareMediaImport(f.app,f.repo,zipResponse([{operation:'update',exercise_id:'push',image:main}],{[main]:imageBytes}),f.verify);
    const done=await applyImport(f.app,f.repo,prepared,choose?{exercises:new Map([['push',{action:'update'}]])}:{});
    assert.deepEqual(done,{created:[],updated:[]});assert.deepEqual(f.writes,[]);
  }
});
test('accepting description keeps current cover and uses only selected inline media',async()=>{
  const f=mediaFixture();
  f.files.set(f.oldFile,newExerciseMarkdown({...old,image:'[[Exercises/attachments/old.png]]'}));
  const prepared=await prepareMediaImport(f.app,f.repo,zipResponse([proposedUpdate],{[main]:imageBytes,[step]:imageBytes}),f.verify);
  const done=await applyImport(f.app,f.repo,prepared,{exercises:new Map([['push',{action:'update'}]])});
  assert.equal(done.attachments.length,1);
  const card=readExerciseMarkdown(f.files.get(f.oldFile));
  assert.equal(card.image,'[[Exercises/attachments/old.png]]');
  assert.equal(card.body,'New technique\n\n![Step](attachments/image-1.png)');
});
test('explicit cover update reuses identical bytes on later imports',async()=>{
  const f=mediaFixture(),source=zipResponse([{operation:'update',exercise_id:'push',image:main}],{[main]:imageBytes});
  const choices={exercises:new Map([['push',{action:'update'}]]),mainImages:new Map([['push','use']])};
  const first=await applyImport(f.app,f.repo,await prepareMediaImport(f.app,f.repo,source,f.verify),choices);
  const next=await applyImport(f.app,f.repo,await prepareMediaImport(f.app,f.repo,source,f.verify),choices);
  assert.equal(first.attachments.length,1);assert.equal(next.attachments,undefined);
  assert.deepEqual(next.reusedAttachments,first.attachments);assert.deepEqual(next.updated,[]);
  assert.equal(f.binary.size,1);
});
test('partial media write and post-attachment note failure report paths, never roll back',async()=>{
  for(const mode of ['binary','card','stale']){
    const f=mediaFixture();
    const other=Buffer.from(imageBytes);other[other.length-1]^=1;
    const prepared=await prepareMediaImport(f.app,f.repo,zipResponse([newCard],{[main]:imageBytes,[step]:other}),f.verify);
    const add=f.repo.addExerciseImage;
    if(mode==='binary')f.repo.addExerciseImage=async(...args)=>{if(f.binary.size)throw Error('Disk failure');return add(...args);};
    if(mode==='card')f.repo.createExercise=async()=>{throw Error('Card write failure');};
    if(mode==='stale')f.repo.addExerciseImage=async(...args)=>{const file=await add(...args);f.files.set(f.oldFile,f.files.get(f.oldFile).replace('Technique','Changed'));return file;};
    await assert.rejects(applyImport(f.app,f.repo,prepared,{}),error=>{
      assert.ok(error instanceof ImportApplyError);
      assert.equal(error.completed.attachments.length,mode==='binary'?1:2);
      assert.deepEqual(error.completed.created,[]);return true;
    });
    assert.equal(f.binary.size,mode==='binary'?1:2);
    assert.ok(![...f.files.keys()].some(file=>file.path==='Exercises/media-new.md'));
  }
});
