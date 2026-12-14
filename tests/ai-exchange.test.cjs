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
const {loadProgramMarkdown,programToAiExchange,programToMarkdown,resultToMarkdown,loadResultMarkdown,updateResultMarkdown}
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

test('approved YAML AI Exchange imports with cardio degrees preserved',()=>{
  const exported=programToAiExchange(program);
  assert.match(exported,/ft_type: program_exchange/);
  const restored=loadProgramMarkdown(exported);
  assert.equal(restored.id,program.id);
  assert.equal(restored.days[0].workday,true);
  assert.equal(restored.days[2].kind,'recovery');
  assert.deepEqual(restored.days[1].blocks[0].exercises[0].target.incline_deg_options,[8,10]);
  assert.equal(restored.days[1].blocks[0].exercises[0].target.speed_kmh_min,5);
  const exportedAgain=programToAiExchange(restored);
  const second=loadProgramMarkdown(exportedAgain);
  assert.deepEqual(second.days[1].blocks[0].exercises[0].target.incline_deg_options,[8,10]);
});
test('native Markdown roundtrip retains plan snapshot',()=>{
  assert.deepEqual(loadProgramMarkdown(programToMarkdown(program)),program);
});
test('malformed exchange is rejected instead of silently rewritten',()=>{
  const valid=programToAiExchange(program);
  assert.throws(()=>loadProgramMarkdown(valid.replace('item_id: push-1','item_id: ../unsafe')));
  assert.throws(()=>loadProgramMarkdown(valid.replace('ft_schema: 1','ft_schema: 999')));
  assert.throws(()=>loadProgramMarkdown(valid+'\n```fitness-plan\nworkouts: []\n```\n'));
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
  const valid=programToAiExchange(program);
  for(const version of ['0','-1','1.5']){
    assert.throws(()=>loadProgramMarkdown(valid.replace(/^version: 1$/m,'version: '+version)),/version/);
  }
  const header=valid.slice(0,valid.indexOf('```fitness-plan'));
  const exchange=(workouts)=>header+'```fitness-plan\n'+YAML.stringify({workouts}).trimEnd()+'\n```\n';
  const day={workout_id:'day-1',name:'Day',kind:'strength'};
  const block={id:'main',name:'Main',required:true};
  for(const blocks of [undefined,null,{},'incorrect']){
    assert.throws(()=>loadProgramMarkdown(exchange([{...day,blocks}])),/blocks list/);
  }
  for(const exercises of [undefined,null,{},'incorrect']){
    assert.throws(()=>loadProgramMarkdown(exchange([{...day,blocks:[{...block,exercises}]}])),/exercises list/);
  }
});
test('exchange rejects reversed ranges and retains max-only prescriptions',()=>{
  const changed=structuredClone(program);
  const ex=changed.days[0].blocks[0].exercises[0];
  ex.target={type:'reps',sets_max:2,reps_min:12,reps_max:8};
  assert.throws(()=>loadProgramMarkdown(programToAiExchange(changed)),/range/);
  ex.target={type:'reps',sets_max:2,reps_max:8};
  const cardio=changed.days[1].blocks[0].exercises[0];
  cardio.target={type:'cardio',minutes_max:20,speed_kmh_max:5.5};
  const restored=loadProgramMarkdown(programToAiExchange(changed));
  assert.equal(restored.days[0].blocks[0].exercises[0].reps,'8');
  assert.match(restored.days[1].blocks[0].exercises[0].details,/5.5 km\/h/);
});

test('AI import preview refuses ambiguous replacement candidates',()=>{
  const {importAiPreview}=loadTypescript('src/ai-exchange/ai.ts');
  const source=programToAiExchange(program);
  const entry={program,file:{path:'first.md'}};
  assert.equal(importAiPreview(source,[entry]).existing,entry);
  assert.throws(()=>importAiPreview(source,[entry,{program,file:{path:'second.md'}}]),/Duplicate program ID/);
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
