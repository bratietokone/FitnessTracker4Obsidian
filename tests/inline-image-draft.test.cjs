'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const code=esbuild.buildSync({entryPoints:['src/views/components/inline-image-draft.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
const m=new Module('inline-image-draft',module);m._compile(code,'inline-image-draft');
const {insertImageBlock,canEmbedVaultImage,vaultImageEmbed,pendingImageEmbed,selectedInlineImages,resolveInlineImages}=m.exports;
const name='inline-1.gif',other='inline-2.png';
const staged=new Map([[name,{name,bytes:Uint8Array.of(1)}],[other,{name:other,bytes:Uint8Array.of(2)}]]);
const embed=pendingImageEmbed(name,'motion.gif');
test('insert standalone image at start, middle and end without removing existing text',()=>{
  const text='BeforeAfter';
  const inserted=insertImageBlock(text,6,'![[image.png]]');
  assert.equal(inserted.text,'Before\n\n![[image.png]]\n\nAfter');
  assert.equal(inserted.text.slice(inserted.caret),'After');
  assert.equal(insertImageBlock('',0,'![[a.png]]').text,'![[a.png]]\n\n');
  assert.equal(insertImageBlock('Before\n\nAfter',8,'![[a.png]]').text,'Before\n\n![[a.png]]\n\nAfter');
  assert.throws(()=>insertImageBlock(text,-1,'x'),/position/);
});
test('only portable literal local wiki paths can be embedded',()=>{
  assert.equal(vaultImageEmbed('Fitness/attachments/a b.gif'),'![[Fitness/attachments/a b.gif]]');
  for(const path of ['/a.png','../a.png','C:\\a.png','a#x.png','a|x.png','a].png','.obsidian/a.png','https://x/a.png'])assert.equal(canEmbedVaultImage(path),false,path);
  assert.throws(()=>vaultImageEmbed('../a.png'),/safely/);
  assert.equal(pendingImageEmbed(name,'a[unsafe]|x.gif'),'![[fitness-pending-image:inline-1.gif|a unsafe  x.gif]]');
});
test('only referenced staged images are selected; repeated references share one file',()=>{
  assert.deepEqual([...selectedInlineImages(embed+'\n\n'+embed,staged).keys()],[name]);
  assert.equal(selectedInlineImages('Removed all markers',staged).size,0);
  assert.deepEqual([...selectedInlineImages(embed+'\n'+pendingImageEmbed(other,'other.png'),staged).keys()],[name,other]);
});
test('rewrite exact selected markers only, preserve surrounding text and CRLF',()=>{
  const body='Intro\r\n  '+embed+' \r\n\r\n![[existing.png]]\r\nEnd';
  assert.equal(resolveInlineImages(body,new Map([[name,'Fitness/attachments/a.gif']])),
    'Intro\r\n  ![[Fitness/attachments/a.gif|motion.gif]] \r\n\r\n![[existing.png]]\r\nEnd');
  assert.throws(()=>resolveInlineImages(body,new Map()),/not stored/);
});
test('malformed, unknown, inline, fenced and commented markers fail before write',()=>{
  for(const text of ['text '+embed,embed.slice(0,-1),'    '+embed,'~~~\n'+embed+'\n~~~','<!--\n'+embed+'\n-->',pendingImageEmbed('unknown.gif','x'),embed.replace('motion.gif','fitness-pending-image:other.gif')])
    assert.throws(()=>selectedInlineImages(text,staged),/pending image/i,text);
});
