import type { App, TFile } from 'obsidian';
import type { FitnessRepository } from '../domain/repository';
import type { InspectedAttachment } from './validated-archive';
import { inspectImage, type MediaFormat } from './media-inspection';

type Repository=Pick<FitnessRepository,'getFolder'|'addExerciseImage'>;
export interface StoredMedia {
  paths:Map<string,string>;
  created:string[];
  reused:string[];
}
export class MediaStorageError extends Error {
  constructor(public readonly completed:StoredMedia,cause:unknown){
    super('Attachment storage stopped. Completed files: '+completed.created.join(', ')+'; '+String(cause));
    this.name='MediaStorageError';
  }
}
function formatOf(path:string):MediaFormat|undefined{
  const ext=path.split('.').pop()?.toLowerCase();
  if(ext==='jpg'||ext==='jpeg')return 'jpeg';
  if(ext==='png'||ext==='gif'||ext==='webp')return ext;
  return undefined;
}
function equal(a:Uint8Array,b:Uint8Array):boolean{
  return a.length===b.length&&a.every((byte,i)=>byte===b[i]);
}
async function hash(bytes:Uint8Array):Promise<string>{
  // Portable Web Crypto, no Node runtime APIs. Fail closed if unavailable.
  const digest=await globalThis.crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
interface Group {bytes:Uint8Array;format:MediaFormat;name:string;names:string[];file?:TFile}
function directPath(path:string,prefix:string):boolean{
  return path.startsWith(prefix)&&/^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|gif|webp)$/i.test(path.slice(prefix.length));
}

/** Storage primitive for a CONFIRMED, decoded selection, not an import entry
 * point. Caller must perform decoding and stale review preflight first.
 * Only direct managed attachments are candidates. Never overwrite/delete. */
export async function storeSelectedMedia(app:Pick<App,'vault'>,repo:Repository,expectedFolder:string,selected:ReadonlyMap<string,InspectedAttachment>):Promise<StoredMedia>{
  const done:StoredMedia={paths:new Map(),created:[],reused:[]};
  const prefix=expectedFolder+'/attachments/';
  const assertFolder=()=>{
    if(repo.getFolder('exercisesFolder')!==expectedFolder||/[\x00-\x1f\x7f\\#\[\]|]/.test(expectedFolder))
      throw new Error('Exercise image storage folder changed or cannot be linked safely');
  };
  try{
    assertFolder();
    if(!selected.size)return done;
    const groups=new Map<string,Group>();
    for(const [name,attachment] of selected){
      if(name!==attachment.name)throw new Error('Attachment identity mismatch');
      // Snapshot the selected bytes before asynchronous work; re-inspect them.
      const bytes=new Uint8Array(attachment.bytes);
      const info=inspectImage(name,bytes);
      if(JSON.stringify(info)!==JSON.stringify(attachment.info))throw new Error('Attachment changed since inspection');
      const key=await hash(bytes),old=groups.get(key);
      if(old){
        if(!equal(old.bytes,bytes)||old.format!==info.format)throw new Error('Attachment hash collision');
        old.names.push(name);
      }else groups.set(key,{bytes,format:info.format,name,names:[name]});
    }
    assertFolder();
    // Scan only managed direct candidates of a matching size/format, once.
    const sizes=new Set([...groups.values()].map(group=>group.format+':'+group.bytes.length));
    const candidates=app.vault.getFiles().filter(file=>directPath(file.path,prefix)&&sizes.has(formatOf(file.path)+':'+file.stat.size))
      .sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    for(const file of candidates){
      assertFolder();
      const path=file.path;
      if(app.vault.getAbstractFileByPath(path)!==file)continue;
      const bytes=new Uint8Array(await app.vault.readBinary(file));
      assertFolder();
      if(file.path!==path||app.vault.getAbstractFileByPath(path)!==file)throw new Error('Attachment moved during inspection');
      const group=groups.get(await hash(bytes));
      if(group&&group.format===formatOf(path)&&equal(group.bytes,bytes)&&!group.file)group.file=file;
    }
    for(const group of groups.values()){
      assertFolder();
      let path:string;
      if(group.file){
        const file=group.file,original=file.path;
        if(!directPath(original,prefix)||app.vault.getAbstractFileByPath(original)!==file)throw new Error('Reusable attachment moved');
        const bytes=new Uint8Array(await app.vault.readBinary(file));
        assertFolder();
        if(file.path!==original||app.vault.getAbstractFileByPath(original)!==file||!equal(group.bytes,bytes))throw new Error('Reusable attachment changed');
        path=original;done.reused.push(path);
      }else{
        const file=await repo.addExerciseImage(group.name,new Uint8Array(group.bytes).buffer,expectedFolder);
        path=file.path;done.created.push(path);
        assertFolder();
        if(!directPath(path,prefix)||app.vault.getAbstractFileByPath(path)!==file)throw new Error('Created attachment path changed');
      }
      for(const name of group.names)done.paths.set(name,path);
    }
    return done;
  }catch(error){
    if(done.created.length)throw new MediaStorageError(done,error);
    throw error;
  }
}
