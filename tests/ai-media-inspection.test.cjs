'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const {zipSync}=require('fflate');
function load(path){
  const code=esbuild.buildSync({entryPoints:[path],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
  const m=new Module(path,module);m.paths=Module._nodeModulePaths(process.cwd());m._compile(code,path);return m.exports;
}
const {inspectImage,MEDIA_LIMITS}=load('src/ai-exchange/media-inspection.ts');
const {inspectResponseArchive}=load('src/ai-exchange/validated-archive.ts');
// Actual independently generated 3x2 images (Pillow); no private data.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP8zwAFTDAGAwATKQED8NgHhAAAAABJRU5ErkJggg==','base64');
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDi6KKK+ZP3E//Z','base64');
const jpegProgressive=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAACAAMDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAVAQEBAAAAAAAAAAAAAAAAAAAFBv/aAAwDAQACEAMQAAABigy4/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABAH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9k=','base64');
const gif=Buffer.from('R0lGODdhAwACAIEAAP8AAAAAAAAAAAAAACwAAAAAAwACAAAIBgABCBwYEAA7','base64');
const gifAnimation=Buffer.from('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBCgABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7','base64');
const webp=Buffer.from('UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoDAAIAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=','base64');
const webpAnimation=Buffer.from('UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAgAAAQAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAIAAAEAAGQAAAJWUDggMgAAADABAJ0BKgMAAgABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAACAAABAABkAAAAVlA4IC4AAAA0AQCdASoDAAIAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA','base64');
test('recognizes genuine images and animated GIF/WebP without decoding',()=>{
  for(const [ext,data,format,frames] of [['png',png,'png',1],['jpg',jpeg,'jpeg',1],['jpeg',jpegProgressive,'jpeg',1],['GIF',gif,'gif',1],['gif',gifAnimation,'gif',2],['webp',webp,'webp',1],['webp',webpAnimation,'webp',2]]){
    assert.deepEqual(inspectImage('sample.'+ext,data),{format,mime:'image/'+format,width:3,height:2,frames});
  }
});
test('rejects mislabeled, unsupported, truncated and appended files',()=>{
  assert.throws(()=>inspectImage('x.png',Buffer.from('<svg></svg>')),/Invalid image/);
  assert.throws(()=>inspectImage('x.jpg',png),/Invalid image/);
  // Missing bytes in a quantization table must not be accepted as a valid JPEG.
  assert.throws(()=>inspectImage('x.jpg',Buffer.concat([jpeg.subarray(0,155),jpeg.subarray(158)])),/JPEG marker/);
  assert.throws(()=>inspectImage('x.svg',png),/unsupported/);
  for(const [ext,data] of [['png',png],['jpg',jpeg],['gif',gif],['webp',webp]]){
    assert.throws(()=>inspectImage('x.'+ext,data.subarray(0,-1)),/Invalid image/);
    assert.throws(()=>inspectImage('x.'+ext,Buffer.concat([data,Buffer.from('extra')])),/Invalid image/);
  }
});
test('rejects oversized dimensions, frame rectangles and animation count',()=>{
  const large=Buffer.from(png);large.writeUInt32BE(5000,16);large.writeUInt32BE(5000,20);
  assert.throws(()=>inspectImage('x.png',large),/dimensions/);
  const outside=Buffer.from(gif);outside.writeUInt16LE(10,outside.indexOf(0x2c)+1);
  assert.throws(()=>inspectImage('x.gif',outside),/outside canvas/);
  const firstFrame=gif.indexOf(0x2c);
  const many=Buffer.concat([gif.subarray(0,firstFrame),...Array.from({length:MEDIA_LIMITS.maxFrames+1},()=>gif.subarray(firstFrame,-1)),gif.subarray(-1)]);
  assert.throws(()=>inspectImage('x.gif',many),/animation budget/);
  const animated=Buffer.from(webpAnimation);const frame=animated.indexOf('ANMF')+8;
  animated[frame]=10;
  assert.throws(()=>inspectImage('x.webp',animated),/outside canvas/);
});
test('rejects animation hidden in PNG and checks whole archive before passing inspected bytes',()=>{
  const apng=Buffer.from(png);apng.write('acTL',37);
  assert.throws(()=>inspectImage('x.png',apng),/animated PNG/);
  const text=new TextEncoder().encode('sample response');
  const archive=zipSync({'response.md':text,'attachments/one.png':png,'attachments/two.gif':gifAnimation});
  const result=inspectResponseArchive(archive);
  assert.equal(result.markdown,'sample response');
  assert.equal(result.attachments.get('attachments/two.gif').info.frames,2);
  assert.throws(()=>inspectResponseArchive(zipSync({'response.md':text,'attachments/one.png':png,'attachments/bad.jpg':png})),/Invalid attachment attachments\/bad.jpg/);
});
