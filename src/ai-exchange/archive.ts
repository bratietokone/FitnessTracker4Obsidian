import { zipSync, type Zippable } from 'fflate';

export type PackageFile=
  | {name:string;text:string}
  | {name:string;bytes:Uint8Array};

/** Local ZIP transport for generated files only. No filesystem or Node APIs. */
export function createZip(files:readonly PackageFile[]):Blob {
  const entries:Zippable=Object.create(null);
  const names=new Set<string>();
  const encoder=new TextEncoder();
  for(const file of files){
    // Technical package filenames are portable ASCII paths, never vault paths.
    if(!file.name.split('/').every(part=>/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(part)&&!part.endsWith('.')))
      throw new Error('Invalid archive entry name: '+file.name);
    const key=file.name.toLowerCase();
    if(names.has(key))throw new Error('Duplicate archive entry name: '+file.name);
    // Reject file/folder collisions rather than creating ambiguous archives.
    if([...names].some(name=>name.startsWith(key+'/')||key.startsWith(name+'/')))
      throw new Error('Conflicting archive entry name: '+file.name);
    names.add(key);
    entries[file.name]='text' in file?encoder.encode(file.text):file.bytes;
  }
  // A fixed timestamp avoids leaking local filesystem metadata.
  const bytes=zipSync(entries,{level:6,mtime:new Date(2000,0,1)});
  return new Blob([new Uint8Array(bytes).buffer],{type:'application/zip'});
}
