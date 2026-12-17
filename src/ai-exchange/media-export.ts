import type { ExerciseCard } from '../domain/exercise';
import type { PreparedContext } from './context';
import { ZIP_LIMITS } from './archive-reader';
import { inspectImage } from './media-inspection';
import { sameImageBytes } from './media-equality';

type Library=NonNullable<PreparedContext['library']>;
export interface LibraryMediaSource {card:ExerciseCard;path:string}
export interface ExportImage {key:string;name:string;bytes:Uint8Array}
/** The adapter must resolve only the explicit reference from its source note,
 * within the local vault. No network, arbitrary attachment scan or writes. */
export type LocalExportResolver=(reference:string,sourcePath:string)=>Promise<ExportImage|undefined>;
export interface ExportAttachment {name:string;bytes:Uint8Array}
export interface PreparedLibraryMedia {
  readonly sourceLibrary:Library;
  readonly library:Library;
  readonly attachments:readonly ExportAttachment[];
  readonly bytes:number;
  /** Number of omitted image occurrences, not unique files. */
  readonly omitted:number;
}
interface Reference {target:string;alt:string;start:number;end:number;literal:boolean}

/** Conservative native note subset: standalone wiki and standard Markdown
 * image expressions, excluding code, blockquotes and HTML comments. */
function references(body:string):{refs:Reference[];unsupported:number}{
  const refs:Reference[]=[];
  let offset=0,unsupported=0,comment=false;
  let fence:{marker:string;length:number}|undefined;
  for(const raw of body.split('\n')){
    const line=raw.replace(/\r$/,'');
    const marker=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if(marker&&!comment){
      if(!fence)fence={marker:marker[1][0],length:marker[1].length};
      else if(marker[1][0]===fence.marker&&marker[1].length>=fence.length&&!marker[2].trim())fence=undefined;
      offset+=raw.length+1;continue;
    }
    if(fence){offset+=raw.length+1;continue;}
    const wasComment=comment;
    for(const token of line.matchAll(/<!--|-->/g))comment=token[0]==='<!--';
    if(wasComment||comment||line.includes('<!--')||line.includes('-->')){
      offset+=raw.length+1;continue;
    }
    const wiki=/^( {0,3})(!\[\[([^\]\r\n|]+)(?:\|([^\]\r\n]*))?\]\])[ \t]*$/.exec(line);
    const md=/^( {0,3})(!\[([^\[\]\\<>\r\n]*)\]\((?:<([^<>\r\n]+)>|([^()\s]+))\))[ \t]*$/.exec(line);
    if(wiki||md){
      const match=wiki??md;
      if(!match)throw new Error('Missing image match');
      // Obsidian wiki embed aliases can also be display sizes, not captions.
      const alt=wiki?(wiki[4]&&!/^\d+(?:x\d+)?$/.test(wiki[4])?wiki[4]:''):(md?.[3]??'');
      const target=wiki?wiki[3]:(md?.[4]??md?.[5]??'');
      const start=offset+match[1].length;
      refs.push({target,alt:alt.replace(/[\[\]\\<>\r\n]/g,' ').trim(),start,end:start+match[2].length,literal:!!wiki});
    }else if(!/^(?: {4}|\t)/.test(line)){
      // Do not guess at complex Markdown, HTML, nested or mixed-in-line
      // image syntax. Preserve it as original text, but report omissions.
      unsupported+=(line.match(/!\[|<\s*(?:img|picture|source|svg)\b/gi)??[]).length;
    }
    offset+=raw.length+1;
  }
  return {refs,unsupported};
}

/** Wiki/cover paths are literal vault names; Markdown destinations may
 * use URI escaping. Never decode a literal filename into a different file.
 * Refuse a URL, absolute OS path, control character or ambiguous separator. */
