import { inspectImage } from './media-inspection';
import type { InspectedAttachment } from './validated-archive';

/** Narrow browser adapter: WebCodecs ImageDecoder is not declared by every
 * supported TypeScript DOM library. No Node or Electron APIs. */
interface DecodedFrame {
  displayWidth:number;
  displayHeight:number;
  close():void;
}
interface Decoder {
  tracks:{ready:Promise<void>;selectedTrack:{frameCount:number}|null};
  completed:Promise<void>;
  decode(options:{frameIndex:number;completeFramesOnly:boolean}):Promise<{image:DecodedFrame;complete:boolean}>;
  close():void;
}
interface DecoderConstructor {
  new(options:{type:string;data:ArrayBuffer;preferAnimation:boolean}):Decoder;
  isTypeSupported(type:string):Promise<boolean>;
}
interface Bitmap {
  width:number;height:number;close():void;
}
export interface ImageDecodeHost {
  ImageDecoder?:DecoderConstructor;
  createImageBitmap?:(blob:Blob)=>Promise<Bitmap>;
}
export const THUMBNAIL_EDGE=320;

function assertDimensions(attachment:InspectedAttachment,width:number,height:number):void{
  const {info}=attachment;
  if(width===info.width&&height===info.height)return;
  // Browser EXIF orientation may rotate a JPEG by 90 degrees.
  if(info.format==='jpeg'&&width===info.height&&height===info.width)return;
  throw new Error('Decoded image dimensions differ from inspected dimensions');
}
function checkedBlob(attachment:InspectedAttachment):Blob{
  const info=inspectImage(attachment.name,attachment.bytes);
  if(JSON.stringify(info)!==JSON.stringify(attachment.info))throw new Error('Image changed since inspection');
  return new Blob([new Uint8Array(attachment.bytes).buffer],{type:info.mime});
}
function browserHost(win:Window):ImageDecodeHost{
  const candidate=win as unknown as {ImageDecoder?:DecoderConstructor};
  return {ImageDecoder:candidate.ImageDecoder,createImageBitmap:typeof win.createImageBitmap==='function'?
    (blob)=>win.createImageBitmap(blob):undefined};
}

/** Verify all frames in sequence. Never fall back to a first-frame-only
 * decoder for animation. Close each decoded frame and the decoder promptly.
 * Browser decoding is not a guarantee against decoder vulnerabilities. */
export async function verifyDecodedImage(attachment:InspectedAttachment,host:ImageDecodeHost):Promise<void>{
  const blob=checkedBlob(attachment);
  const Ctor=host.ImageDecoder;
  if(Ctor&&await Ctor.isTypeSupported(attachment.info.mime)){
    const decoder=new Ctor({type:attachment.info.mime,data:await blob.arrayBuffer(),preferAnimation:true});
    try{
      await decoder.tracks.ready;
      await decoder.completed;
      const count=decoder.tracks.selectedTrack?.frameCount;
      if(count!==attachment.info.frames)throw new Error('Decoded image frame count differs from inspected frame count');
      for(let index=0;index<count;index++){
        const decoded=await decoder.decode({frameIndex:index,completeFramesOnly:true});
        try{
          if(!decoded.complete)throw new Error('Incomplete decoded image frame');
          assertDimensions(attachment,decoded.image.displayWidth,decoded.image.displayHeight);
        }finally{decoded.image.close();}
      }
    }finally{decoder.close();}
    return;
  }
  if(attachment.info.frames!==1)throw new Error('Full animation decoding is unavailable on this device');
  if(!host.createImageBitmap)throw new Error('Image decoding is unavailable on this device');
  const bitmap=await host.createImageBitmap(blob);
  try{assertDimensions(attachment,bitmap.width,bitmap.height);}
  finally{bitmap.close();}
}

/** The trusted verifier passed to the existing coordinator. Bound to the
 * actual Obsidian pane's window (including pop-out windows). */
export function browserMediaVerifier(win:Window):(attachment:InspectedAttachment)=>Promise<void>{
  const host=browserHost(win);
  return attachment=>verifyDecodedImage(attachment,host);
}

export function thumbnailDimensions(width:number,height:number):{width:number;height:number}{
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)throw new Error('Invalid thumbnail dimensions');
  const scale=Math.min(1,THUMBNAIL_EDGE/Math.max(width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}

/** Create a small static PNG preview from one previously verified attachment.
 * Do not use archive names, URLs or markup as DOM resources. The caller owns
 * the resulting Blob and any temporary URL it creates from it. */
export async function makeMediaThumbnail(attachment:InspectedAttachment,doc:Document):Promise<Blob>{
  const blob=checkedBlob(attachment);
  const win=doc.defaultView;
  if(!win||typeof win.createImageBitmap!=='function')throw new Error('Thumbnail decoding unavailable');
  const bitmap=await win.createImageBitmap(blob);
  let canvas:HTMLCanvasElement|undefined;
  try{
    assertDimensions(attachment,bitmap.width,bitmap.height);
    const size=thumbnailDimensions(bitmap.width,bitmap.height);
    canvas=doc.createElement('canvas');
    canvas.width=size.width;canvas.height=size.height;
    const context=canvas.getContext('2d');
    if(!context)throw new Error('Thumbnail rendering unavailable');
    context.drawImage(bitmap,0,0,size.width,size.height);
    const target=canvas;
    return await new Promise<Blob>((resolve,reject)=>{
      target.toBlob(result=>result?resolve(result):reject(new Error('Thumbnail encoding failed')),'image/png');
    });
  }finally{
    bitmap.close();
    if(canvas){canvas.width=0;canvas.height=0;}
  }
}
