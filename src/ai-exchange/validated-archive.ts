import { readResponseArchive } from './archive-reader';
import { inspectImage, type MediaInfo } from './media-inspection';

export interface InspectedAttachment {
  name:string;
  bytes:Uint8Array;
  info:MediaInfo;
}
export interface InspectedResponseArchive {
  markdown:string;
  attachments:ReadonlyMap<string,InspectedAttachment>;
}

/** All entries must pass structural checks. No decoding, reference resolution,
 * preview or vault I/O here. This is not yet a complete import boundary. */
export function inspectResponseArchive(input:Uint8Array):InspectedResponseArchive {
  const archive=readResponseArchive(input);
  const attachments=new Map<string,InspectedAttachment>();
  for(const [name,bytes] of archive.attachments){
    try{attachments.set(name,{name,bytes,info:inspectImage(name,bytes)});}
    catch(error){throw new Error('Invalid attachment '+name+': '+String(error));}
  }
  return {markdown:archive.markdown,attachments};
}
