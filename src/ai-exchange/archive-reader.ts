import { Inflate } from 'fflate';

const MiB=1024*1024;
export const ZIP_LIMITS=Object.freeze({
  archiveBytes:100*MiB, inflatedBytes:150*MiB, imageBytes:10*MiB,
  markdownBytes:MiB, attachments:200, imagePixels:16_000_000
});
export interface ReadResponseArchive {
  markdown:string;
  /** Transport-validated bytes only; NOT safe to display until media validation. */
  attachments:ReadonlyMap<string,Uint8Array>;
}
type Entry={name:string;flags:number;method:number;crc:number;compressed:number;size:number;offset:number;directory:boolean};

const crcTable=new Uint32Array(256);
for(let n=0;n<256;n++){
  let c=n;
  for(let bit=0;bit<8;bit++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;
  crcTable[n]=c>>>0;
}
function checksum(bytes:Uint8Array):number{
  let c=0xffffffff;
  for(const byte of bytes)c=crcTable[(c^byte)&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
function fail(reason:string):never{throw new Error('Invalid response ZIP: '+reason);}
function ascii(bytes:Uint8Array):string{
  let name='';
  for(const b of bytes){
    if(b<32||b>126)fail('non-portable entry name');
    name+=String.fromCharCode(b);
  }
  return name;
}
function entryKind(name:string):'markdown'|'directory'|'image'{
  if(name==='response.md')return 'markdown';
  if(name==='attachments/')return 'directory';
  if(/^attachments\/[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(png|jpe?g|webp|gif)$/i.test(name)&&name.startsWith('attachments/'))return 'image';
  return fail('unsupported entry path or type');
}

/** Strict ZIP transport reader. Never writes to disk or resolves image references.
 * Parse and cross-check central/local metadata before allocating bounded output.
 * Small streaming chunks bound transient decompression output even for false sizes.
 */
export function readResponseArchive(input:Uint8Array):ReadResponseArchive{
  if(input.length<22||input.length>ZIP_LIMITS.archiveBytes)fail('archive size');
  const view=new DataView(input.buffer,input.byteOffset,input.byteLength);
  const u16=(p:number)=>view.getUint16(p,true);
  const u32=(p:number)=>view.getUint32(p,true);
  const bound=(p:number,n:number,end:number)=>{if(p<0||n<0||p+n>end)fail('truncated structure');};
  const extra=(p:number,n:number)=>{
    const end=p+n;
    while(p<end){
      bound(p,4,end);const tag=u16(p),len=u16(p+2);p+=4;
      bound(p,len,end);
      if(tag===1||tag===0x7075)fail('ZIP64 or alternate Unicode path');
      p+=len;
    }
  };
  let eocd=-1;
  for(let p=input.length-22;p>=Math.max(0,input.length-22-65535);p--){
    if(u32(p)===0x06054b50&&p+22+u16(p+20)===input.length){eocd=p;break;}
  }
  if(eocd<0)fail('missing end record');
  if(u16(eocd+4)||u16(eocd+6)||u16(eocd+8)!==u16(eocd+10))fail('split archive');
  const count=u16(eocd+10),centralSize=u32(eocd+12),central=u32(eocd+16);
  if(count<1||count>ZIP_LIMITS.attachments+2||central+centralSize!==eocd)fail('central directory size or count');
  const entries:Entry[]=[],names=new Set<string>();
  let total=0,images=0,p=central;
  for(let i=0;i<count;i++){
    bound(p,46,eocd);
    if(u32(p)!==0x02014b50)fail('central record');
    const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24);
    const nameLen=u16(p+28),extraLen=u16(p+30),commentLen=u16(p+32),disk=u16(p+34),offset=u32(p+42);
    bound(p+46,nameLen+extraLen+commentLen,eocd);
    if(nameLen>140||disk||(flags&~0x080e)!==0||![0,8].includes(method))fail('unsupported entry features');
    if(method===0&&(flags&6))fail('invalid stored flags');
    const name=ascii(input.subarray(p+46,p+46+nameLen)),kind=entryKind(name),key=name.toLowerCase();
    if(names.has(key))fail('duplicate entry');
    names.add(key);
    extra(p+46+nameLen,extraLen);
    const attrs=u32(p+38),mode=(attrs>>>16)&0xf000;
    const directory=kind==='directory';
    if((mode!==0&&mode!==(directory?0x4000:0x8000))||(!directory&&(attrs&16)))fail('non-regular entry');
    if(directory){
      if(size!==0||compressed!==0||method!==0||crc!==0||(flags&8))fail('nonempty directory');
    }else{
      const limit=kind==='markdown'?ZIP_LIMITS.markdownBytes:ZIP_LIMITS.imageBytes;
      if(size===0||size>limit||compressed===0||compressed>input.length)fail('entry size');
      if(method===0&&compressed!==size)fail('stored size mismatch');
      if(size>MiB&&size/compressed>1000)fail('compression ratio');
      if(kind==='image'&&++images>ZIP_LIMITS.attachments)fail('too many attachments');
    }
    total+=size;
    if(total>ZIP_LIMITS.inflatedBytes)fail('total inflated size');
    entries.push({name,flags,method,crc,compressed,size,offset,directory});
    p+=46+nameLen+extraLen+commentLen;
  }
  if(p!==eocd||!names.has('response.md'))fail('missing response or inconsistent central directory');
  const ranges:{entry:Entry;start:number;end:number}[]=[];
  // Verify exact local boundaries (including optional signed/unsigned descriptors).
  const ordered=[...entries].sort((a,b)=>a.offset-b.offset);
  for(let i=0;i<ordered.length;i++){
    const entry=ordered[i],o=entry.offset,next=ordered[i+1]?.offset??central;
    if(i===0&&o!==0)fail('unexpected archive prefix');
    bound(o,30,next);
    if(u32(o)!==0x04034b50||u16(o+6)!==entry.flags||u16(o+8)!==entry.method)fail('local header mismatch');
    const nameLen=u16(o+26),extraLen=u16(o+28);
    bound(o+30,nameLen+extraLen,next);
    if(ascii(input.subarray(o+30,o+30+nameLen))!==entry.name)fail('local name mismatch');
    extra(o+30+nameLen,extraLen);
    const start=o+30+nameLen+extraLen,end=start+entry.compressed;
    bound(start,entry.compressed,next);
    const expected=[entry.crc,entry.compressed,entry.size];
    const local=[u32(o+14),u32(o+18),u32(o+22)];
    if(entry.flags&8){
      if(local.some((v,j)=>v!==0&&v!==expected[j]))fail('local descriptor mismatch');
      let d=end;
      if(next-end===16){if(u32(d)!==0x08074b50)fail('descriptor signature');d+=4;}
      else if(next-end!==12)fail('descriptor length');
      if(expected.some((v,j)=>u32(d+j*4)!==v))fail('descriptor values');
    }else if(end!==next||local.some((v,j)=>v!==expected[j]))fail('local sizes or boundaries mismatch');
    ranges.push({entry,start,end});
  }
  const attachments=new Map<string,Uint8Array>();
  let markdown:string|undefined,actualTotal=0;
  for(const {entry,start,end} of ranges){
    if(entry.directory)continue;
    const data=new Uint8Array(entry.size);
    let used=0;
    const append=(chunk:Uint8Array)=>{
      if(used+chunk.length>entry.size||actualTotal+chunk.length>ZIP_LIMITS.inflatedBytes)fail('actual inflated size exceeds limit');
      data.set(chunk,used);used+=chunk.length;actualTotal+=chunk.length;
    };
    if(entry.method===0)append(input.subarray(start,end));
    else{
      let finished=false;
      const inflater=new Inflate((chunk,final)=>{append(chunk);if(final)finished=true;});
      for(let pos=start;pos<end;pos+=1024){
        const stop=Math.min(end,pos+1024);
        inflater.push(input.subarray(pos,stop),stop===end);
      }
      if(!finished)fail('incomplete deflate stream');
    }
    if(used!==entry.size||checksum(data)!==entry.crc)fail('size or CRC mismatch');
    if(entry.name==='response.md'){
      try{markdown=new TextDecoder('utf-8',{fatal:true}).decode(data);}
      catch{fail('invalid UTF-8 response');}
    }else attachments.set(entry.name,data);
  }
  if(markdown===undefined||!markdown.trim())fail('empty response');
  return {markdown,attachments};
}
