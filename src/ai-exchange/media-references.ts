/** Archive paths are NOT vault paths. Keep one grammar for the ZIP reader
 * and the response reference parser; compare actual entries case-sensitively. */
export function isAttachmentPath(path:string):boolean {
  return path.startsWith('attachments/')&&/^attachments\/[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(png|jpe?g|webp|gif)$/i.test(path);
}
export interface InlineImageReference {
  path:string;
  alt:string;
  /** UTF-16 offsets of the exact image expression, excluding line whitespace. */
  start:number;
  end:number;
}
export interface ExerciseMediaReferences {
  mainImage?:string;
  inlineImages:InlineImageReference[];
}

export function readMainImage(value:unknown):string|undefined {
  if(value===undefined)return undefined;
  if(typeof value!=='string'||!isAttachmentPath(value))throw new Error('Invalid archive image reference');
  return value;
}

/** Reserved archive references must not leak into the existing text-only path. */
export function assertTextOnlyDescription(body:string):void {
  if(/!\[[^\]\r\n]*\]\(\s*<?attachments\/|!\[\[\s*attachments\//i.test(body))
    throw new Error('Archive image references require a ZIP response');
}

/** Deliberately narrow portable exchange syntax: one image expression per line.
 * No general Markdown parsing or HTML rendering. Native notes are not limited.
 * Reject ambiguous image markup rather than guessing what the AI intended.
 */
export function readInlineImages(body:string):InlineImageReference[]{
  const references:InlineImageReference[]=[];
  let offset=0;
  let fence:{marker:string;length:number}|undefined;
  for(const raw of body.split('\n')){
    const line=raw.replace(/\r$/,'');
    const marker=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if(marker){
      if(!fence)fence={marker:marker[1][0],length:marker[1].length};
      else if(marker[1][0]===fence.marker&&marker[1].length>=fence.length&&!marker[2].trim())fence=undefined;
    }
    const match=/^( {0,3})(!\[([^\[\]\\<>\r\n]*)\]\(([^()\s]+)\))[ \t]*$/.exec(line);
    if(match&&!fence&&!marker&&isAttachmentPath(match[4])){
      const start=offset+match[1].length;
      references.push({path:match[4],alt:match[3],start,end:start+match[2].length});
    }else if(/!\[|attachments\/|<\s*(?:img|picture|source|svg|iframe|object|embed|video|audio)\b/i.test(line)){
      throw new Error('Unsupported or ambiguous image reference in exercise description; use ![alt](attachments/filename) on its own line');
    }
    offset+=raw.length+1;
  }
  return references;
}
