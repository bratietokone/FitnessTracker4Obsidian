import type { EquipmentData } from './validation';

export const EQUIPMENT_DOCUMENTS = {
  inventory:{filename:'inventory.md',format:'fitness-equipment-inventory',title:'Fitness equipment inventory'},
  locations:{filename:'locations.md',format:'fitness-training-locations',title:'Fitness training locations'},
  customCatalog:{filename:'custom-catalog.md',format:'fitness-custom-equipment-catalog',title:'Fitness custom equipment catalog'}
} as const;
export type EquipmentDocumentKey=keyof typeof EQUIPMENT_DOCUMENTS;
const fence=String.fromCharCode(96).repeat(3);
interface ManagedBlock {start:number;end:number;body:string;newline:string}

function block(markdown:string,key:EquipmentDocumentKey):ManagedBlock {
  const format=EQUIPMENT_DOCUMENTS[key].format;
  const matches:ManagedBlock[]=[];
  let active:{marker:string;start:number;bodyStart:number;managed:boolean;newline:string}|undefined;
  let offset=0;
  // Only top-level managed fences count. Never interpret examples inside a longer
  // code fence as live storage. Preserve the exact bytes surrounding the block.
  for(const raw of markdown.split('\n')){
    const line=raw.endsWith('\r')?raw.slice(0,-1):raw;
    const next=offset+raw.length+1;
    const marker=/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if(active){
      if(marker&&marker[1][0]===active.marker[0]&&marker[1].length>=active.marker.length&&!marker[2].trim()){
        if(active.managed){
          if(!line.startsWith(fence)||marker[1]!==fence)throw new Error('Invalid managed closing fence');
          matches.push({start:active.start,end:offset+line.length,body:markdown.slice(active.bodyStart,offset),newline:active.newline});
        }
        active=undefined;
      }else if(active.managed&&line.trimEnd()===fence+format){
        throw new Error('Ambiguous managed block');
      }
    }else if(marker&&!(marker[1][0]===fence[0]&&marker[2].includes(fence[0]))){
      active={marker:marker[1],start:offset,bodyStart:next,managed:line.trimEnd()===fence+format,
        newline:raw.endsWith('\r')?'\r\n':'\n'};
    }
    offset=next;
  }
  if(active?.managed||matches.length!==1)throw new Error('Expected exactly one '+format+' block');
  return matches[0];
}
/** JSON.parse has already validated syntax. Reject duplicate object keys rather
 * than silently keeping the last occurrence (including escaped equivalents). */
function rejectDuplicateKeys(source:string):void {
  const tokens=/"(?:\\[\s\S]|[^"\\])*"|[{}[\]:,]/g;
  const stack:(Set<string>|null)[]=[];
  for(const match of source.matchAll(tokens)){
    const token=match[0];
    if(token==='{')stack.push(new Set());
    else if(token==='[')stack.push(null);
    else if(token==='}'||token===']')stack.pop();
    else if(token.startsWith('"')){
      let end=match.index+token.length;
      while(end<source.length&&/\s/.test(source[end]))end++;
      if(source[end]!==':')continue;
      const keys=stack[stack.length-1],key:unknown=JSON.parse(token);
      if(!keys||typeof key!=='string')throw new Error('Invalid managed JSON key');
      if(keys.has(key))throw new Error('Duplicate managed JSON key: '+key);
      keys.add(key);
    }
  }
}
/** Parsing only; the store validates all three documents together before use. */
export function parseEquipmentMarkdown(markdown:string,key:EquipmentDocumentKey):unknown {
  const body=block(markdown,key).body;
  const parsed:unknown=JSON.parse(body);
  rejectDuplicateKeys(body);
  return parsed;
}
function render<K extends EquipmentDocumentKey>(key:K,data:EquipmentData[K],newline='\n'):string {
  return [fence+EQUIPMENT_DOCUMENTS[key].format,JSON.stringify(data,null,2),fence].join('\n').replace(/\n/g,newline);
}
export function equipmentMarkdown<K extends EquipmentDocumentKey>(key:K,data:EquipmentData[K]):string {
  const doc=EQUIPMENT_DOCUMENTS[key];
  return ['---','type: '+doc.format,'---','','# '+doc.title,'',render(key,data),''].join('\n');
}
/** Only the existing managed region changes, including in CRLF notes. */
export function updateEquipmentMarkdown<K extends EquipmentDocumentKey>(markdown:string,key:K,data:EquipmentData[K]):string {
  parseEquipmentMarkdown(markdown,key);
  const match=block(markdown,key);
  return markdown.slice(0,match.start)+render(key,data,match.newline)+markdown.slice(match.end);
}
