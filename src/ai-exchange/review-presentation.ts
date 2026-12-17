import type { ExerciseReview, ImportPlan } from './review';
import type { ExerciseCard } from '../domain/exercise';
import type { TrainingProgram, Workout } from '../domain/types';

const fields=['title','aliases','category','primaryMuscles','secondaryMuscles','equipment','body'] as const;
export type ReviewField=typeof fields[number];
export type ReviewValue=ExerciseCard[ReviewField];
export interface FieldDifference {field:ReviewField;before:ReviewValue;after:ReviewValue;compare:boolean}

/** Presentation-only equality: array order matters, object property order
 * does not. Undefined optional properties are equivalent to omission. */
export function sameReviewValue(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(Array.isArray(a)||Array.isArray(b))
    return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,i)=>sameReviewValue(value,b[i]));
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const left=a as Record<string,unknown>,right=b as Record<string,unknown>;
  const keys=Object.keys(left).filter(key=>left[key]!==undefined);
  return keys.length===Object.keys(right).filter(key=>right[key]!==undefined).length&&keys.every(key=>sameReviewValue(left[key],right[key]));
}

export function exerciseDifferences(item:ExerciseReview,hasInlineImages=false):FieldDifference[]{
  const proposal=item.proposal;
  if(!proposal)return [];
  const values=proposal.operation==='create'?proposal.card:proposal.changes;
  const compare=proposal.operation==='update'&&!!item.existing;
  return fields.flatMap(field=>{
    if(!Object.prototype.hasOwnProperty.call(values,field))return [];
    const after=values[field],before=compare?item.existing?.[field]:undefined;
    if(compare){
      // A projected inline image can have the same visible alt text while
      // its actual attachment changes. Always surface the description.
      if(sameReviewValue(before,after)&&!(field==='body'&&hasInlineImages))return [];
    }else if(proposal.operation==='create'&&(field==='title'||after===undefined||after===''||Array.isArray(after)&&!after.length))return [];
    return [{field,before,after,compare}];
  });
}
export function isMainImageOnly(item:ExerciseReview,mainImage?:string,hasInlineImages=false):boolean{
  return !!mainImage&&!hasInlineImages&&!!item.existing&&item.proposal?.operation==='update'&&
    Object.keys(item.proposal.changes).length===0&&item.options.some(choice=>choice.action==='update')&&
    item.defaultChoice?.action==='reuse';
}

export interface DayDifference {
  id:string;before?:Workout;after?:Workout;
  beforeIndex?:number;afterIndex?:number;
  kind:'added'|'removed'|'changed'|'moved'|'unchanged';
}
/** Match by stable workout ID, not title or position. Never infer a rename
 * from similar text; an unfamiliar ID is a new workout. */
export function programDayDifferences(proposed:TrainingProgram,existing?:TrainingProgram):DayDifference[]{
  const old=new Map((existing?.days??[]).map((day,index)=>[day.id,{day,index}]));
  const result:DayDifference[]=proposed.days.map((after,afterIndex)=>{
    const entry=old.get(after.id);
    old.delete(after.id);
    if(!entry)return {id:after.id,after,afterIndex,kind:'added'};
    const kind=!sameReviewValue(entry.day,after)?'changed':entry.index!==afterIndex?'moved':'unchanged';
    return {id:after.id,before:entry.day,after,beforeIndex:entry.index,afterIndex,kind};
  });
  for(const [id,entry] of old)result.push({id,before:entry.day,beforeIndex:entry.index,kind:'removed'});
  return result;
}
export function summarizeImportPlan(plan:ImportPlan){
  return {writes:plan.creates.length+plan.updates.length+Number(!!plan.program)+Number(!!plan.report),
    creates:plan.creates.length,updates:plan.updates.length,reused:plan.reused.length,program:!!plan.program,report:!!plan.report};
}
