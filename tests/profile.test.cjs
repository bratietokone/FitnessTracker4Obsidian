'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');

class TFile { constructor(path){this.path=path;} }
class TFolder { constructor(path){this.path=path;} }

function loadTypescript(path){
  const compiled=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,
    format:'cjs',platform:'node',target:'node22',external:['obsidian']}).outputFiles[0].text;
  const loaded=new Module(path,module);
  loaded.filename=path;loaded.paths=Module._nodeModulePaths(process.cwd());
  const original=Module._load;
  Module._load=function(request,parent,isMain){
    if(request==='obsidian')return {TFile,TFolder};
    return original.call(this,request,parent,isMain);
  };
  try {loaded._compile(compiled,path);return loaded.exports;}
  finally {Module._load=original;}
}

const {emptyProfile,profileFromLegacy,isFitnessProfile,ageOn,profileForAi}=loadTypescript('src/domain/profile.ts');
const {profileToMarkdown,readProfileMarkdown,updateProfileMarkdown}=loadTypescript('src/domain/profile-markdown.ts');
const {ProfileStore,DEFAULT_PROFILE_FOLDER}=loadTypescript('src/storage/profile.ts');
const legacy={goal:'Старая цель\nВторая строка',experience:'Старый опыт',equipment:'Old equipment',schedule:'Old schedule',preferences:'Old preferences',health:'Private field'};

test('empty profiles are valid and migration preserves all six legacy fields',()=>{
  assert.equal(isFitnessProfile(emptyProfile()),true);
  const profile=profileFromLegacy(legacy);
  assert.deepEqual(profile,{...emptyProfile(),goalDetails:legacy.goal,experience:legacy.experience,
    legacyEquipment:legacy.equipment,schedule:legacy.schedule,preferences:legacy.preferences,health:legacy.health});
  assert.deepEqual(profile.goals,[]);
  profile.goals.push('New goal');
  assert.deepEqual(emptyProfile().goals,[]);
  assert.equal(legacy.goal,'Старая цель\nВторая строка');
});

test('calendar dates and goal priority are validated without guessing missing values',()=>{
  assert.equal(ageOn('','2026-12-18'),undefined);
  assert.equal(ageOn('1990-12-19','2026-12-18'),35);
  assert.equal(ageOn('1990-12-18','2026-12-18'),36);
  assert.equal(ageOn('2000-02-29','2025-02-28'),24);
  assert.equal(ageOn('2000-02-29','2025-03-01'),25);
  assert.throws(()=>ageOn('2027-01-01','2026-12-18'),/birth date/);
  for(const birthDate of ['2025-02-29','2026-04-31','2026-2-01','0000-01-01']){
    assert.equal(isFitnessProfile({...emptyProfile(),birthDate}),false);
  }
  assert.equal(isFitnessProfile({...emptyProfile(),goals:['A','B'],priorityGoal:'B'}),true);
  assert.equal(isFitnessProfile({...emptyProfile(),goals:['A','A']}),false);
  assert.equal(isFitnessProfile({...emptyProfile(),goals:[' ']}),false);
  assert.equal(isFitnessProfile({...emptyProfile(),priorityGoal:'Missing'}),false);
  assert.equal(isFitnessProfile({...emptyProfile(),trainingLevel:'unknown'}),false);
  assert.equal(isFitnessProfile({...emptyProfile(),schemaVersion:2}),false);
  assert.equal(isFitnessProfile({...emptyProfile(),unknownField:'preserve me'}),false);
});

test('AI projection omits local identity and health unless explicitly included',()=>{
  const profile={...profileFromLegacy(legacy),name:'LOCAL_NAME',birthDate:'1990-12-19',goals:['A','B'],priorityGoal:'B',trainingLevel:'intermediate'};
  const view=profileForAi(profile,'2026-12-18');
  assert.equal(view.age,35);
  assert.deepEqual(view.goals,['A','B']);
  assert.equal(view.priorityGoal,'B');
  assert.equal(view.goalDetails,legacy.goal);
  assert.equal(view.equipment,legacy.equipment);
  for(const key of ['name','birthDate','health'])assert.equal(Object.hasOwn(view,key),false);
  assert.doesNotMatch(JSON.stringify(view),/LOCAL_NAME|1990-12-19|Private field/);
  assert.equal(profileForAi(profile,'2026-12-18',true).health,legacy.health);
  assert.equal(Object.hasOwn(profileForAi(profile,'2026-12-18'),'health'),false);
  assert.deepEqual(profileForAi(emptyProfile(),'2026-12-18'),{});
  view.goals.push('C');
  assert.deepEqual(profile.goals,['A','B']);
});

