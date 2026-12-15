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
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const {inspectImage}=load('src/ai-exchange/media-inspection.ts');
const {storeSelectedMedia,MediaStorageError}=load('src/ai-exchange/media-storage.ts');
const item=(name,bytes=png)=>({name,bytes,info:inspectImage(name,bytes)});
const input=(...names)=>new Map(names.map(name=>[name,item(name)]));
function fixture(){
  const files=new Map(),reads=[],writes=[];let folder='Exercises';
  const put=(path,bytes)=>{const file={path,stat:{size:bytes.length}};files.set(file,Buffer.from(bytes));return file;};
  const app={vault:{
    getFiles:()=>[...files.keys()],
    getAbstractFileByPath:path=>[...files.keys()].find(f=>f.path===path)??null,
    readBinary:async file=>{reads.push(file.path);return new Uint8Array(files.get(file)).buffer;}
  }};
  const repo={getFolder:()=>folder,addExerciseImage:async(_name,data,expected)=>{
    assert.equal(folder,expected);const path=folder+'/attachments/image-'+(writes.length+1)+'.png';
    writes.push(path);return put(path,new Uint8Array(data));
  }};
  return {app,repo,put,files,reads,writes,setFolder:value=>{folder=value;}};
}
test('duplicate selected bytes are written once and identical managed files reused across imports',async()=>{
  const f=fixture(),a='attachments/a.png',b='attachments/b.png';
  const first=await storeSelectedMedia(f.app,f.repo,'Exercises',input(a,b));
  assert.equal(first.created.length,1);assert.equal(first.paths.get(a),first.paths.get(b));
  const second=await storeSelectedMedia(f.app,f.repo,'Exercises',input('attachments/other.png'));
  assert.equal(second.created.length,0);assert.deepEqual(second.reused,first.created);
  assert.equal(f.writes.length,1);
});
test('reuse a manually saved matching attachment but never scan outside the managed directory',async()=>{
  const f=fixture(),existing=f.put('Exercises/attachments/manual.png',png);
  f.put('Private/secret.png',png);f.put('Exercises/attachments/nested/secret.png',png);
  const result=await storeSelectedMedia(f.app,f.repo,'Exercises',input('attachments/a.png'));
  assert.deepEqual(result.reused,[existing.path]);assert.deepEqual(f.writes,[]);
  assert.ok(f.reads.every(path=>path===existing.path));
});
test('same size but different bytes do not cause reuse, and empty selection does nothing',async()=>{
  const f=fixture(),different=Buffer.from(png);different[different.length-1]^=1;
  f.put('Exercises/attachments/other.png',different);
  const empty=await storeSelectedMedia(f.app,f.repo,'Exercises',new Map());
  assert.equal(empty.paths.size,0);assert.deepEqual(f.reads,[]);
  const result=await storeSelectedMedia(f.app,f.repo,'Exercises',input('attachments/a.png'));
  assert.equal(result.created.length,1);assert.deepEqual(result.reused,[]);
});
test('changed destination or changed reusable bytes fail closed',async()=>{
  const f=fixture(),file=f.put('Exercises/attachments/a.png',png);
  const original=f.app.vault.readBinary;let count=0;
  f.app.vault.readBinary=async target=>{if(++count===2)f.files.get(file)[0]^=1;return original(target);};
  await assert.rejects(storeSelectedMedia(f.app,f.repo,'Exercises',input('attachments/a.png')),/changed/);
  assert.deepEqual(f.writes,[]);
  f.setFolder('Other');
  await assert.rejects(storeSelectedMedia(f.app,f.repo,'Exercises',input('attachments/a.png')),/folder changed/);
});
test('partial attachment failure reports created paths without rollback',async()=>{
  const f=fixture(),a='attachments/a.png',b='attachments/b.png';
  // Different, structurally inspectable bytes; actual pixel validation belongs to the caller.
  const changed=Buffer.from(png);changed[changed.length-1]^=1;
  const original=f.repo.addExerciseImage;
  f.repo.addExerciseImage=async(...args)=>{if(f.writes.length)throw Error('Disk failure');return original(...args);};
  await assert.rejects(storeSelectedMedia(f.app,f.repo,'Exercises',new Map([[a,item(a)],[b,item(b,changed)]])),error=>{
    assert.ok(error instanceof MediaStorageError);assert.deepEqual(error.completed.created,f.writes);assert.equal(error.completed.paths.size,1);return true;
  });
  assert.equal(f.files.size,1);
});