export function localExportReference(reference:string,literal=false):string|undefined{
  const wiki=/^!?\[\[([\s\S]+)\]\]$/.exec(reference.trim());
  let path=(wiki?wiki[1].split('|')[0]:literal?reference.split('|')[0]:reference).trim();
  if(!wiki&&!literal){
    try{path=decodeURIComponent(path);}catch{return undefined;}
  }
  if(!path||/^[a-z][a-z0-9+.-]*:/i.test(path)||/^[\\/]/.test(path)||/[\x00-\x1f\x7f\\:#?<>|]/.test(path))return undefined;
  return path;
}
function omittedText(alt:string):string{return alt?'[Image omitted: '+alt+']':'[Image omitted]';}

/** Prepare an independent export projection. Deterministic encounter order
 * (stable exercise ID, main image, then description order), portable names,
 * and exact-byte deduplication. No source card is modified. */
export async function prepareLibraryMedia(library:Library,sources:readonly LibraryMediaSource[],resolve:LocalExportResolver):Promise<PreparedLibraryMedia>{
  const byId=new Map<string,LibraryMediaSource>();
  for(const source of sources){
    if(byId.has(source.card.id))throw new Error('Duplicate media source: '+source.card.id);
    byId.set(source.card.id,source);
  }
  const attachments:ExportAttachment[]=[];
  const fileCache=new Map<string,string|undefined>();
  const referenceCache=new Map<string,string|undefined>();
  const hashes=new Map<string,ExportAttachment>();
  let bytes=0,omitted=0;
  async function include(target:string,sourcePath:string,literal:boolean):Promise<string|undefined>{
    const reference=localExportReference(target,literal);
    if(!reference)return undefined;
    const cacheKey=JSON.stringify([sourcePath,reference]);
    if(referenceCache.has(cacheKey))return referenceCache.get(cacheKey);
    let result:string|undefined;
    try{
      const image=await resolve(reference,sourcePath);
      if(image){
        if(fileCache.has(image.key))result=fileCache.get(image.key);
        else{
          const content=new Uint8Array(image.bytes);
          const info=inspectImage(image.name,content);
          const digest=await globalThis.crypto.subtle.digest('SHA-256',content.buffer);
          const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
          const previous=hashes.get(hash);
          if(previous&&sameImageBytes(previous.bytes,content))result=previous.name;
          else if(!previous&&attachments.length<ZIP_LIMITS.attachments&&bytes+content.length<=ZIP_LIMITS.inflatedBytes){
            const ext=info.format==='jpeg'?'jpg':info.format;
            result='attachments/image-'+String(attachments.length+1).padStart(4,'0')+'.'+ext;
            const file={name:result,bytes:content};
            attachments.push(file);hashes.set(hash,file);bytes+=content.length;
          }
          fileCache.set(image.key,result);
        }
      }
    }catch{/* Unavailable, unsupported or invalid images are omitted. */}
    referenceCache.set(cacheKey,result);
    return result;
  }
  const projected=new Map<string,Library['exercises'][number]>();
  const sorted=[...library.exercises].sort((a,b)=>a.exercise_id<b.exercise_id?-1:a.exercise_id>b.exercise_id?1:0);
  for(const entry of sorted){
    const source=byId.get(entry.exercise_id);
    if(!source)throw new Error('Missing exercise media source: '+entry.exercise_id);
    const card=source.card;
    const next={...entry};
    // An explicit main image is distinct from inline images, including the
    // native viewer's fallback to an embedded image when no cover is set.
    if(card.image){
      const image=await include(card.image,source.path,true);
      if(image)next.image=image;else omitted++;
    }
    const scan=references(card.body);
    omitted+=scan.unsupported;
    const inline:{path:string;alt:string}[]=[];
    let body='',end=0;
    for(const ref of scan.refs){
      const path=await include(ref.target,source.path,ref.literal);
      body+=card.body.slice(end,ref.start);
      if(path){body+='!['+ref.alt+']('+path+')';inline.push({path,alt:ref.alt});}
      else{body+=omittedText(ref.alt);omitted++;}
      end=ref.end;
    }
    if(library.level==='full')next.description=body+card.body.slice(end);
    else if(inline.length)next.additional_images=inline;
    projected.set(entry.exercise_id,next);
  }
  return {sourceLibrary:library,library:{...library,exercises:library.exercises.map(entry=>{
    const value=projected.get(entry.exercise_id);
    if(!value)throw new Error('Missing projected media source');
    return value;
  })},attachments,bytes,omitted};
}
