import { ZIP_LIMITS } from './archive-reader';

export type MediaFormat='png'|'jpeg'|'gif'|'webp';
export interface MediaInfo {format:MediaFormat;mime:string;width:number;height:number;frames:number}
type Dimensions={width:number;height:number;frames:number};
export const MEDIA_LIMITS=Object.freeze({
  maxDimension:16384, maxFrames:300, animatedCanvasPixels:128_000_000
});
const fail=(reason:string):never=>{throw new Error('Invalid image: '+reason);};

class Bytes {
  readonly view:DataView;
  constructor(readonly data:Uint8Array){this.view=new DataView(data.buffer,data.byteOffset,data.byteLength);}
  bound(p:number,n:number,end=this.data.length):void{
    if(p<0||n<0||p+n>end||end>this.data.length)fail('truncated structure');
  }
  u8(p:number):number{this.bound(p,1);return this.data[p];}
  le16(p:number):number{this.bound(p,2);return this.view.getUint16(p,true);}
  be16(p:number):number{this.bound(p,2);return this.view.getUint16(p);}
  le24(p:number):number{this.bound(p,3);return this.data[p]+this.data[p+1]*256+this.data[p+2]*65536;}
  le32(p:number):number{this.bound(p,4);return this.view.getUint32(p,true);}
  be32(p:number):number{this.bound(p,4);return this.view.getUint32(p);}
  text(p:number,n:number):string{this.bound(p,n);return String.fromCharCode(...this.data.subarray(p,p+n));}
  get length():number{return this.data.length;}
}
function dimensions(width:number,height:number):Dimensions {
  if(!width||!height||width>MEDIA_LIMITS.maxDimension||height>MEDIA_LIMITS.maxDimension||
    width*height>ZIP_LIMITS.imagePixels)fail('image dimensions exceed limit');
  return {width,height,frames:1};
}
function frames(info:Dimensions,count:number):void{
  if(count>MEDIA_LIMITS.maxFrames||info.width*info.height*count>MEDIA_LIMITS.animatedCanvasPixels)
    fail('animation budget exceeded');
  info.frames=count;
}
function rectangle(canvas:Dimensions,x:number,y:number,w:number,h:number):void{
  dimensions(w,h);
  if(x+w>canvas.width||y+h>canvas.height)fail('frame outside canvas');
}
function png(b:Bytes):Dimensions{
  if(b.be32(0)!==0x89504e47||b.be32(4)!==0x0d0a1a0a||b.be32(8)!==13||b.text(12,4)!=='IHDR')fail('PNG signature or header');
  b.bound(16,17);
  const info=dimensions(b.be32(16),b.be32(20)),depth=b.u8(24),color=b.u8(25);
  const allowed:Record<number,number[]>={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
  if(!allowed[color]?.includes(depth)||b.u8(26)!==0||b.u8(27)!==0||b.u8(28)>1)fail('PNG header fields');
  let p=33,idat=0;
  while(p<b.length){
    b.bound(p,12);
    const length=b.be32(p),type=b.text(p+4,4);
    b.bound(p+8,length+4);
    if(type==='acTL'||type==='fcTL'||type==='fdAT')fail('animated PNG not supported yet');
    if(type==='IHDR')fail('duplicate PNG header');
    if(type==='IDAT')idat+=length;
    if(type==='IEND'){
      if(length||!idat||p+12!==b.length)fail('PNG ending');
      return info;
    }
    if(!/^[A-Za-z]{4}$/.test(type))fail('PNG chunk type');
    p+=length+12;
  }
  return fail('missing PNG ending');
}
function jpeg(b:Bytes):Dimensions{
  if(b.be16(0)!==0xffd8)fail('JPEG signature');
  let p=2,info:Dimensions|undefined,scan=false,scans=0;
  while(p<b.length){
    if(scan){
      // Entropy-coded bytes: FF00 is escaped, restart markers stay in scan.
      while(p<b.length){
        if(b.u8(p++)!==0xff)continue;
        while(p<b.length&&b.u8(p)===0xff)p++;
        const marker=b.u8(p);
        if(marker===0||marker>=0xd0&&marker<=0xd7){p++;continue;}
        p--;break;
      }
      scan=false;
    }
    if(b.u8(p++)!==0xff)fail('JPEG marker');
    while(b.u8(p)===0xff)p++;
    const marker=b.u8(p++);
    if(marker===0xd9){
      if(!info||!scans||p!==b.length)fail('JPEG ending');
      return info;
    }
    if(marker===0xd8||marker===0||marker===1||marker>=0xd0&&marker<=0xd7)fail('unexpected JPEG marker');
    const n=b.be16(p);if(n<2)fail('JPEG segment length');b.bound(p,n);
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
      if(info||![0xc0,0xc1,0xc2].includes(marker)||n<8||b.u8(p+2)!==8)fail('unsupported JPEG frame');
      const components=b.u8(p+7);
      if(![1,3,4].includes(components)||n!==8+3*components)fail('JPEG components');
      info=dimensions(b.be16(p+5),b.be16(p+3));
    }
    if(marker===0xda){
      if(!info||n<6||n!==6+2*b.u8(p+2)||++scans>MEDIA_LIMITS.maxFrames)fail('JPEG scan');
      scan=true;
    }
    // DNL can change the frame height, and hierarchical/JPEG extensions are outside this subset.
    if(marker===0xdc||marker===0xde||marker===0xdf)fail('unsupported JPEG extension');
    p+=n;
  }
  return fail('missing JPEG ending');
}
function gif(b:Bytes):Dimensions{
  if(!['GIF87a','GIF89a'].includes(b.text(0,6)))fail('GIF signature');
  const info=dimensions(b.le16(6),b.le16(8));
  b.bound(0,13);
  const packed=b.u8(10);
  let p=13,count=0;
  if(packed&128)p+=3*(2**((packed&7)+1));
  b.bound(p,0);
  const subBlocks=():number=>{
    let total=0;
    for(;;){
      const size=b.u8(p++);
      if(!size)return total;
      b.bound(p,size);p+=size;total+=size;
    }
  };
  while(p<b.length){
    const type=b.u8(p++);
    if(type===0x3b){
      if(!count||p!==b.length)fail('GIF ending');
      return info;
    }
    if(type===0x21){b.u8(p++);subBlocks();continue;}
    if(type!==0x2c)fail('GIF block');
    b.bound(p,9);
    rectangle(info,b.le16(p),b.le16(p+2),b.le16(p+4),b.le16(p+6));
    const flags=b.u8(p+8);p+=9;
    if(flags&128)p+=3*(2**((flags&7)+1));
    const lzw=b.u8(p++);
    if(lzw<2||lzw>8||!subBlocks())fail('GIF image data');
    frames(info,++count);
  }
  return fail('missing GIF ending');
}
type Chunk={type:string;start:number;end:number;next:number};
function riffChunk(b:Bytes,p:number,end:number):Chunk{
  b.bound(p,8,end);
  const size=b.le32(p+4),start=p+8,stop=start+size,next=stop+(size&1);
  b.bound(start,size+(size&1),end);
  if(size&1&&b.u8(stop)!==0)fail('WebP chunk padding');
  return {type:b.text(p,4),start,end:stop,next};
}
function webpBitstream(b:Bytes,c:Chunk):Dimensions{
  const p=c.start,n=c.end-p;
  if(c.type==='VP8 '){
    if(n<10||(b.u8(p)&1)!==0||b.u8(p+3)!==0x9d||b.u8(p+4)!==1||b.u8(p+5)!==0x2a)fail('WebP VP8 header');
    return dimensions(b.le16(p+6)&0x3fff,b.le16(p+8)&0x3fff);
  }
  if(c.type==='VP8L'){
    if(n<5||b.u8(p)!==0x2f)fail('WebP VP8L header');
    const bits=b.le32(p+1);
    if(bits>>>29)fail('WebP VP8L version');
    return dimensions((bits&0x3fff)+1,((bits>>>14)&0x3fff)+1);
  }
  return fail('WebP image bitstream');
}
function sameSize(a:Dimensions,b:Dimensions):void{
  if(a.width!==b.width||a.height!==b.height)fail('WebP canvas mismatch');
}
function webp(b:Bytes):Dimensions{
  if(b.text(0,4)!=='RIFF'||b.text(8,4)!=='WEBP'||b.le32(4)+8!==b.length)fail('WebP RIFF header');
  let p=12,canvas:Dimensions|undefined,image:Dimensions|undefined,animated=false,animHeader=false,count=0;
  while(p<b.length){
    const c=riffChunk(b,p,b.length);p=c.next;
    if(c.type==='VP8X'){
      if(c.start!==20||canvas||c.end-c.start!==10)fail('WebP extended header');
      const flags=b.u8(c.start);
      if(flags&0xc1||b.le24(c.start+1)!==0)fail('WebP reserved flags');
      animated=!!(flags&2);
      canvas=dimensions(b.le24(c.start+4)+1,b.le24(c.start+7)+1);
    }else if(c.type==='ANIM'){
      if(!canvas||!animated||animHeader||c.end-c.start!==6||count)fail('WebP animation header');
      animHeader=true;
    }else if(c.type==='ANMF'){
      if(!canvas||!animated||!animHeader||c.end-c.start<16)fail('WebP animation frame');
      const s=c.start,w=b.le24(s+6)+1,h=b.le24(s+9)+1;
      rectangle(canvas,b.le24(s)*2,b.le24(s+3)*2,w,h);
      if(b.u8(s+15)&0xfc)fail('WebP frame flags');
      let q=s+16,frame:Dimensions|undefined,alpha=false;
      while(q<c.end){
        const part=riffChunk(b,q,c.end);q=part.next;
        if(part.type==='ALPH'&&!frame&&!alpha){alpha=true;continue;}
        if(frame||!['VP8 ','VP8L'].includes(part.type))fail('WebP frame payload');
        frame=webpBitstream(b,part);
      }
      if(!frame)fail('missing WebP frame image');
      sameSize(frame,dimensions(w,h));frames(canvas,++count);
    }else if(c.type==='VP8 '||c.type==='VP8L'){
      if(image||animated)fail('unexpected WebP image');
      image=webpBitstream(b,c);
      if(canvas)sameSize(canvas,image);
    }else if(!['ALPH','ICCP','EXIF','XMP '].includes(c.type)){
      fail('unsupported WebP chunk');
    }
  }
  if(animated){if(!canvas||!count||image)fail('missing WebP animation');return canvas;}
  if(!image)fail('missing WebP image');
  return image;
}

/** Structural inspection only, before any decoder or preview. Does not
 * establish that compressed pixel data is valid or safe to render. */
export function inspectImage(name:string,data:Uint8Array):MediaInfo{
  if(!data.length||data.length>ZIP_LIMITS.imageBytes)fail('image byte size');
  const extension=name.split('.').pop()?.toLowerCase();
  const b=new Bytes(data);
  let format:MediaFormat,info:Dimensions;
  switch(extension){
    case 'png':format='png';info=png(b);break;
    case 'jpg':case 'jpeg':format='jpeg';info=jpeg(b);break;
    case 'gif':format='gif';info=gif(b);break;
    case 'webp':format='webp';info=webp(b);break;
    default:return fail('unsupported image extension');
  }
  return {format,mime:'image/'+format,...info};
}
