import { TFile, type App } from 'obsidian';
import type { FitnessRepository } from '../domain/repository';
import type { ExerciseCard } from '../domain/exercise';
import { isValidVaultFolder, isVaultFileInFolder } from '../storage/paths';
import { prepareContext, type PreparedContext } from './context';
import { taskDefaults } from './task-profiles';
import { ZIP_LIMITS } from './archive-reader';
import { inspectImage } from './media-inspection';
import { prepareLibraryMedia, type PreparedLibraryMedia, type LocalExportResolver, type ExportImage } from './media-export';
import type { InspectedAttachment } from './validated-archive';

type Entry={exercise:ExerciseCard;file:TFile};
type Repository=Pick<FitnessRepository,'readExercises'|'getFolder'>;
type Library=NonNullable<PreparedContext['library']>;
type Verify=(attachment:InspectedAttachment)=>Promise<void>;
interface FileStamp {file:TFile;path:string;size:number;mtime:number}

function stamp(file:TFile):FileStamp{
  return {file,path:file.path,size:file.stat.size,mtime:file.stat.mtime};
}
function current(app:App,saved:FileStamp):boolean{
  const {file,path,size,mtime}=saved;
  return file.path===path&&file.stat.size===size&&file.stat.mtime===mtime&&app.vault.getAbstractFileByPath(path)===file;
}
function allowedPath(path:string,config:string):boolean{
  const parts=path.split('/');
  const name=parts.pop()??'';
  if(!name||name.startsWith('.')||!/\.(png|jpe?g|gif|webp)$/i.test(name)||/[\x00-\x1f\x7f\\:<>|?*"]/.test(name))return false;
  const dir=parts.join('/');
  if(!dir)return path!==config;
  return isValidVaultFolder(dir,config);
}
function relativePath(source:string,reference:string):string|undefined{
  const parts=source.split('/').slice(0,-1);
  for(const part of reference.split('/')){
    if(part==='.')continue;
    if(part==='..'){if(!parts.length)return undefined;parts.pop();}
    else if(!part)return undefined;
    else parts.push(part);
  }
  return parts.join('/');
}

/** Resolve from an explicitly selected exercise, never enumerate vault images.
 * Relative destinations are normalized within the vault; explicit relative
 * references never fall back to a different file by basename. */
export function vaultMediaResolver(app:App,sourcePaths:ReadonlySet<string>,verify:Verify,active:()=>boolean=()=>true):{resolve:LocalExportResolver;assertCurrent:()=>void}{
  const observed=new Map<string,FileStamp>();
  const cache=new Map<string,Promise<ExportImage|undefined>>();
  // Retain only the in-flight read; the media projection owns retained bytes.
  const resolve:LocalExportResolver=async(reference,sourcePath)=>{
    if(!active()||!sourcePaths.has(sourcePath)||!reference||/^[\\/]|^[a-z][a-z0-9+.-]*:|[\x00-\x1f\x7f\\:#?<>|]/i.test(reference))return undefined;
    const relative=relativePath(sourcePath,reference);
    if(!relative)return undefined;
    const explicitRelative=reference.startsWith('./')||reference.startsWith('../');
    const config=app.vault.configDir;
    if(!allowedPath(relative,config)&&explicitRelative)return undefined;
    const local=allowedPath(relative,config)?app.vault.getAbstractFileByPath(relative):null;
    const root=!explicitRelative&&allowedPath(reference,config)?app.vault.getAbstractFileByPath(reference):null;
    // Do not export an arbitrarily chosen file when different plausible
    // local destinations disagree. In particular a relative path can
    // shadow a literal vault path, or disagree with Obsidian's resolver.
    // An explicit ./ or ../ path is already unambiguous and never falls back.
    const native=explicitRelative?null:app.metadataCache.getFirstLinkpathDest(reference,sourcePath);
    const candidates=[...new Set([local,root,native].filter(candidate=>candidate!=null))];
    if(candidates.length!==1)return undefined;
    const target=candidates[0];
    if(!(target instanceof TFile)||!allowedPath(target.path,config)||target.stat.size<=0||target.stat.size>ZIP_LIMITS.imageBytes)return undefined;
    const path=target.path,previous=observed.get(path);
    if(previous&&!current(app,previous))return undefined;
    const pending=cache.get(path);
    if(pending)return pending;
    const saved=stamp(target);
    const read=(async():Promise<ExportImage|undefined>=>{
      try{
        if(!active()||!current(app,saved))return undefined;
        const bytes=new Uint8Array(await app.vault.readBinary(target));
        if(!active()||!current(app,saved)||bytes.length!==saved.size)return undefined;
        const info=inspectImage(target.name,bytes);
        await verify({name:target.name,bytes:new Uint8Array(bytes),info});
        if(!active()||!current(app,saved))return undefined;
        observed.set(path,saved);
        return {key:path,name:target.name,bytes};
      }catch{return undefined;}
    })();
    cache.set(path,read);
    try{return await read;}finally{cache.delete(path);}
  };
  return {resolve,assertCurrent(){
    for(const saved of observed.values())if(!current(app,saved))throw new Error('Image changed since export preview');
  }};
}
function signature(entries:readonly Entry[]):string{
  return JSON.stringify(entries.map(e=>({path:e.file.path,exercise:e.exercise})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0));
}
export interface VaultMediaPreview {
  readonly media:PreparedLibraryMedia;
  /** Bind prepared bytes to the actual export context after checking the
   * selected library and resolved local files have not changed. */
  bind(library:Library,entries:readonly Entry[]):PreparedLibraryMedia;
}
export async function prepareVaultMediaPreview(app:App,repo:Repository,level:'short'|'full',verify:Verify,active:()=>boolean):Promise<VaultMediaPreview>{
  const folder=repo.getFolder('exercisesFolder');
  const entries=await repo.readExercises();
  const original=signature(entries),notes=entries.map(e=>stamp(e.file));
  const assertCurrent=()=>{
    if(!active()||repo.getFolder('exercisesFolder')!==folder||notes.some(note=>!isVaultFileInFolder(note.path,folder,app.vault.configDir)||!current(app,note)))
      throw new Error('Library changed since export preview');
  };
  assertCurrent();
  const context=prepareContext('library',{...taskDefaults('library'),library:level},{today:'2000-01-01',exercises:entries.map(e=>e.exercise)});
  if(!context.library)throw new Error('Library unavailable');
  const resolver=vaultMediaResolver(app,new Set(notes.map(note=>note.path)),verify,active);
  const media=await prepareLibraryMedia(context.library,entries.map(e=>({card:e.exercise,path:e.file.path})),resolver.resolve);
  assertCurrent();resolver.assertCurrent();
  return {media,bind(library,latest){
    assertCurrent();resolver.assertCurrent();
    if(signature(latest)!==original||JSON.stringify(library)!==JSON.stringify(media.sourceLibrary))
      throw new Error('Library changed since export preview');
    return {...media,sourceLibrary:library};
  }};
}
