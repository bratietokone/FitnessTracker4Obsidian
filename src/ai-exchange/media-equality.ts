import type { App, TFile } from 'obsidian';

/** Exact byte equality, shared by review and managed attachment storage. */
export function sameImageBytes(a:Uint8Array,b:Uint8Array):boolean{
  return a.length===b.length&&a.every((byte,i)=>byte===b[i]);
}

/** Compare only the explicitly resolved current cover, never search the vault.
 * Size is a fast rejection, not proof of equality. If the file changed or
 * cannot be read, do not claim that the two images are identical. */
export async function matchesCurrentImage(vault:Pick<App['vault'],'readBinary'|'getAbstractFileByPath'>,file:TFile,proposed:Uint8Array):Promise<boolean>{
  const path=file.path,mtime=file.stat.mtime,size=file.stat.size;
  if(size!==proposed.length||vault.getAbstractFileByPath(path)!==file)return false;
  try{
    const bytes=new Uint8Array(await vault.readBinary(file));
    return file.path===path&&file.stat.mtime===mtime&&file.stat.size===size&&
      vault.getAbstractFileByPath(path)===file&&sameImageBytes(bytes,proposed);
  }catch{return false;}
}
