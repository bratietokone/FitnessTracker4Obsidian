import { exerciseKey, type ExerciseCard } from '../domain/exercise';
import { validateProgram } from '../domain/validation';
import { slug, type TrainingProgram } from '../domain/types';
import type { AiResponse, ExerciseProposal } from './response';

export type ExerciseChoice={action:'create'|'update'|'skip'}|{action:'reuse';id:string};
export type ProgramChoice={action:'create'|'replace'}|{action:'copy';id:string};
export interface ExerciseReview {
  id:string;
  title:string;
  referenced:boolean;
  proposal?:ExerciseProposal;
  existing?:ExerciseCard;
  matches:ExerciseCard[];
  /** A duplicate proposal title among incoming cards is also ambiguous. */
  incomingMatches:string[];
  options:ExerciseChoice[];
  defaultChoice?:ExerciseChoice;
  issue?:'missing-card'|'missing-update-target'|'possible-duplicate'|'existing-id';
}
export interface ImportReview {
  response:AiResponse;
  exercises:ExerciseReview[];
  program?:{proposed:TrainingProgram;existing?:TrainingProgram;options:ProgramChoice['action'][];defaultAction?:'create';};
  /** Snapshot of IDs available during review, used to validate copy choices. */
  programIds:string[];
}
export interface ImportChoices {
  exercises?:ReadonlyMap<string,ExerciseChoice>;
  program?:ProgramChoice;
  saveReport?:boolean;
}
export interface ImportPlan {
  creates:ExerciseCard[];
  updates:{before:ExerciseCard;after:ExerciseCard}[];
  reused:ExerciseCard[];
  program?:{value:TrainingProgram;before?:TrainingProgram};
  report?:AiResponse['report'];
}
const copy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
const normalized=(value:string)=>value.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
function names(card:ExerciseCard):string[]{return [card.title,...card.aliases].map(normalized).filter(Boolean);}
function sameChoice(a:ExerciseChoice,b:ExerciseChoice):boolean {
  return a.action===b.action&&(a.action!=='reuse'||b.action==='reuse'&&exerciseKey(a.id)===exerciseKey(b.id));
}
function indexCards(cards:readonly ExerciseCard[]):Map<string,ExerciseCard> {
  const result=new Map<string,ExerciseCard>();
  for(const card of cards){
    const key=exerciseKey(card.id);
    if(result.has(key))throw new Error('Duplicate library ID: '+card.id);
    result.set(key,copy(card));
  }
  return result;
}
function proposalId(p:ExerciseProposal):string{return p.operation==='create'?p.card.id:p.id;}

/** Read-only, deterministic review. Stable ID is authoritative; names are only suggestions. */
export function reviewResponse(response:AiResponse,cards:readonly ExerciseCard[],programs:readonly TrainingProgram[]):ImportReview {
  const library=indexCards(cards);
  const knownPrograms=new Map<string,TrainingProgram>();
  for(const p of programs){
    if(knownPrograms.has(p.id))throw new Error('Duplicate program ID: '+p.id);
    knownPrograms.set(p.id,copy(p));
  }
  // Structured clone semantics for update patches: explicit undefined category
  // means clear, while omission means keep the old value.
  const source:AiResponse={...response,program:response.program?copy(response.program):undefined,
    report:response.report?{...response.report}:undefined,
    exercises:response.exercises.map(p=>p.operation==='create'?{operation:'create',card:copy(p.card)}:
      {operation:'update',id:p.id,changes:{...p.changes,
        ...(p.changes.aliases?{aliases:[...p.changes.aliases]}:{}),
        ...(p.changes.primaryMuscles?{primaryMuscles:[...p.changes.primaryMuscles]}:{}),
        ...(p.changes.secondaryMuscles?{secondaryMuscles:[...p.changes.secondaryMuscles]}:{}),
        ...(p.changes.equipment?{equipment:[...p.changes.equipment]}:{})}})};
  const proposals=new Map<string,ExerciseProposal>();
  const references=new Map<string,{id:string;title:string}>();
  for(const day of source.program?.days??[])for(const block of day.blocks)for(const ex of block.exercises){
    const id=ex.exerciseId||ex.id,key=exerciseKey(id);
    if(!references.has(key))references.set(key,{id,title:ex.name});
  }
  for(const p of source.exercises){
    const key=exerciseKey(proposalId(p));
    if(proposals.has(key))throw new Error('Duplicate proposal ID: '+proposalId(p));
    proposals.set(key,p);
  }
  const nameIndex=new Map<string,ExerciseCard[]>();
  for(const card of library.values())for(const name of new Set(names(card))){
    const list=nameIndex.get(name)??[];list.push(card);nameIndex.set(name,list);
  }
  const newNames=new Map<string,Set<string>>();
  for(const [key,p] of proposals)if(p.operation==='create'&&!library.has(key)){
    for(const name of names(p.card)){
      const list=newNames.get(name)??new Set<string>();list.add(key);newNames.set(name,list);
    }
  }
  const exercises:ExerciseReview[]=[];
  for(const key of new Set([...references.keys(),...proposals.keys()])){
    const ref=references.get(key),proposal=proposals.get(key),existing=library.get(key);
    const id=proposal?proposalId(proposal):ref!.id;
    const title=proposal?.operation==='create'?proposal.card.title:proposal?.changes.title??existing?.title??ref?.title??id;
    const relevantNames=proposal?.operation==='create'?names(proposal.card):[normalized(title)];
    const matches=[...new Map(relevantNames.flatMap(n=>nameIndex.get(n)??[]).filter(card=>exerciseKey(card.id)!==key).map(card=>[exerciseKey(card.id),card])).values()];
    const incomingMatches=[...new Set(relevantNames.flatMap(n=>[...(newNames.get(n)??[])]))].filter(k=>k!==key);
    const item:ExerciseReview={id,title,referenced:!!ref,proposal,existing,matches,incomingMatches,options:[]};
    if(existing){
      const reuse:ExerciseChoice={action:'reuse',id:existing.id};
      item.options.push(reuse);item.defaultChoice=reuse;
      if(proposal?.operation==='update')item.options.push({action:'update'});
      else if(proposal?.operation==='create')item.issue='existing-id';
    }else if(proposal?.operation==='create'){
      item.options.push({action:'create'},...matches.map(card=>({action:'reuse' as const,id:card.id})));
      if(!ref)item.options.push({action:'skip'});
      if(matches.length||incomingMatches.length)item.issue='possible-duplicate';
      else item.defaultChoice={action:'create'};
    }else if(proposal?.operation==='update'){
      item.issue='missing-update-target';
      if(!ref)item.options.push({action:'skip'});
    }else{
      item.issue='missing-card';
      item.options.push(...matches.map(card=>({action:'reuse' as const,id:card.id})));
    }
    exercises.push(item);
  }
  let program:ImportReview['program'];
  if(source.program){
    const existing=knownPrograms.get(source.program.id);
    const collision=[...knownPrograms.values()].some(p=>slug(p.id)===slug(source.program!.id));
    const options:ProgramChoice['action'][]=existing?['replace','copy']:collision||source.task==='update'?['copy']:['create','copy'];
    program={proposed:source.program,existing,options,defaultAction:!existing&&!collision&&source.task==='create'?'create':undefined};
  }
  return {response:source,exercises,program,programIds:[...knownPrograms.keys()]};
}

