'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');

function loadTypescript(path){
  const compiled=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,
    format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const loaded=new Module(path,module);
  loaded.filename=path;loaded.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){
    if(request==='obsidian')return {parseYaml:YAML.parse,stringifyYaml:YAML.stringify};
    return original.call(this,request,parent,isMain);
  };
  try {loaded._compile(compiled,path);return loaded.exports;}
  finally {Module._load=original;}
}
const {loadProgramMarkdown,programToMarkdown,resultToMarkdown,loadResultMarkdown,updateResultMarkdown}
  =loadTypescript('src/domain/markdown.ts');

const program={format:'fitness-plan',schemaVersion:1,id:'home-8-days',version:1,
  title:'Домашняя программа',days:[
    {id:'day-1',title:'Верх',kind:'strength',workday:true,blocks:[{
      id:'main',title:'Основной',required:true,exercises:[{
        id:'push-1',exerciseId:'push-ups',name:'Отжимания',sets:2,reps:'4–8',
        target:{type:'reps',sets_min:2,sets_max:2,reps_min:4,reps_max:8}
      }]
    }]},
    {id:'day-2',title:'Кардио',kind:'cardio',blocks:[{
      id:'treadmill',title:'Дорожка',required:true,exercises:[{
        id:'walk-1',exerciseId:'treadmill-walk',name:'Ходьба',durationMinutes:20,
        target:{type:'cardio',minutes_min:15,minutes_max:20,speed_kmh_min:5,speed_kmh_max:5,
          incline_deg_options:[8,10]}
      }]
    }]},
    {id:'day-3',title:'Восстановление',kind:'recovery',blocks:[]}
  ]};

const {parseAiResponse,MAX_RESPONSE_BYTES}=loadTypescript('src/ai-exchange/response.ts');
const {prepareContext}=loadTypescript('src/ai-exchange/context.ts');
const {buildContextPackage}=loadTypescript('src/ai-exchange/package.ts');
const {taskDefaults}=loadTypescript('src/ai-exchange/task-profiles.ts');
const {reviewResponse}=loadTypescript('src/ai-exchange/review.ts');
const fence=String.fromCharCode(96).repeat(3);
const responseHeader='---\nft_type: fitness_exchange\nft_schema: 2\ntask: create\n---\n';
function responseFor(p){
  const workouts=p.days.map(day=>({workout_id:day.id,name:day.title,kind:day.kind,workday:day.workday,notes:day.notes,
    blocks:day.blocks.map(block=>({id:block.id,name:block.title,required:block.required,exercises:block.exercises.map(ex=>({
      item_id:ex.id,exercise_id:ex.exerciseId||ex.id,name:ex.name,target:ex.target
    }))}))}));
  return responseHeader+fence+'fitness-plan\n'+YAML.stringify({program_id:p.id,version:p.version,name:p.title,description:p.description,workouts}).trimEnd()+'\n'+fence+'\n';
}
const importProgram=source=>parseAiResponse(source).program;
test('v2 YAML AI response imports with cardio degrees preserved',()=>{
  const exported=responseFor(program);
  assert.match(exported,/ft_type: fitness_exchange/);
  const restored=importProgram(exported);
  assert.equal(restored.id,program.id);
  assert.equal(restored.days[0].workday,true);
  assert.equal(restored.days[2].kind,'recovery');
  assert.deepEqual(restored.days[1].blocks[0].exercises[0].target.incline_deg_options,[8,10]);
  assert.equal(restored.days[1].blocks[0].exercises[0].target.speed_kmh_min,5);
  const exportedAgain=responseFor(restored);
  const second=importProgram(exportedAgain);
  assert.deepEqual(second.days[1].blocks[0].exercises[0].target.incline_deg_options,[8,10]);
});
test('native Markdown roundtrip retains plan snapshot',()=>{
  assert.deepEqual(loadProgramMarkdown(programToMarkdown(program)),program);
});
test('malformed exchange is rejected instead of silently rewritten',()=>{
  const valid=responseFor(program);
  assert.throws(()=>importProgram(valid.replace('item_id: push-1','item_id: ../unsafe')));
  assert.throws(()=>importProgram(valid.replace('ft_schema: 2','ft_schema: 999')));
  assert.throws(()=>importProgram(valid+'\n```fitness-plan\nworkouts: []\n```\n'));
});
test('session result survives Markdown serialization',()=>{
  const result={format:'fitness-result',schemaVersion:1,id:'session-abc',
    programId:'home-8-days',programVersion:1,workoutId:'day-1',
    workoutTitle:'Верх',occurredAt:'2026-11-08T08:00:00+03:00',
    status:'partial',deviationType:'partial',reason:'time',comment:'One set only',
    planSnapshot:program.days[0]};
  assert.deepEqual(loadResultMarkdown(resultToMarkdown(result)),result);
});

