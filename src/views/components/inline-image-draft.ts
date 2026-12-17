import type { InspectedAttachment } from '../../ai-exchange/validated-archive';

const prefix='fitness-pending-image:';
const safeName=/^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g|gif|webp)$/i;

/** Insert a standalone embed at the caret, never discard selected text. */
export function insertImageBlock(body:string,cursor:number,embed:string):{text:string;caret:number}{
  if(!Number.isInteger(cursor)||cursor<0||cursor>body.length)throw new Error('Invalid image insertion position');
  const before=body.slice(0,cursor),after=body.slice(cursor);
  const left=before?(before.endsWith('\n\n')?'':before.endsWith('\n')?'\n':'\n\n'):'';
  const right=after?(after.startsWith('\n\n')?'':after.startsWith('\n')?'\n':'\n\n'):'\n\n';
  const block=left+embed+right;
  return {text:before+block+after,caret:before.length+block.length};
}

export function canEmbedVaultImage(path:string):boolean{
  return Boolean(path)&&path.split('/').every(part=>part&&part===part.trim()&&part!=='.'&&part!=='..'&&!part.startsWith('.')&&!/[\x00-\x1f\x7f\\:\[\]#|<>?*"]/.test(part));
}
function safeAlt(value:string):string{
  return value.replace(/[\x00-\x1f\x7f\\:\[\]#|<>]/g,' ').trim();
}
export function vaultImageEmbed(path:string,alt=''):string{
  if(!canEmbedVaultImage(path))throw new Error('Image path cannot be safely embedded');
  const label=safeAlt(alt);
  return '![['+path+(label?'|'+label:'')+']]';
}
export function pendingImageEmbed(name:string,originalName:string):string{
  if(!safeName.test(name))throw new Error('Invalid pending image name');
  const alt=safeAlt(originalName);
  return '![['+prefix+name+(alt?'|'+alt:'')+']]';
}
interface Marker {name:string;alt:string;start:number;end:number}
/** Only complete standalone markers are accepted. Never write a file for an
 * edited/unknown marker or a marker within code or comments. */
function markers(body:string):Marker[]{
  const result:Marker[]=[];
  let offset=0,comment=false;
  let fence:{marker:string;length:number}|undefined;
  for(const raw of body.split('\n')){
    const line=raw.replace(/\r$/,'');
    const f=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if(f&&!comment){
      if(!fence)fence={marker:f[1][0],length:f[1].length};
      else if(f[1][0]===fence.marker&&f[1].length>=fence.length&&!f[2].trim())fence=undefined;
    }
    const wasComment=comment;
    if(!fence&&!f)for(const token of line.matchAll(/<!--|-->/g))comment=token[0]==='<!--';
    if(line.includes(prefix)){
      const match=/^( {0,3})(!\[\[fitness-pending-image:([A-Za-z0-9._-]+)(?:\|([^\]\r\n|]+))?\]\])[ \t]*$/.exec(line);
      if(f||fence||wasComment||comment||!match||!safeName.test(match[3])||line.split(prefix).length!==2)
        throw new Error('Invalid pending image marker');
      const start=offset+match[1].length;
      result.push({name:match[3],alt:match[4]??'',start,end:start+match[2].length});
    }
    offset+=raw.length+1;
  }
  return result;
}
export function selectedInlineImages(body:string,pending:ReadonlyMap<string,InspectedAttachment>):Map<string,InspectedAttachment>{
  const selected=new Map<string,InspectedAttachment>();
  for(const marker of markers(body)){
    const attachment=pending.get(marker.name);
    if(!attachment||attachment.name!==marker.name)throw new Error('Unknown pending image');
    selected.set(marker.name,attachment);
  }
  return selected;
}
export function resolveInlineImages(body:string,paths:ReadonlyMap<string,string>):string{
  let result='',end=0;
  for(const marker of markers(body)){
    const path=paths.get(marker.name);
    if(!path)throw new Error('Pending image was not stored');
    result+=body.slice(end,marker.start)+vaultImageEmbed(path,marker.alt);
    end=marker.end;
  }
  return result+body.slice(end);
}
