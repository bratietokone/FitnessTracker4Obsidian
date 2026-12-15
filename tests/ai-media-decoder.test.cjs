'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
function load(path){
  const code=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
  const m=new Module(path,module);m.paths=Module._nodeModulePaths(process.cwd());m._compile(code,path);return m.exports;
}
const {inspectImage}=load('src/ai-exchange/media-inspection.ts');
const {verifyDecodedImage,browserMediaVerifier,thumbnailDimensions,makeMediaThumbnail}=load('src/ai-exchange/media-decoder.ts');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64'),gif=Buffer.from('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7','base64');
const item=(name,bytes)=>({name,bytes,info:inspectImage(name,bytes)});
const still=item('attachments/a.png',png),animation=item('attachments/a.gif',gif);
function codec({count=2,failAt=-1,incompleteAt=-1,width=3,height=2,supported=true}={}){
  const events=[];
  class ImageDecoder{
    static async isTypeSupported(type){events.push('type:'+type);return supported;}
    constructor(options){
      assert.ok(options.data instanceof ArrayBuffer);
      assert.equal(options.preferAnimation,true);
      this.tracks={ready:Promise.resolve(),selectedTrack:{frameCount:count}};
      this.completed=Promise.resolve();
      events.push('open');
    }
    async decode({frameIndex,completeFramesOnly}){
      assert.equal(completeFramesOnly,true);
      events.push('decode:'+frameIndex);
      if(frameIndex===failAt)throw Error('Decode failed');
      return {complete:frameIndex!==incompleteAt,image:{displayWidth:width,displayHeight:height,close:()=>events.push('close:'+frameIndex)}};
    }
    close(){events.push('decoder close');}
  }
  return {host:{ImageDecoder},events};
}
test('checks every animation frame sequentially and closes all resources',async()=>{
  const {host,events}=codec();
  await verifyDecodedImage(animation,host);
  assert.deepEqual(events,['type:image/gif','open','decode:0','close:0','decode:1','close:1','decoder close']);
});
test('rejects mismatched frame count, incomplete frames and decode errors with cleanup',async()=>{
  for(const [options,message] of [[{count:1},/frame count/],[{failAt:1},/Decode failed/],[{incompleteAt:1},/Incomplete/],[{width:9},/dimensions/]]){
    const {host,events}=codec(options);
    await assert.rejects(verifyDecodedImage(animation,host),message);
    assert.equal(events.at(-1),'decoder close');
    if(options.incompleteAt===1)assert.ok(events.includes('close:1'));
    if(options.width)assert.ok(events.includes('close:0'));
  }
});
test('still image fallback uses verified local blob; animation never uses first-frame fallback',async()=>{
  const events=[];
  const host={createImageBitmap:async blob=>{
    assert.equal(blob.type,'image/png');assert.equal(blob.size,png.length);
    events.push('bitmap');return {width:3,height:2,close:()=>events.push('close')};
  }};
  await browserMediaVerifier(host)(still);
  assert.deepEqual(events,['bitmap','close']);
  await assert.rejects(verifyDecodedImage(animation,host),/Full animation decoding/);
  assert.deepEqual(events,['bitmap','close']);
  await assert.rejects(verifyDecodedImage(still,{}),/unavailable/);
  const unsupported=codec({supported:false});
  await verifyDecodedImage(still,{...unsupported.host,...host});
  assert.deepEqual(events,['bitmap','close','bitmap','close']);
});
test('rejects changed metadata before handing bytes to decoder',async()=>{
  const {host,events}=codec();
  await assert.rejects(verifyDecodedImage({...animation,info:{...animation.info,frames:1}},host),/changed/);
  assert.deepEqual(events,[]);
});
test('thumbnail sizing preserves aspect ratio, bounds edge and avoids upscaling',()=>{
  assert.deepEqual(thumbnailDimensions(2000,1000),{width:320,height:160});
  assert.deepEqual(thumbnailDimensions(1000,2000),{width:160,height:320});
  assert.deepEqual(thumbnailDimensions(3,2),{width:3,height:2});
  assert.deepEqual(thumbnailDimensions(16000,1),{width:320,height:1});
  assert.throws(()=>thumbnailDimensions(0,2),/Invalid/);
});
test('thumbnail produces static PNG and releases bitmap and canvas on success/failure',async()=>{
  for(const fail of [false,true]){
    const events=[];
    const canvas={width:0,height:0,getContext:()=>({drawImage:(_b,x,y,w,h)=>events.push([x,y,w,h])}),toBlob:(callback,type)=>{assert.equal(type,'image/png');callback(fail?null:new Blob([png],{type}));}};
    const doc={defaultView:{createImageBitmap:async()=>({width:3,height:2,close:()=>events.push('close')})},createElement:tag=>{assert.equal(tag,'canvas');return canvas;}};
    if(fail)await assert.rejects(makeMediaThumbnail(still,doc),/encoding failed/);
    else assert.equal((await makeMediaThumbnail(still,doc)).type,'image/png');
    assert.deepEqual(events,[[0,0,3,2],'close']);
    assert.equal(canvas.width,0);assert.equal(canvas.height,0);
  }
});