test('Markdown round-trips multilingual text, preserves manual prose and refuses ambiguity',()=>{
  const profile={...emptyProfile(),goalDetails:'中文\n```\nРусский & Español',health:'Optional'};
  const markdown=profileToMarkdown(profile).replaceAll('\n','\r\n')+'\r\nManual note\r\n';
  assert.deepEqual(readProfileMarkdown(markdown),profile);
  const updated={...profile,goals:['A','B'],priorityGoal:'A'};
  const saved=updateProfileMarkdown(markdown,updated);
  assert.deepEqual(readProfileMarkdown(saved),updated);
  assert.ok(saved.startsWith('---\r\ntype: fitness-profile\r\n---\r\n\r\n# Fitness profile\r\n'));
  assert.ok(saved.endsWith('\r\nManual note\r\n'));
  assert.throws(()=>readProfileMarkdown(markdown+'\n'+profileToMarkdown(profile)),/exactly one/);
  assert.throws(()=>readProfileMarkdown(markdown+'\n```fitness-profile\n'),/exactly one/);
  assert.throws(()=>updateProfileMarkdown('unrelated note',updated),/exactly one/);
});

function setup(){
  const files=new Map(),notes=new Map();
  const vault={configDir:'.obsidian',getAllLoadedFiles:()=>[...files.values()],getAbstractFileByPath:path=>files.get(path)??null,
    async createFolder(path){if(files.has(path))throw Error('exists');files.set(path,new TFolder(path));},
    async create(path,data){if(files.has(path))throw Error('exists');const file=new TFile(path);files.set(path,file);notes.set(path,data);return file;},
    async read(file){return notes.get(file.path);},
    async process(file,update){const next=update(notes.get(file.path));notes.set(file.path,next);}
  };
  let folder=DEFAULT_PROFILE_FOLDER,context={...legacy};
  return {vault,files,notes,store:new ProfileStore(vault,()=>folder,()=>context),
    setFolder:value=>{folder=value;},setLegacy:value=>{context=value;}};
}

test('storage read/cancel does not create notes; first save migrates in a local note',async()=>{
  const {store,files,notes}=setup();
  const snapshot=await store.read();
  assert.equal(snapshot.markdown,null);
  assert.equal(snapshot.profile.goalDetails,legacy.goal);
  assert.equal(files.size,0);
  const saved={...snapshot.profile,name:'Local name',goals:['A'],priorityGoal:'A'};
  const file=await store.save(snapshot,saved,'2026-12-18');
  assert.equal(file.path,'Fitness/profile/profile.md');
  assert.deepEqual(readProfileMarkdown(notes.get(file.path)),saved);
  assert.deepEqual((await store.read()).profile,saved);
});

test('storage prevents stale or conflicting writes and preserves unknown Markdown',async()=>{
  const {store,notes,setLegacy,setFolder}=setup();
  const initial=await store.read();
  setLegacy({...legacy,goal:'Changed'});
  await assert.rejects(store.save(initial,initial.profile,'2026-12-18'),/changed/);
  const snapshot=await store.read();
  const file=await store.save(snapshot,snapshot.profile,'2026-12-18');
  await assert.rejects(store.save(snapshot,snapshot.profile,'2026-12-18'),/changed/);
  const current=await store.read();
  notes.set(file.path,current.markdown+'Manual edit\n');
  await assert.rejects(store.save(current,{...current.profile,name:'Changed'},'2026-12-18'),/changed/);
  const refreshed=await store.read();
  await store.save(refreshed,{...refreshed.profile,name:'Changed'},'2026-12-18');
  assert.ok(notes.get(file.path).endsWith('Manual edit\n'));
  setFolder('Other/profile');
  await assert.rejects(store.save(refreshed,refreshed.profile,'2026-12-18'),/changed/);
});

