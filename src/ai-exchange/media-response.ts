import { parseMediaResponse, type ParsedMediaResponse } from './response';
import { inspectResponseArchive, type InspectedAttachment } from './validated-archive';

/** All paths have exact inspected attachments, but pixel decoding, review and
 * conversion to local paths are still required. Not a native AiResponse. */
export interface BoundMediaResponse extends ParsedMediaResponse {
  attachments:ReadonlyMap<string,InspectedAttachment>;
}

/** Pure transport + v2 + reference binding. No vault or network access.
 * Every archive image must be referenced; repeated references share bytes. */
export function readMediaResponse(input:Uint8Array):BoundMediaResponse {
  const archive=inspectResponseArchive(input);
  const parsed=parseMediaResponse(archive.markdown);
  const used=new Set<string>();
  for(const {media} of parsed.exercises){
    for(const path of [...(media.mainImage?[media.mainImage]:[]),...media.inlineImages.map(ref=>ref.path)]){
      if(!archive.attachments.has(path))throw new Error('Missing archive attachment: '+path);
      used.add(path);
    }
  }
  for(const path of archive.attachments.keys()){
    if(!used.has(path))throw new Error('Unreferenced archive attachment: '+path);
  }
  return {...parsed,attachments:archive.attachments};
}
