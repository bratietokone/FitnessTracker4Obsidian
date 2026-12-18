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
const {taskDefaults}=load('src/ai-exchange/task-profiles.ts');
const {prepareContext}=load('src/ai-exchange/context.ts');
const {packageDocuments,buildContextPackage}=load('src/ai-exchange/package.ts');
const {parseAiResponse}=load('src/ai-exchange/response.ts');
const {unzipSync}=require('fflate');
const program={format:'fitness-plan',schemaVersion:1,id:'home',version:2,title:'Home',days:[{id:'rest',title:'Rest',kind:'recovery',blocks:[]}]};
const profile={goal:'GOAL_SENTINEL',experience:'',equipment:'',schedule:'',preferences:'',health:'HEALTH_SENTINEL'};
const card={id:'push-ups',title:'Push-ups',aliases:['Press-up'],category:'Strength',primaryMuscles:['Chest'],secondaryMuscles:['Triceps'],equipment:['Bodyweight'],image:'private/path.webp',body:'BODY_SENTINEL'};
const result=(id,programId,date)=>({format:'fitness-result',schemaVersion:1,id,programId,programVersion:1,workoutId:'rest',workoutTitle:'Rest',occurredAt:date,status:'recovery',planSnapshot:program.days[0]});
const input={today:'2026-12-15',profile,exercises:[card],program,results:[result('new','home','2026-12-14T12:00:00Z'),result('old','home','2026-10-01T12:00:00Z'),result('other','other','2026-12-13T12:00:00Z')]};
const fileMap=files=>new Map(files.map(f=>[f.name,f.text]));
test('task profiles select only default sections and never health',()=>{
  const base=['ai-request.md','format-spec.md','example-response.md'];
  for(const task of ['create','update','analyze','library']){
    const selection=taskDefaults(task);
    const context=prepareContext(task,selection,input);
    const files=fileMap(packageDocuments('en',task,context,'CUSTOM_PROMPT'));
    const expected=[...base,...(task==='library'?[]:['ai-context.md']),'exercise-library.md',...(['update','analyze'].includes(task)?['current-program.md','training-results.md']:[])];
    assert.deepEqual([...files.keys()],expected);
    assert.ok([...files.values()].join('\n').includes('CUSTOM_PROMPT'));
    assert.ok(![...files.values()].join('\n').includes('HEALTH_SENTINEL'));
    for(const name of expected)assert.ok(files.get('ai-request.md').includes(name));
    for(const name of ['ai-context.md','exercise-library.md','current-program.md','training-results.md'].filter(n=>!files.has(n)))assert.ok(!files.get('ai-request.md').includes(name));
  }
});
test('all four tasks and locales have examples accepted by the sole v2 parser',()=>{
  for(const lang of ['en','es','ru','zh-CN'])for(const task of ['create','update','analyze','library']){
    const context=prepareContext(task,taskDefaults(task),input);
    const files=fileMap(packageDocuments(lang,task,context,''));
    assert.equal(parseAiResponse(files.get('example-response.md')).task,task);
    assert.ok(files.get('format-spec.md').includes('ft_schema: 2'));
    assert.ok(![...files.values()].join('\n').includes('program_exchange'));
  }
});
test('context honors profile consent, library levels, actual history scope and missing sources',()=>{
  const selection=taskDefaults('update');
  const short=prepareContext('update',selection,input);
  assert.equal(short.library.exercises[0].description,undefined);
  assert.deepEqual(short.library.vocabulary.muscles,['Chest','Triceps']);
  assert.ok(!JSON.stringify(short.library).includes('private/path'));
  const full=prepareContext('update',{...selection,health:true,library:'full',historyProgramId:'home'},input);
  assert.equal(full.profile.health,'HEALTH_SENTINEL');
  assert.equal(full.library.exercises[0].description,'BODY_SENTINEL');
  assert.deepEqual(full.history.records.map(r=>r.id),['new']);
  assert.equal(full.history.from,'2026-11-16');assert.equal(full.history.to,'2026-12-15');
  const omitted=prepareContext('create',{...taskDefaults('create'),profile:false,health:true,library:'none'},input);
  assert.deepEqual(omitted,{});
  assert.equal(taskDefaults('create').health,false);
  assert.throws(()=>prepareContext('update',{...selection,program:false},input),/requires a selected program/);
  assert.throws(()=>prepareContext('create',taskDefaults('create'),{today:input.today}),/unavailable/);
  const empty=prepareContext('analyze',taskDefaults('analyze'),{...input,exercises:[],results:[]});
  assert.deepEqual(empty.library.exercises,[]);assert.deepEqual(empty.history.records,[]);
  assert.throws(()=>prepareContext('create',taskDefaults('create'),{...input,exercises:[card,{...card,id:'PUSH-UPS'}]}),/Duplicate exercise/);
});
test('package is a real ZIP with exactly the assembled document bytes',async()=>{
  const context=prepareContext('update',{...taskDefaults('update'),library:'full'},input);
  const documents=fileMap(packageDocuments('ru','update',context,'Тест'));
  const blob=buildContextPackage('ru','update',context,'Тест');
  const unpacked=unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(Object.keys(unpacked),[...documents.keys()]);
  for(const [name,text] of documents)assert.equal(Buffer.from(unpacked[name]).toString('utf8'),text);
});

test('structured profile package includes current training details and requires per-export health consent',()=>{
  const {emptyProfile}=load('src/domain/profile.ts');
  const current={...emptyProfile(),name:'LOCAL_NAME',birthDate:'1990-12-19',sex:'female',heightCm:171,
    goals:['STRUCTURED_GOAL'],priorityGoal:'STRUCTURED_GOAL',goalDetails:'DETAILS',health:'HEALTH_PRIVATE'};
  for(const language of ['en','es','ru','zh-CN'])for(const health of [false,true]){
    const context=prepareContext('create',{...taskDefaults('create'),profile:true,health,library:'none'},{today:'2026-12-18',profile:current});
    const text=fileMap(packageDocuments(language,'create',context,'')).get('ai-context.md');
    assert.match(text,/STRUCTURED_GOAL/);assert.match(text,/171/);assert.match(text,/35/);
    assert.doesNotMatch(text,/LOCAL_NAME|1990-12-19|undefined/);
    assert.equal(text.includes('HEALTH_PRIVATE'),health);
  }
  const omitted=prepareContext('create',{...taskDefaults('create'),profile:false,health:true,library:'none'},{today:'2026-12-18',profile:current});
  assert.equal(omitted.profile,undefined);
});
