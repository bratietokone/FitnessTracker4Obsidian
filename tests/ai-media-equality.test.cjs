'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const code=esbuild.buildSync({entryPoints:['src/ai-exchange/media-equality.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
const m=new Module('media-equality',module);m._compile(code,'media-equality');
const {sameImageBytes,matchesCurrentImage}=m.exports;
const bytes=Uint8Array.of(1,2,3,4);
function fixture(){
  const file={path:'Exercises/attachments/a.png',stat:{size:4,mtime:100}};
  let reads=0;
  const vault={getAbstractFileByPath:path=>path===file.path?file:null,readBinary:async()=>{reads++;return new Uint8Array(bytes).buffer;}};
  return {file,vault,reads:()=>reads};
}
test('exact bytes, not length or file name, determine equality',()=>{
  assert.equal(sameImageBytes(bytes,Uint8Array.of(1,2,3,4)),true);
  assert.equal(sameImageBytes(bytes,Uint8Array.of(1,2,3,5)),false);
  assert.equal(sameImageBytes(bytes,Uint8Array.of(1,2,3)),false);
});
test('compare one current file, skip unequal size without reading',async()=>{
  const f=fixture();
  assert.equal(await matchesCurrentImage(f.vault,f.file,Uint8Array.of(1)),false);
  assert.equal(f.reads(),0);
  assert.equal(await matchesCurrentImage(f.vault,f.file,bytes),true);
  assert.equal(f.reads(),1);
  assert.equal(await matchesCurrentImage(f.vault,f.file,Uint8Array.of(1,2,3,5)),false);
});
test('moved, replaced, modified and unreadable files are never reported identical',async()=>{
  for(const kind of ['moved','replaced','modified','unreadable']){
    const f=fixture(),original=f.vault.readBinary;
    f.vault.readBinary=async()=>{
      if(kind==='moved')f.file.path='Other/a.png';
      if(kind==='replaced')f.vault.getAbstractFileByPath=()=>({...f.file});
      if(kind==='modified')f.file.stat.mtime++;
      if(kind==='unreadable')throw Error('Disk error');
      return original();
    };
    assert.equal(await matchesCurrentImage(f.vault,f.file,bytes),false);
  }
});
