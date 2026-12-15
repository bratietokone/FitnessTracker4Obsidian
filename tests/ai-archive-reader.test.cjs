'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const Module=require('node:module');
const {deflateRawSync}=require('node:zlib');
const source=esbuild.buildSync({entryPoints:['src/ai-exchange/archive-reader.ts'],bundle:true,write:false,platform:'node',format:'cjs',target:'node22'}).outputFiles[0].text;
const m=new Module('archive-reader',module);m.paths=Module._nodeModulePaths(process.cwd());m._compile(source,'archive-reader.cjs');
const {readResponseArchive,ZIP_LIMITS}=m.exports;
function crc(bytes){
  let c=0xffffffff;
  for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
  return (c^0xffffffff)>>>0;
}
// Independent fixture writer using Node zlib, including optional data descriptors.
function zip(entries){
  const local=[],central=[];let offset=0;
  for(const e of entries){
    const data=Buffer.from(e.data??'sample'),name=Buffer.from(e.name);
    const method=e.method??8,packed=method===8?deflateRawSync(data):data;
    const size=e.size??data.length,checksum=e.crc??crc(data),flags=e.flags??(e.descriptor?8:0);
    const l=Buffer.alloc(30),c=Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(method,8);
    if(!e.descriptor){l.writeUInt32LE(checksum,14);l.writeUInt32LE(packed.length,18);l.writeUInt32LE(size,22);}
    l.writeUInt16LE(name.length,26);
    c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(method,10);
    c.writeUInt32LE(checksum,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(size,24);c.writeUInt16LE(name.length,28);
    c.writeUInt32LE(e.attrs??0,38);c.writeUInt32LE(offset,42);
    const d=Buffer.alloc(e.descriptor?16:0);
    if(e.descriptor){d.writeUInt32LE(0x08074b50);d.writeUInt32LE(checksum,4);d.writeUInt32LE(packed.length,8);d.writeUInt32LE(size,12);}
    local.push(l,name,packed,d);central.push(c,name);offset+=l.length+name.length+packed.length+d.length;
  }
  const cd=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,cd,end]);
}
const response={name:'response.md',data:'---\nft_type: fitness_exchange\n---\nРусский 中文'};
test('reads stored and deflated entries, explicit directory and data descriptor without filesystem access',()=>{
  const data=Buffer.from([1,2,3,4]);
  const result=readResponseArchive(zip([response,{name:'attachments/',data:'',method:0},{name:'attachments/one.png',data,method:0},{name:'attachments/two.gif',data,descriptor:true}]));
  assert.equal(result.markdown,response.data);
  assert.deepEqual([...result.attachments.keys()],['attachments/one.png','attachments/two.gif']);
  assert.deepEqual([...result.attachments.get('attachments/two.gif')],[1,2,3,4]);
  // Format validation is deliberately a separate future layer.
});
test('rejects unsafe paths, duplicates, forbidden types and missing response',()=>{
  for(const name of ['../response.md','attachments/../x.png','/attachments/a.png','attachments\\a.png','attachments/x.svg','attachments/x.zip','attachments/a/b.png','attachments/тест.png','extra.md']){
    assert.throws(()=>readResponseArchive(zip([response,{name}])),/Invalid response ZIP/);
  }
  assert.throws(()=>readResponseArchive(zip([response,response])),/duplicate/);
  assert.throws(()=>readResponseArchive(zip([response,{name:'attachments/a.png'},{name:'attachments/A.PNG'}])),/duplicate/);
  assert.throws(()=>readResponseArchive(zip([{name:'attachments/a.png'}])),/missing response/);
});
test('rejects encrypted, special files, unsupported methods and inconsistent boundaries',()=>{
  for(const item of [{flags:1},{attrs:0xa0000000},{method:99}]){
    assert.throws(()=>readResponseArchive(zip([response,{name:'attachments/a.png',...item}])),/Invalid response ZIP/);
  }
  const bytes=zip([response]);bytes[30]=88;
  assert.throws(()=>readResponseArchive(bytes),/local name mismatch/);
  const good=zip([response]);assert.throws(()=>readResponseArchive(good.subarray(0,-1)),/end record/);
});
test('rejects false declared output before copying beyond the limit, bad CRC and invalid UTF-8',()=>{
  assert.throws(()=>readResponseArchive(zip([{...response,size:1}])),/actual inflated size/);
  assert.throws(()=>readResponseArchive(zip([{...response,crc:0}])),/CRC mismatch/);
  assert.throws(()=>readResponseArchive(zip([{...response,data:Buffer.from([0xff])}])),/UTF-8/);
  assert.throws(()=>readResponseArchive(zip([{...response,size:ZIP_LIMITS.markdownBytes+1}])),/entry size/);
  assert.throws(()=>readResponseArchive(zip([response,{name:'attachments/a.png',size:ZIP_LIMITS.imageBytes+1}])),/entry size/);
});
test('rejects too many entries, declared total inflated limit and extreme compression',()=>{
  const entries=Array.from({length:201},(_,i)=>({name:'attachments/x'+i+'.png'}));
  assert.throws(()=>readResponseArchive(zip([response,...entries])),/count|too many/);
  const pseudoRandom=Buffer.concat(Array.from({length:512},(_,i)=>require('node:crypto').createHash('sha256').update(String(i)).digest()));
  const tooLarge=Array.from({length:16},(_,i)=>({name:'attachments/large'+i+'.png',data:pseudoRandom,size:ZIP_LIMITS.imageBytes}));
  assert.throws(()=>readResponseArchive(zip([response,...tooLarge])),/total inflated size/);
  // Stored entries would require large fixtures; declared deflate sizes fail before allocation.
  const dense=Buffer.alloc(2*1024*1024,65);
  assert.throws(()=>readResponseArchive(zip([response,{name:'attachments/a.png',data:dense}])),/compression ratio/);
});
