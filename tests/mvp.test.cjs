'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const esbuild=require('esbuild');

function fromTypeScript(entry){
  const outfile=path.join(__dirname,'._'+path.basename(entry).replaceAll('.','-')+'.cjs');
  try{
    esbuild.buildSync({
      entryPoints:[entry],outfile,bundle:true,platform:'node',format:'cjs',
      alias:{obsidian:'./tests/obsidian-stub.cjs'}
    });
    const resolved=require.resolve(outfile);
    delete require.cache[resolved];
    return require(outfile);
  }finally{if(fs.existsSync(outfile))fs.unlinkSync(outfile);}
}
const codec=fromTypeScript('src/codec.ts');
const ai=fromTypeScript('src/ai/packets.ts');
const zip=fromTypeScript('src/ai/zip.ts');
const paths=fromTypeScript('src/storage/paths.ts');
const base={
  program_id:'sample-workout',version:1,name:'Home routine',schedule_mode:'manual',
  workouts:[
    {workout_id:'day-01',name:'Strength',kind:'strength',blocks:[
      {id:'main',name:'Required',required:true,exercises:[
        {item_id:'pushups',exercise_id:'push-ups',name:'Push-ups',target:{type:'reps',sets_min:2,sets_max:2,reps_min:6,reps_max:12}}
      ]},
      {id:'optional',name:'Optional',required:false,exercises:[]}
    ]},
    {workout_id:'day-02',name:'Recovery',kind:'recovery',blocks:[]}
  ]
};
test('program format survives export and import',()=>{
  const serialized=codec.serializeProgram(base);
  assert.equal(codec.parseProgram(serialized).workouts.length,2);
  assert.deepEqual(codec.parseProgram(serialized),base);
});
test('bad target range is rejected',()=>{
  const p=structuredClone(base);
  p.workouts[0].blocks[0].exercises[0].target.reps_min=99;
  assert.throws(()=>codec.serializeProgram(p),/must not exceed/);
});
test('duplicate workout or item identifiers are rejected',()=>{
  const p=structuredClone(base);p.workouts.push(structuredClone(p.workouts[0]));
  assert.throws(()=>codec.validateProgram(p),/Duplicate workout_id/);
  const q=structuredClone(base);q.workouts[0].blocks[0].exercises.push(structuredClone(q.workouts[0].blocks[0].exercises[0]));
  assert.throws(()=>codec.validateProgram(q),/duplicate item_id/);
});
test('program import rejects unsafe malformed content',()=>{
  const source=codec.serializeProgram(base);
  assert.throws(()=>codec.parseProgram(source.replace('ft_schema: 1','ft_schema: 2')),/ft_schema/);
  assert.throws(()=>codec.parseProgram(source.replace('sets_min: 2','sets_min: -1')),/positive/);
  assert.throws(()=>codec.parseProgram(source+'\n\u0060\u0060\u0060fitness-plan\nworkouts: []\n\u0060\u0060\u0060\n'),/exactly one/);
  assert.throws(()=>codec.parseProgram(source+' '.repeat(1024*1024)),/1 MiB/);
});
test('result records retain exact session metadata and frozen target',()=>{
  const record={
    session_id:'session-a1',date:'2026-11-08',created_at:'2026-11-08T11:25:00Z',
    program_id:base.program_id,program_version:1,workout_id:'day-01',workout_name:'Strength',
    status:'partial',reason:'No time',comment:'Only one set',planned_snapshot:base.workouts[0]
  };
  const text=codec.renderResult(record);
  const parsed=codec.parseResult(text);
  assert.equal(parsed.date,'2026-11-08');
  assert.equal(parsed.created_at,record.created_at);
  assert.equal(parsed.reason,record.reason);
  assert.deepEqual(parsed.planned_snapshot,record.planned_snapshot);
});
test('vault-relative safe paths are validated',()=>{
  for(const good of ['Fitness/programs','My Notes/Training'])assert.equal(paths.isValidVaultFolder(good),true);
  for(const bad of ['','/tmp/data','../outside','Fitness/../hidden','.obsidian/plugins','Fitness\\results','C:/secret','//a'])assert.equal(paths.isValidVaultFolder(bad),false,bad);
});
test('AI packets follow locale and health consent',()=>{
  const profile={goal:'Gain strength',experience:'Beginner',equipment:'Dumbbells',schedule:'2/2',preferences:'No jumps',health:'PRIVATE-HEALTH-CONTENT'};
  const no=ai.makeAiPacket('ru',profile,true,false);
  assert.ok(no['ai-request.md'].includes('Запрос тренировочной программы'));
  assert.ok(!Object.values(no).join(' ').includes('PRIVATE-HEALTH-CONTENT'));
  const yes=ai.makeAiPacket('en',profile,true,true);
  assert.ok(yes['ai-request.md'].includes('PRIVATE-HEALTH-CONTENT'));
  const dirs=Object.keys(yes);
  assert.deepEqual(dirs,['ai-request.md','format-spec.md','example-program.md']);
  for(const lang of ['en','es','ru','zh-CN']){
    const p=ai.makeAiPacket(lang,profile,false,false);
    codec.parseProgram(p['example-program.md']);
  }
});
test('ZIP contains valid uncompressed UTF-8 entries',()=>{
  const files={'ai-request.md':'Hello / привет / 你好','example-program.md':'Program'};
  const bytes=new Uint8Array(zip.zipMarkdownFiles(files));
  const view=new DataView(bytes.buffer);
  assert.equal(view.getUint32(0,true),0x04034b50);
  const tail=bytes.length-22;
  assert.equal(view.getUint32(tail,true),0x06054b50);
  assert.equal(view.getUint16(tail+10,true),2);
  assert.ok(new TextDecoder().decode(bytes).includes('你好'));
});

test('editing outcome preserves manual Markdown notes and the plan snapshot',()=>{
  const old={
    session_id:'session-b2',date:'2026-11-08',created_at:'2026-11-08T12:00:00Z',
    program_id:base.program_id,program_version:1,workout_id:'day-01',workout_name:'Strength',
    status:'done',planned_snapshot:base.workouts[0]
  };
  const source=codec.renderResult(old)+'\n## My observations\n\nPersonal note is untouched.\n';
  const next=codec.updateResultMetadata(source,{...old,status:'partial',reason:'Time'});
  assert.ok(next.includes('Personal note is untouched.'));
  assert.deepEqual(codec.parseResult(next).planned_snapshot,base.workouts[0]);
  assert.equal(codec.parseResult(next).status,'partial');
  assert.equal(codec.parseResult(next).reason,'Time');
});