const {createSessionResult,withSessionOutcome}=loadTypescript('src/domain/session.ts');
const originalSession={
  format:'fitness-result',schemaVersion:1,id:'session-history',programId:program.id,programVersion:1,
  workoutId:'day-1',workoutTitle:program.days[0].title,occurredAt:'2026-11-08T08:00:00+03:00',
  status:'partial',deviationType:'partial',reason:'time',comment:'Original comment',
  planSnapshot:program.days[0],measured:[{exerciseId:'push-1',reps:5}]
};
test('updating an outcome preserves the frozen plan, identity and measured values',()=>{
  const edited=withSessionOutcome(originalSession,{status:'done'});
  const expected={...originalSession,status:'done'};
  delete expected.deviationType;delete expected.reason;delete expected.comment;
  assert.deepEqual(edited,expected);
  assert.equal(originalSession.status,'partial');
  const next=structuredClone(program);next.version=2;next.days[0].title='Revised workout';
  const separate=createSessionResult(next,next.days[0],{status:'done'});
  assert.equal(separate.programVersion,2);
  assert.equal(separate.planSnapshot.title,'Revised workout');
  assert.equal(separate.measured,undefined);
  assert.notEqual(separate.id,originalSession.id);
  next.days[0].title='Later edit';
  assert.equal(separate.planSnapshot.title,'Revised workout');
});
test('editing a result preserves manual notes, custom YAML and measured data',()=>{
  const text=resultToMarkdown(originalSession)
    .replace('status: partial','custom_tag: "keep me"\n# private annotation\nstatus: partial')
    .replace('Original comment\n\n','Original comment\n\n## Manual note\nKeep this text.\n\n')
    +'\n## Trailing note\nKeep this too.\n';
  const updated=updateResultMarkdown(text,originalSession.id,{status:'modified',reason:'equipment',comment:'Changed comment'});
  const saved=loadResultMarkdown(updated);
  assert.deepEqual(saved,withSessionOutcome(originalSession,{status:'modified',reason:'equipment',comment:'Changed comment'}));
  assert.match(updated,/custom_tag: "keep me"\n# private annotation/);
  assert.match(updated,/## Manual note\nKeep this text\./);
  assert.match(updated,/## Trailing note\nKeep this too\./);
  assert.match(updated,/^status: modified$/m);
  assert.match(updated,/^reason: "equipment"$/m);
});
test('unedited generated comment is synchronized, including CRLF files',()=>{
  const text=resultToMarkdown(originalSession).replace(/\n/g,'\r\n');
  const updated=updateResultMarkdown(text,originalSession.id,{status:'done'});
  assert.ok(!updated.includes('Original comment'));
  assert.ok(!/(?<!\r)\n/.test(updated));
  assert.deepEqual(loadResultMarkdown(updated),withSessionOutcome(originalSession,{status:'done'}));
});
test('result update fails closed on identity mismatch, ambiguous fences or unsafe YAML',()=>{
  const text=resultToMarkdown(originalSession);
  assert.throws(()=>updateResultMarkdown(text,'wrong-id',{status:'done'}),/Session ID mismatch/);
  assert.throws(()=>updateResultMarkdown(text+text,originalSession.id,{status:'done'}),/fitness-result block/);
  assert.throws(()=>updateResultMarkdown(text.replace('status: partial','status: >-\n  partial'),originalSession.id,{status:'done'}),/multiline/);
});

test('exchange refuses invalid versions and malformed nested lists instead of discarding data',()=>{
  const valid=responseFor(program);
  for(const version of ['0','-1','1.5']){
    assert.throws(()=>importProgram(valid.replace(/^version: 1$/m,'version: '+version)),/version/);
  }
  const header=valid.slice(0,valid.indexOf('```fitness-plan'));
  const exchange=(workouts)=>header+'```fitness-plan\n'+YAML.stringify({program_id:program.id,version:1,name:program.title,workouts}).trimEnd()+'\n```\n';
  const day={workout_id:'day-1',name:'Day',kind:'strength'};
  const block={id:'main',name:'Main',required:true};
  for(const blocks of [undefined,null,{},'incorrect']){
    assert.throws(()=>importProgram(exchange([{...day,blocks}])),/Invalid list: blocks/);
  }
  for(const exercises of [undefined,null,{},'incorrect']){
    assert.throws(()=>importProgram(exchange([{...day,blocks:[{...block,exercises}]}])),/Invalid list: exercises/);
  }
});
test('exchange rejects reversed ranges and retains max-only prescriptions',()=>{
  const changed=structuredClone(program);
  const ex=changed.days[0].blocks[0].exercises[0];
  ex.target={type:'reps',sets_max:2,reps_min:12,reps_max:8};
  assert.throws(()=>importProgram(responseFor(changed)),/range/);
  ex.target={type:'reps',sets_max:2,reps_max:8};
  const cardio=changed.days[1].blocks[0].exercises[0];
  cardio.target={type:'cardio',minutes_max:20,speed_kmh_max:5.5};
  const restored=importProgram(responseFor(changed));
  assert.equal(restored.days[0].blocks[0].exercises[0].reps,'8');
  assert.match(restored.days[1].blocks[0].exercises[0].details,/5.5 km\/h/);
});

test('AI review refuses ambiguous replacement candidates',()=>{
  const parsed=parseAiResponse(responseFor(program));
  assert.equal(reviewResponse(parsed,[],[program]).program.existing.id,program.id);
  assert.throws(()=>reviewResponse(parsed,[],[program,program]),/Duplicate program ID/);
});

test('all session outcomes leave measured values absent unless explicitly recorded',()=>{
  for(const status of ['done','partial','skipped','modified','recovery']){
    const result=createSessionResult(program,program.days[0],{status});
    const markdown=resultToMarkdown(result);
    assert.equal(loadResultMarkdown(markdown).measured,undefined);
    assert.doesNotMatch(markdown,/^\s*"measured":/m);
    assert.equal(loadResultMarkdown(markdown).planSnapshot.blocks[0].exercises[0].sets,2);
  }
});

const {buildAiContext}=loadTypescript('src/ai-exchange/ai.ts');
const {crc32,inflateRawSync}=require('node:zlib');
const {createZip}=loadTypescript('src/ai-exchange/archive.ts');
const profileFixture={goal:'SYNTHETIC_GOAL',experience:'SYNTHETIC_EXPERIENCE',
  equipment:'SYNTHETIC_EQUIPMENT',schedule:'SYNTHETIC_SCHEDULE',
  preferences:'SYNTHETIC_PREFERENCES',health:'SYNTHETIC_HEALTH'};
async function inspectZip(blob,binary=false){
  assert.equal(blob.type,'application/zip');
  const bytes=Buffer.from(await blob.arrayBuffer());
  const end=bytes.length-22;
  assert.equal(bytes.readUInt32LE(end),0x06054b50);
  const count=bytes.readUInt16LE(end+10);
  const directoryOffset=bytes.readUInt32LE(end+16);
  assert.equal(directoryOffset+bytes.readUInt32LE(end+12),end);
  assert.equal(bytes.readUInt16LE(end+8),count);
  assert.equal(bytes.readUInt16LE(end+20),0);
  const files=new Map();
  let pos=directoryOffset;
  for(let i=0;i<count;i++){
    assert.equal(bytes.readUInt32LE(pos),0x02014b50);
    const method=bytes.readUInt16LE(pos+10);
    assert.ok(method===0||method===8);
    const crc=bytes.readUInt32LE(pos+16),size=bytes.readUInt32LE(pos+24),compressed=bytes.readUInt32LE(pos+20);
    const nameLen=bytes.readUInt16LE(pos+28),extra=bytes.readUInt16LE(pos+30),comment=bytes.readUInt16LE(pos+32);
    const local=bytes.readUInt32LE(pos+42);
    const name=bytes.subarray(pos+46,pos+46+nameLen).toString('utf8');
    if(!binary)assert.match(name,/^[a-z-]+\.md$/);
    assert.equal(files.has(name),false);
    assert.equal(bytes.readUInt32LE(local),0x04034b50);
    assert.equal(bytes.readUInt16LE(local+8),method);
    assert.equal(bytes.readUInt32LE(local+14),crc);
    assert.equal(bytes.readUInt32LE(local+18),compressed);
    assert.equal(bytes.readUInt32LE(local+22),size);
    const localNameLen=bytes.readUInt16LE(local+26),localExtra=bytes.readUInt16LE(local+28);
    assert.equal(bytes.subarray(local+30,local+30+localNameLen).toString('utf8'),name);
    const start=local+30+localNameLen+localExtra;
    assert.ok(start+compressed<=directoryOffset);
    const packed=bytes.subarray(start,start+compressed);
    const payload=method===8?inflateRawSync(packed):packed;
    assert.equal(payload.length,size);
    assert.equal(crc32(payload),crc);
    files.set(name,binary?payload:payload.toString('utf8'));
    pos+=46+nameLen+extra+comment;
  }
  assert.equal(pos,end);
  return files;
}
test('ZIP export is valid in all four languages and includes no unsolicited profile or program',async()=>{
  for(const lang of ['en','es','ru','zh-CN']){
    const context=prepareContext('create',{...taskDefaults('create'),profile:false,health:true,library:'none'},{today:'2026-12-15',profile:profileFixture,program});
    const files=await inspectZip(buildContextPackage(lang,'create',context,'SYNTHETIC_PROMPT'));
    assert.deepEqual([...files.keys()],['ai-request.md','format-spec.md','example-response.md']);
    assert.match(files.get('ai-request.md'),/SYNTHETIC_PROMPT/);
    const contents=[...files.values()].join('\n');
    for(const value of Object.values(profileFixture))assert.equal(contents.includes(value),false);
    assert.equal(contents.includes(program.id),false);
    assert.equal(importProgram(files.get('example-response.md')).id,'example-program');
  }
});
test('ZIP profile and health consent are independent; update includes only the selected program',async()=>{
  for(const includeProfile of [false,true])for(const includeHealth of [false,true]){
    const context=prepareContext('update',{...taskDefaults('update'),profile:includeProfile,health:includeHealth,library:'none',history:false},{today:'2026-12-15',profile:profileFixture,program});
    const files=await inspectZip(buildContextPackage('ru','update',context,''));
    assert.equal(files.has('current-program.md'),true);
    assert.match(files.get('current-program.md'),new RegExp(program.id));
    assert.equal(files.has('ai-context.md'),includeProfile);
    assert.equal([...files.values()].join('\n').includes(profileFixture.health),includeProfile&&includeHealth);
    assert.equal([...files.values()].join('\n').includes(profileFixture.goal),includeProfile);
  }
  assert.throws(()=>prepareContext('update',taskDefaults('update'),{today:'2026-12-15'}),/selected program/);
});
test('standalone context export always excludes the dedicated health field',async()=>{
  for(const lang of ['en','es','ru','zh-CN']){
    const blob=buildAiContext(lang,profileFixture);
    const body=await blob.text();
    for(const [key,value] of Object.entries(profileFixture))assert.equal(body.includes(value),key!=='health');
  }
});

test('native storage rejects multiple, incomplete or malformed plan fences',()=>{
  const valid=programToMarkdown(program);
  for(const source of [
    valid+valid,valid+'\n'+fence+'FITNESS-PLAN\n',valid.replace(/\x60{3}\s*$/,fence+'\x60'),
    valid.replace(fence+'fitness-plan','prefix '+fence+'fitness-plan')
  ])assert.throws(()=>loadProgramMarkdown(source),/exactly one fitness-plan/);
  assert.equal(loadProgramMarkdown(valid.replace(/\n/g,'\r\n')).id,program.id);
});
test('v2 import limit counts UTF-8 bytes before parsing, including multibyte text',()=>{
  const valid=responseFor(program);
  const bytes=Buffer.byteLength(valid);
  assert.equal(importProgram(valid+' '.repeat(MAX_RESPONSE_BYTES-bytes)).id,program.id);
  assert.throws(()=>importProgram(valid+' '.repeat(MAX_RESPONSE_BYTES-bytes+1)),/1 MiB/);
  assert.throws(()=>importProgram(valid+'界'.repeat(Math.ceil(MAX_RESPONSE_BYTES/3))),/1 MiB/);
});
test('v2 review retains original and proposed metadata and workout order',()=>{
  const changed=structuredClone(program);
  changed.title='Updated title';
  changed.description='Updated description';
  changed.days.reverse();
  const review=reviewResponse(parseAiResponse(responseFor(changed)),[],[program]);
  assert.equal(review.program.existing.title,program.title);
  assert.equal(review.program.proposed.title,changed.title);
  assert.equal(review.program.proposed.description,changed.description);
  assert.deepEqual(review.program.proposed.days.map(d=>d.id),changed.days.map(d=>d.id));
});

test('ZIP transport compresses text and retains exact binary bytes',async()=>{
  const text='Техника выполнения · 动作说明 · '.repeat(400);
  const binary=Uint8Array.from({length:256},(_,i)=>i);
  const blob=createZip([{name:'response.md',text},{name:'images/example.webp',bytes:binary}]);
  const files=await inspectZip(blob,true);
  assert.equal(files.get('response.md').toString('utf8'),text);
  assert.deepEqual(files.get('images/example.webp'),Buffer.from(binary));
  assert.ok(blob.size<Buffer.byteLength(text)+binary.length);
});
test('ZIP transport rejects unsafe or ambiguous generated paths',()=>{
  for(const name of ['../escape.md','/absolute.md','images/../escape.md','C:/outside.md','images\\outside.md','hidden/.secret','trailing.'])
    assert.throws(()=>createZip([{name,text:'unsafe'}]),/Invalid archive entry/);
  assert.throws(()=>createZip([{name:'response.md',text:'a'},{name:'RESPONSE.md',text:'b'}]),/Duplicate archive entry/);
  assert.throws(()=>createZip([{name:'images',text:'a'},{name:'images/example.webp',bytes:new Uint8Array(1)}]),/Conflicting archive entry/);
});
