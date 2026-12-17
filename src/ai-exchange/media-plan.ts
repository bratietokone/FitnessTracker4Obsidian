import { exerciseKey, type ExerciseCard } from '../domain/exercise';
import type { TrainingProgram } from '../domain/types';
import type { BoundMediaResponse } from './media-response';
import type { ExerciseMediaReferences } from './media-references';
import type { InspectedAttachment } from './validated-archive';
import { reviewResponse, planImport, type ImportReview, type ImportChoices, type ImportPlan } from './review';

type Proposal=BoundMediaResponse['exercises'][number];
export interface MediaReview {
  review:ImportReview;
  source:BoundMediaResponse;
}
export interface MediaChoices extends ImportChoices {
  mainImages?:ReadonlyMap<string,'keep'|'use'>;
}
type Selection={proposal:Proposal;main?:string;inline:boolean};
export interface MediaPlan {
  /** Text projection only. Never pass this to a vault writer. */
  textPlan:ImportPlan;
  selected:ReadonlyMap<string,InspectedAttachment>;
  selections:ReadonlyMap<string,Selection>;
}
function proposalKey(item:Proposal):string{
  return exerciseKey(item.proposal.operation==='create'?item.proposal.card.id:item.proposal.id);
}
function replaceInline(body:string,media:ExerciseMediaReferences,replace:(ref:ExerciseMediaReferences['inlineImages'][number])=>string):string{
  let result='',end=0;
  for(const ref of media.inlineImages){
    if(ref.start<end||body.slice(ref.start,ref.end)!=='!['+ref.alt+']('+ref.path+')')throw new Error('Image expression changed since binding');
    result+=body.slice(end,ref.start)+replace(ref);end=ref.end;
  }
  return result+body.slice(end);
}
/** Project unresolved image markup to plain preview text for the existing
 * exercise/program conflict engine. Actual body is restored only in resolution. */
export function reviewMediaResponse(source:BoundMediaResponse,cards:readonly ExerciseCard[],programs:readonly TrainingProgram[]):MediaReview{
  const exercises=source.exercises.map(({proposal,media})=>{
    if(proposal.operation==='create')return {...proposal,card:{...proposal.card,body:replaceInline(proposal.card.body,media,ref=>ref.alt)}};
    const changes={...proposal.changes};
    if(changes.body!==undefined)changes.body=replaceInline(changes.body,media,ref=>ref.alt);
    return {...proposal,changes};
  });
  return {source,review:reviewResponse({...source.metadata,exercises},cards,programs)};
}

/** Resolve card decisions first, and collect only media for cards being written.
 * New cards default to their proposed cover; existing cards default to keep.
 * Inline images are part of the explicitly selected description update. */
export function planMediaImport(prepared:MediaReview,choices:MediaChoices={}):MediaPlan{
  const textPlan=planImport(prepared.review,choices);
  const items=new Map(prepared.source.exercises.map(item=>[proposalKey(item),item]));
  const selections=new Map<string,Selection>(),selected=new Map<string,InspectedAttachment>();
  const choose=(card:ExerciseCard,creating:boolean)=>{
    const key=exerciseKey(card.id),item=items.get(key);
    if(!item)throw new Error('Missing media proposal: '+card.id);
    const requested=choices.mainImages?.get(key);
    if(requested!==undefined&&requested!=='keep'&&requested!=='use')throw new Error('Invalid image decision: '+key);
    if(requested!==undefined&&!item.media.mainImage)throw new Error('No proposed main image: '+key);
    const main=(requested??(creating?'use':'keep'))==='use'?item.media.mainImage:undefined;
    const inline=item.media.inlineImages.length>0;
    for(const path of [...(main?[main]:[]),...(inline?item.media.inlineImages.map(ref=>ref.path):[])]){
      const attachment=prepared.source.attachments.get(path);
      if(!attachment)throw new Error('Missing selected attachment: '+path);
      selected.set(path,attachment);
    }
    selections.set(key,{proposal:item,main,inline});
  };
  for(const card of textPlan.creates)choose(card,true);
  for(const change of textPlan.updates)choose(change.after,false);
  for(const key of choices.mainImages?.keys()??[]){
    if(!selections.has(key))throw new Error('Image decision for unselected exercise: '+key);
  }
  return {textPlan,selected,selections};
}
function segments(path:string):string[]{
  const parts=path.split('/');
  if(parts.some(part=>!part||part==='.'||part==='..'||/[\x00-\x1f\x7f\\#\[\]|]/.test(part)))throw new Error('Unsafe local image or card path');
  return parts;
}
function relativeLink(cardPath:string,imagePath:string):string{
  const from=segments(cardPath).slice(0,-1),to=segments(imagePath);
  let common=0;
  while(common<from.length&&common<to.length&&from[common]===to[common])common++;
  return [...from.slice(common).map(()=> '..'),...to.slice(common).map(part=>encodeURIComponent(part).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()))].join('/');
}
/** Resolve only with actual managed attachment paths and reviewed card paths.
 * The caller must preflight destinations and recheck paths before writes.
 * Preserve alt text, original prose and all non-image fields. */
export function resolveMediaPlan(mediaPlan:MediaPlan,localPaths:ReadonlyMap<string,string>,cardPaths:ReadonlyMap<string,string>,exerciseFolder:string):ImportPlan{
  const prefix=exerciseFolder+'/attachments/';
  segments(exerciseFolder);
  const local=(path:string):string=>{
    const value=localPaths.get(path);
    if(!mediaPlan.selected.has(path)||!value||!value.startsWith(prefix)||!/^[-A-Za-z0-9._]+\.(?:png|jpe?g|gif|webp)$/i.test(value.slice(prefix.length)))throw new Error('Missing or unsafe resolved attachment: '+path);
    segments(value);return value;
  };
  for(const path of mediaPlan.selected.keys())local(path);
  const convert=(card:ExerciseCard):ExerciseCard=>{
    const key=exerciseKey(card.id),selection=mediaPlan.selections.get(key);
    if(!selection)throw new Error('Missing media selection: '+key);
    const result={...card};
    if(selection.main)result.image='[['+local(selection.main)+']]';
    if(selection.inline){
      const target=cardPaths.get(key);
      if(!target||!target.startsWith(exerciseFolder+'/')||!/\.md$/i.test(target))throw new Error('Missing reviewed card path: '+key);
      const item=selection.proposal;
      const body=item.proposal.operation==='create'?item.proposal.card.body:item.proposal.changes.body;
      if(body===undefined)throw new Error('Missing original description: '+key);
      result.body=replaceInline(body,item.media,ref=>'!['+ref.alt+']('+relativeLink(target,local(ref.path))+')');
    }
    return result;
  };
  const updates=mediaPlan.textPlan.updates.map(change=>({before:change.before,after:convert(change.after)}))
    .filter(change=>JSON.stringify(change.before)!==JSON.stringify(change.after));
  return {...mediaPlan.textPlan,creates:mediaPlan.textPlan.creates.map(convert),updates};
}