/** Compile only explicitly allowed decisions. No file writes or hidden merging. */
export function planImport(review:ImportReview,choices:ImportChoices={}):ImportPlan {
  const plan:ImportPlan={creates:[],updates:[],reused:[]};
  const resolved=new Map<string,ExerciseCard>();
  const chosen=choices.exercises??new Map<string,ExerciseChoice>();
  for(const key of chosen.keys())if(!review.exercises.some(item=>exerciseKey(item.id)===key))throw new Error('Unknown exercise decision: '+key);
  for(const item of review.exercises){
    const key=exerciseKey(item.id);
    const choice=chosen.get(key)??item.defaultChoice;
    if(!choice||!item.options.some(option=>sameChoice(option,choice)))throw new Error('Exercise decision required: '+item.id);
    let card:ExerciseCard|undefined;
    if(choice.action==='create'&&item.proposal?.operation==='create'){
      card=copy(item.proposal.card);plan.creates.push(card);
    }else if(choice.action==='update'&&item.existing&&item.proposal?.operation==='update'){
      card={...copy(item.existing),...item.proposal.changes,id:item.existing.id};
      plan.updates.push({before:copy(item.existing),after:card});
    }else if(choice.action==='reuse'){
      const match=[...(item.existing?[item.existing]:[]),...item.matches].find(c=>exerciseKey(c.id)===exerciseKey(choice.id));
      if(!match)throw new Error('Invalid exercise reuse: '+item.id);
      card=copy(match);plan.reused.push(card);
    }else if(choice.action!=='skip')throw new Error('Invalid exercise decision: '+item.id);
    if(card)resolved.set(key,card);
    else if(item.referenced)throw new Error('Missing exercise reference: '+item.id);
  }
  // Another proposal may update a card reused by this program. Use its final
  // reviewed title for all prescriptions, regardless of iteration order.
  const updated=new Map(plan.updates.map(item=>[exerciseKey(item.after.id),item.after]));
  if(review.program){
    const p=review.program;
    const choice=choices.program??(p.defaultAction?{action:p.defaultAction}:undefined);
    if(!choice||!p.options.includes(choice.action))throw new Error('Program decision required');
    const value=copy(p.proposed);
    let before:TrainingProgram|undefined;
    if(choice.action==='replace'){
      if(!p.existing)throw new Error('Missing original program');
      before=copy(p.existing);value.id=before.id;value.version=before.version+1;
    }else{
      value.version=1;
      if(choice.action==='copy')value.id=choice.id;
      if(review.programIds.some(id=>slug(id)===slug(value.id)))throw new Error('Program ID already exists: '+value.id);
    }
    for(const day of value.days)for(const block of day.blocks)for(const ex of block.exercises){
      const card=resolved.get(exerciseKey(ex.exerciseId||ex.id));
      if(!card)throw new Error('Missing exercise reference: '+ex.name);
      const final=updated.get(exerciseKey(card.id))??card;
      ex.exerciseId=final.id;ex.name=final.title;
    }
    const check=validateProgram(value);
    if(!check.ok)throw new Error(check.errors.join('; '));
    plan.program={value,before};
  }else if(choices.program)throw new Error('No program in response');
  if(choices.saveReport){
    if(!review.response.report)throw new Error('No report in response');
    plan.report={...review.response.report};
  }
  return plan;
}
