'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const YAML=require('yaml');
class TFile{
  constructor(path,bytes){this.path=path;this.name=path.split('/').pop();this.stat={size:bytes.length,mtime:100};this.bytes=bytes;}
}
const code=esbuild.buildSync({entryPoints:['src/ai-exchange/vault-media-export.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22',external:['obsidian']}).outputFiles[0].text;
const m=new Module('vault-media-export',module);m.paths=Module._nodeModulePaths(process.cwd());
const original=Module._load;
Module._load=function(request,parent,isMain){if(request==='obsidian')return {TFile,parseYaml:YAML.parse,stringifyYaml:YAML.stringify};return original.call(this,request,parent,isMain);};
try{m._compile(code,'vault-media-export');}finally{Module._load=original;}
const {vaultMediaResolver,prepareVaultMediaPreview}=m.exports;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const gif=Buffer.from('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7','base64');
function fixture(){
  const files=new Map(),reads=[],verified=[];
  const add=(path,bytes)=>{const file=new TFile(path,bytes);files.set(path,file);return file;};
  const note=add('Exercises/push.md',Buffer.from('note'));
  const cover=add('Exercises/attachments/cover.png',png);
  const step=add('Shared/step.gif',gif);
  add('.obsidian/secret.png',png);add('Private/unrelated.png',png);
  const card={id:'push',title:'Push',aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],image:'[[Exercises/attachments/cover.png]]',body:'Technique\n\n![Step](../Shared/step.gif)\n'};
  const entries=[{exercise:card,file:note}];
  let folder='Exercises';
  const app={vault:{configDir:'.obsidian',getAbstractFileByPath:path=>files.get(path)??null,readBinary:async file=>{reads.push(file.path);return new Uint8Array(file.bytes).buffer;}},metadataCache:{getFirstLinkpathDest:(ref)=>ref==='step.gif'?step:null}};
  const repo={getFolder:()=>folder,readExercises:async()=>entries};
  const verify=async attachment=>{verified.push(attachment.name);assert.equal(attachment.info.width,3);};
  return {files,reads,verified,app,repo,verify,entries,card,note,cover,step,setFolder:value=>{folder=value;},add};
}
test('only explicit source-relative and vault-local linked images are decoded',async()=>{
  const f=fixture(),resolver=vaultMediaResolver(f.app,new Set([f.note.path]),f.verify);
  assert.equal((await resolver.resolve('attachments/cover.png',f.note.path)).key,f.cover.path);
  assert.equal((await resolver.resolve('../Shared/step.gif',f.note.path)).key,f.step.path);
  assert.equal((await resolver.resolve('step.gif',f.note.path)).key,f.step.path);
  for(const ref of ['https://x/a.png','/tmp/a.png','../../Private/unrelated.png','../.obsidian/secret.png','./missing.gif','../missing/step.gif','\\\\host\\a.png'])
    assert.equal(await resolver.resolve(ref,f.note.path),undefined,ref);
  assert.equal(await resolver.resolve('Private/unrelated.png','Other/note.md'),undefined);
  assert.ok(f.reads.every(path=>path===f.cover.path||path===f.step.path));
  resolver.assertCurrent();
});
test('reject invalid, unsupported, oversized, changed and decoder-failed files',async()=>{
  const f=fixture();
  f.add('Exercises/broken.png',Uint8Array.of(1,2,3));f.add('Exercises/image.svg',png);
  const huge=f.add('Exercises/huge.png',png);huge.stat.size=11*1024*1024;
  const resolver=vaultMediaResolver(f.app,new Set([f.note.path]),async()=>{throw Error('decode failure');});
  for(const ref of ['broken.png','image.svg','huge.png','attachments/cover.png'])
    assert.equal(await resolver.resolve(ref,f.note.path),undefined);
  assert.ok(!f.reads.includes(huge.path));
  const read=f.app.vault.readBinary;
  f.app.vault.readBinary=async file=>{const bytes=await read(file);file.stat.mtime++;return bytes;};
  assert.equal(await resolver.resolve('attachments/cover.png',f.note.path),undefined);
});
test('preview has exact deduplicated byte count and binds only the reviewed library',async()=>{
  const f=fixture(),snapshot=await prepareVaultMediaPreview(f.app,f.repo,'full',f.verify,()=>true);
  assert.equal(snapshot.media.attachments.length,2);
  assert.equal(snapshot.media.bytes,png.length+gif.length);
  assert.equal(snapshot.media.omitted,0);
  assert.deepEqual(f.verified,['cover.png','step.gif']);
  const library=structuredClone(snapshot.media.sourceLibrary);
  assert.equal(snapshot.bind(library,f.entries).sourceLibrary,library);
  assert.ok(snapshot.media.library.exercises[0].description.includes('attachments/image-0002.gif'));
  const before=JSON.stringify(f.card);
  const changed=[{...f.entries[0],exercise:{...f.card,body:'Changed'}}];
  assert.throws(()=>snapshot.bind(library,changed),/Library changed/);
  assert.equal(JSON.stringify(f.card),before);
  f.cover.stat.mtime++;
  assert.throws(()=>snapshot.bind(library,f.entries),/Image changed/);
});
test('folder change, note rename and cancellation invalidate the preview',async()=>{
  for(const mode of ['folder','rename','cancel']){
    const f=fixture();let active=true;
    const snapshot=await prepareVaultMediaPreview(f.app,f.repo,'short',f.verify,()=>active);
    if(mode==='folder')f.setFolder('Other');
    if(mode==='rename')f.note.path='Exercises/moved.md';
    if(mode==='cancel')active=false;
    assert.throws(()=>snapshot.bind(snapshot.media.sourceLibrary,f.entries),/Library changed/);
  }
});


test('ambiguous relative, vault-root and native link destinations are omitted before any read',async()=>{
  const f=fixture();
  const relative=f.add('Exercises/Shared/step.gif',gif);
  const sameName=f.add('Exercises/step.gif',gif);
  const resolver=vaultMediaResolver(f.app,new Set([f.note.path]),f.verify);
  assert.equal(await resolver.resolve('Shared/step.gif',f.note.path),undefined);
  assert.equal(await resolver.resolve('step.gif',f.note.path),undefined);
  assert.deepEqual(f.reads,[]);
  assert.deepEqual(f.verified,[]);
  assert.equal((await resolver.resolve('./Shared/step.gif',f.note.path)).key,relative.path);
  assert.equal((await resolver.resolve('./step.gif',f.note.path)).key,sameName.path);
  assert.equal((await resolver.resolve('../Shared/step.gif',f.note.path)).key,f.step.path);
  assert.equal((await resolver.resolve('Exercises/attachments/cover.png',f.note.path)).key,f.cover.path);
});
test('ambiguous image is counted as omitted in the actual preview',async()=>{
  const f=fixture();
  f.add('Exercises/Shared/step.gif',gif);
  f.card.image='';
  f.card.body='Technique\n\n![[Shared/step.gif]]\n';
  const snapshot=await prepareVaultMediaPreview(f.app,f.repo,'full',f.verify,()=>true);
  assert.equal(snapshot.media.omitted,1);
  assert.equal(snapshot.media.attachments.length,0);
  assert.equal(snapshot.media.library.exercises[0].description,'Technique\n\n[Image omitted]\n');
  assert.deepEqual(f.reads,[]);
});
