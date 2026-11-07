/** Small zero-dependency ZIP (STORE method), suitable for offline Obsidian mobile and desktop. */
const encoder = new TextEncoder();
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) {
    c ^= b;
    for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);
  }
  return (c^0xffffffff)>>>0;
}
function u16(view:DataView,offset:number,value:number):void{view.setUint16(offset,value,true);}
function u32(view:DataView,offset:number,value:number):void{view.setUint32(offset,value>>>0,true);}
function entry(name:string,body:string):{name:Uint8Array,data:Uint8Array,crc:number}{
  if(!/^[a-z][a-z0-9-]*\.md$/.test(name))throw new Error('Invalid ZIP filename');
  const n=encoder.encode(name), d=encoder.encode(body);
  return {name:n,data:d,crc:crc32(d)};
}
export function zipMarkdownFiles(files:Record<string,string>):ArrayBuffer {
  const entries=Object.entries(files).map(([name,body])=>entry(name,body));
  if(!entries.length||entries.length>30)throw new Error('ZIP must have 1–30 Markdown entries');
  let localSize=0,centralSize=0;
  for(const e of entries){localSize+=30+e.name.length+e.data.length;centralSize+=46+e.name.length;}
  const out=new ArrayBuffer(localSize+centralSize+22);
  const bytes=new Uint8Array(out),view=new DataView(out);
  let p=0;
  const locations:number[]=[];
  for(const e of entries){
    locations.push(p);
    u32(view,p,0x04034b50);u16(view,p+4,20);u16(view,p+6,0x800);
    u16(view,p+8,0);u16(view,p+10,0);u16(view,p+12,0);
    u32(view,p+14,e.crc);u32(view,p+18,e.data.length);u32(view,p+22,e.data.length);
    u16(view,p+26,e.name.length);u16(view,p+28,0);
    bytes.set(e.name,p+30);bytes.set(e.data,p+30+e.name.length);
    p+=30+e.name.length+e.data.length;
  }
  const centralStart=p;
  entries.forEach((e,i)=>{
    u32(view,p,0x02014b50);u16(view,p+4,20);u16(view,p+6,20);u16(view,p+8,0x800);
    u16(view,p+10,0);u16(view,p+12,0);u16(view,p+14,0);
    u32(view,p+16,e.crc);u32(view,p+20,e.data.length);u32(view,p+24,e.data.length);
    u16(view,p+28,e.name.length);u16(view,p+30,0);u16(view,p+32,0);
    u16(view,p+34,0);u16(view,p+36,0);u32(view,p+38,0);u32(view,p+42,locations[i]);
    bytes.set(e.name,p+46);p+=46+e.name.length;
  });
  u32(view,p,0x06054b50);u16(view,p+4,0);u16(view,p+6,0);
  u16(view,p+8,entries.length);u16(view,p+10,entries.length);
  u32(view,p+12,p-centralStart);u32(view,p+16,centralStart);u16(view,p+20,0);
  return out;
}