test('storage refuses unsafe paths, case collisions, malformed notes and future birth dates',async()=>{
  const {store,vault,notes,setFolder}=setup();
  setFolder('../outside');
  await assert.rejects(store.read(),/Invalid profile storage folder/);
  setFolder(DEFAULT_PROFILE_FOLDER);
  const snapshot=await store.read();
  await assert.rejects(store.save(snapshot,{...snapshot.profile,birthDate:'2027-01-01'},'2026-12-18'),/birth date/);
  assert.equal(notes.size,0);
  await vault.create('Fitness/profile/Profile.md','unrelated');
  await assert.rejects(store.read(),/collision/);
  setFolder('Another/profile');
  await vault.create('Another/profile/profile.md','unrelated');
  await assert.rejects(store.read(),/exactly one/);
  assert.equal(notes.get('Another/profile/profile.md'),'unrelated');
});

test('additive v1 migration preserves old notes and validates optional sex and height',()=>{
  const profile={...profileFromLegacy(legacy),name:'Example',birthDate:'1990-12-19'};
  const {sex,heightCm,...old}=profile;
  const fence=String.fromCharCode(96).repeat(3);
  const oldNote='# Old profile\n'+fence+'fitness-profile\n'+JSON.stringify(old,null,2)+'\n'+fence+'\nManual note\n';
  assert.deepEqual(readProfileMarkdown(oldNote),profile);
  const updated={...profile,sex:'female',heightCm:172.5};
  assert.deepEqual(readProfileMarkdown(updateProfileMarkdown(oldNote,updated)),updated);
  assert.ok(updateProfileMarkdown(oldNote,updated).endsWith('Manual note\n'));
  for(const heightCm of [0,-5,Infinity,NaN,'175'])assert.equal(isFitnessProfile({...profile,heightCm}),false);
  assert.equal(isFitnessProfile({...profile,sex:'invalid'}),false);
  assert.equal(profileForAi(updated,'2026-12-18').heightCm,172.5);
  assert.equal(profileForAi(updated,'2026-12-18').sex,'female');
  assert.equal(Object.hasOwn(profileForAi(profile,'2026-12-18'),'heightCm'),false);
  assert.throws(()=>readProfileMarkdown(oldNote.replace('"name":','"unexpected": 1, "name":')),/Invalid profile schema/);
});

test('structured profile text and standalone export exclude local identity and dedicated health',async()=>{
  const {renderAiProfile}=loadTypescript('src/ai-exchange/profile-text.ts');
  const {buildAiContext}=loadTypescript('src/ai-exchange/ai.ts');
  const profile={...profileFromLegacy(legacy),name:'LOCAL_NAME',birthDate:'1990-12-19',sex:'male',heightCm:178,
    goals:['GOAL_A','GOAL_B'],priorityGoal:'GOAL_B',trainingLevel:'advanced'};
  for(const language of ['en','es','ru','zh-CN']){
    const text=renderAiProfile(language,profileForAi(profile,'2026-12-18'));
    assert.match(text,/178/);assert.match(text,/GOAL_A/);assert.match(text,/GOAL_B/);
    assert.doesNotMatch(text,/LOCAL_NAME|1990-12-19|Private field|undefined/);
    assert.match(renderAiProfile(language,profileForAi(profile,'2026-12-18',true)),/Private field/);
    assert.doesNotMatch(await buildAiContext(language,profile).text(),/LOCAL_NAME|1990-12-19|Private field/);
  }
});

test('profile labels, examples, privacy and action messages are complete in all supported languages',()=>{
  const {profileText}=loadTypescript('src/locales/profile.ts');
  const expected=Object.keys(profileText('en')).sort();
  for(const locale of ['en','es','ru','zh-CN']){
    const txt=profileText(locale);
    assert.deepEqual(Object.keys(txt).sort(),expected);
    assert.ok(Object.values(txt).every(value=>typeof value==='string'&&value.trim()));
    assert.equal(txt.goalsExample.split('\n').length,3);
    assert.equal(txt.heightExample,'175');
    assert.notEqual(txt.goals,txt.goalsSection);
    assert.ok(txt.healthPrivacy.length>0&&txt.unsaved.length>0&&txt.saving.length>0);
  }
});
