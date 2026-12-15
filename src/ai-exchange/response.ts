import { parseDocument, isMap, visit, isAlias } from 'yaml';
import { exerciseKey, type ExerciseCard } from '../domain/exercise';
import { validateProgram } from '../domain/validation';
import type { TrainingProgram, Workout, Block, Prescription } from '../domain/types';
import { assertTextOnlyDescription, readInlineImages, readMainImage, type ExerciseMediaReferences } from './media-references';

export const MAX_RESPONSE_BYTES=1024*1024;
export type AiTask='create'|'update'|'analyze'|'library';
export type ExercisePatch=Partial<Pick<ExerciseCard,'title'|'aliases'|'category'|'primaryMuscles'|'secondaryMuscles'|'equipment'|'body'>>;
export type ExerciseProposal=
  | {operation:'create';card:ExerciseCard}
  | {operation:'update';id:string;changes:ExercisePatch};
export interface AiResponse {
  schema:2;
  task:AiTask;
  program?:TrainingProgram;
  exercises:ExerciseProposal[];
  report?:{title:string;body:string};
}
/** Unresolved archive proposals are deliberately not assignable to AiResponse. */
export interface ParsedMediaResponse {
  metadata:Omit<AiResponse,'exercises'>;
  exercises:{proposal:ExerciseProposal;media:ExerciseMediaReferences}[];
}
type RecordValue=Record<string,unknown>;

function object(value:unknown,label:string):RecordValue {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Expected object: '+label);
  return value as RecordValue;
}
function keys(value:RecordValue,allowed:readonly string[],label:string):void {
  for(const key of Object.keys(value))if(!allowed.includes(key))throw new Error('Unknown field '+label+'.'+key);
}
function text(value:unknown,label:string):string {
  if(typeof value!=='string'||!value.trim())throw new Error('Missing or invalid text: '+label);
  return value;
}
function optionalText(value:unknown,label:string):string|undefined {
  if(value===undefined)return undefined;
  if(typeof value!=='string')throw new Error('Expected text: '+label);
  return value;
}
function id(value:unknown,label:string):string {
  if(typeof value!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value))throw new Error('Invalid identifier: '+label);
  return value;
}
function array(value:unknown,label:string,max:number):unknown[] {
  if(!Array.isArray(value)||value.length>max)throw new Error('Invalid list: '+label);
  return value;
}
function strings(value:unknown,label:string):string[] {
  return [...new Set(array(value,label,100).map(item=>text(item,label).trim()))];
}
/** No YAML aliases, duplicate keys, custom tags or multiple documents in an AI payload. */
function yaml(source:string,label:string):RecordValue {
  const doc=parseDocument(source,{uniqueKeys:true});
  if(doc.errors.length||doc.warnings.length||!isMap(doc.contents))throw new Error('Invalid YAML: '+label);
  visit(doc,(_key,node)=>{if(isAlias(node))throw new Error('YAML aliases are not allowed: '+label);});
  return object(doc.toJS({maxAliasCount:0}),label);
}
function header(source:string):{meta:RecordValue;body:string}|undefined {
  const match=/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if(!match)return undefined;
  return {meta:yaml(match[1],'frontmatter'),body:source.slice(match[0].length)};
}
/** Read reserved top-level fences once; ordinary examples inside other fences are not data. */
function sections(body:string):Map<string,string> {
  const result=new Map<string,string>();
  let active:{marker:string;kind:string;lines:string[]}|undefined;
  for(const line of body.split(/\r?\n/)){
    if(active){
      const close=/^ {0,3}([~\x60]{3,})[ \t]*$/.exec(line);
      if(close&&close[1][0]===active.marker[0]&&close[1].length>=active.marker.length&&[...close[1]].every(c=>c===active!.marker[0])){
        if(active.kind.startsWith('fitness-')){
          if(result.has(active.kind))throw new Error('Repeated block: '+active.kind);
          result.set(active.kind,active.lines.join('\n'));
        }
        active=undefined;
      }else if(active.kind.startsWith('fitness-'))active.lines.push(line);
      continue;
    }
    const opening=/^ {0,3}(\x60{3,}|~{3,})[ \t]*(.*)$/.exec(line);
    if(!opening)continue;
    const info=opening[2].trim();
    if(info.startsWith('fitness-')&&!['fitness-plan','fitness-exercises','fitness-report'].includes(info))throw new Error('Unsupported response block: '+info);
    active={marker:opening[1],kind:info,lines:[]};
  }
  if(active)throw new Error('Unclosed Markdown fence');
  return result;
}

function readPrescription(value:unknown):Prescription {
  const ex=object(value,'exercise prescription');
  keys(ex,['item_id','exercise_id','name','sets','reps','duration_minutes','weight_kg','details','target'],'prescription');
  const result:Prescription={id:id(ex.item_id,'item_id'),exerciseId:id(ex.exercise_id,'exercise_id'),name:text(ex.name,'name')};
  if(ex.sets!==undefined){if(typeof ex.sets!=='number')throw new Error('Invalid sets');result.sets=ex.sets;}
  if(ex.reps!==undefined){result.reps=typeof ex.reps==='number'&&Number.isSafeInteger(ex.reps)&&ex.reps>0?String(ex.reps):text(ex.reps,'reps');}
  if(ex.duration_minutes!==undefined){if(typeof ex.duration_minutes!=='number')throw new Error('Invalid duration_minutes');result.durationMinutes=ex.duration_minutes;}
  if(ex.weight_kg!==undefined){if(typeof ex.weight_kg!=='number')throw new Error('Invalid weight_kg');result.weightKg=ex.weight_kg;}
  if(ex.details!==undefined)result.details=optionalText(ex.details,'details');
  if(ex.target!==undefined){
    const target=object(ex.target,'target');
    keys(target,['type','sets_min','sets_max','reps_min','reps_max','minutes_min','minutes_max','speed_kmh_min','speed_kmh_max','incline_deg_options','text'],'target');
    if(target.text!==undefined)optionalText(target.text,'target.text');
    result.target=target;
    // Keep structured targets intact and provide the same readable load projection
    // as the legacy exchange when explicit display fields were not supplied.
    const number=(v:unknown)=>typeof v==='number'?v:undefined;
    if(target.type==='reps'){
      result.sets??=number(target.sets_max)??number(target.sets_min);
      const low=number(target.reps_min),high=number(target.reps_max);
      if(result.reps===undefined&&(low!==undefined||high!==undefined))result.reps=low!==undefined&&high!==undefined&&low!==high?low+'–'+high:String(low??high);
    }else if(target.type==='duration'||target.type==='cardio'){
      result.durationMinutes??=number(target.minutes_max)??number(target.minutes_min);
      if(target.type==='cardio'&&result.details===undefined){
        const low=number(target.speed_kmh_min),high=number(target.speed_kmh_max);
        const speed=low!==undefined?'Speed '+low+(high!==undefined&&high!==low?'–'+high:'')+' km/h':high!==undefined?'Speed '+high+' km/h':'';
        const incline=Array.isArray(target.incline_deg_options)?target.incline_deg_options.join(', '):'';
        result.details=[speed,incline?'Incline '+incline+'°':''].filter(Boolean).join(' · ');
      }
    }else if(target.type==='instruction'&&result.details===undefined)result.details=optionalText(target.text,'target.text');
  }
  return result;
}
function readBlock(value:unknown):Block {
  const block=object(value,'block');
  keys(block,['id','name','required','exercises'],'block');
  if(typeof block.required!=='boolean')throw new Error('Block required must be boolean');
  return {id:id(block.id,'block.id'),title:text(block.name,'block.name'),required:block.required,exercises:array(block.exercises,'exercises',60).map(readPrescription)};
}
function readWorkout(value:unknown):Workout {
  const day=object(value,'workout');
  keys(day,['workout_id','name','kind','workday','notes','blocks'],'workout');
  const result:Workout={id:id(day.workout_id,'workout_id'),title:text(day.name,'workout.name'),blocks:array(day.blocks,'blocks',30).map(readBlock)};
  if(day.kind!==undefined){
    if(typeof day.kind!=='string'||!['training','strength','cardio','mixed','other','recovery'].includes(day.kind))throw new Error('Invalid workout kind');
    result.kind=day.kind as Workout['kind'];
  }
  if(day.workday!==undefined){if(typeof day.workday!=='boolean')throw new Error('Invalid workday');result.workday=day.workday;}
  if(day.notes!==undefined)result.notes=optionalText(day.notes,'notes');
  return result;
}
function readProgram(source:string):TrainingProgram {
  const p=yaml(source,'fitness-plan');
  keys(p,['program_id','version','name','description','workouts'],'program');
  if(typeof p.version!=='number')throw new Error('Invalid program version');
  const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:id(p.program_id,'program_id'),version:p.version,title:text(p.name,'program.name'),days:array(p.workouts,'workouts',365).map(readWorkout)};
  if(p.description!==undefined)program.description=optionalText(p.description,'description');
  const checked=validateProgram(program);
  if(!checked.ok)throw new Error(checked.errors.join('; '));
  return program;
}
function readExercises(source:string,media?:Map<string,ExerciseMediaReferences>):ExerciseProposal[] {
  const data=yaml(source,'fitness-exercises');
  keys(data,['exercises'],'exercise proposals');
  const seen=new Set<string>();
  return array(data.exercises,'exercise proposals',500).map(value=>{
    const item=object(value,'exercise proposal');
    keys(item,['operation','exercise_id','title','aliases','category','primary_muscles','secondary_muscles','equipment','description',...(media?['image']:[])],'exercise');
    const exerciseId=id(item.exercise_id,'exercise_id'),key=exerciseKey(exerciseId);
    if(seen.has(key))throw new Error('Duplicate exercise proposal: '+exerciseId);
    seen.add(key);
    const changes:ExercisePatch={};
    if(item.title!==undefined)changes.title=text(item.title,'exercise.title').trim();
    if(item.aliases!==undefined)changes.aliases=strings(item.aliases,'aliases');
    if(item.category!==undefined)changes.category=optionalText(item.category,'category')?.trim()||undefined;
    if(item.primary_muscles!==undefined)changes.primaryMuscles=strings(item.primary_muscles,'primary_muscles');
    if(item.secondary_muscles!==undefined)changes.secondaryMuscles=strings(item.secondary_muscles,'secondary_muscles');
    if(item.equipment!==undefined)changes.equipment=strings(item.equipment,'equipment');
    if(item.description!==undefined)changes.body=optionalText(item.description,'description');
    const mainImage=media?readMainImage(item.image):undefined;
    if(media){
      const inlineImages=readInlineImages(changes.body??'');
      media.set(key,{mainImage,inlineImages});
      // Archive paths are reserved for image/description; no other field may
      // smuggle a reference into a native note.
      const {body:_body,...fields}=changes;
      if(/attachments\//i.test(JSON.stringify(fields)))throw new Error('Archive reference outside exercise image or description');
    }else if(changes.body!==undefined)assertTextOnlyDescription(changes.body);
    if(item.operation==='update'){
      if(!Object.keys(changes).length&&mainImage===undefined)throw new Error('Empty exercise update: '+exerciseId);
      return {operation:'update',id:exerciseId,changes};
    }
    if(item.operation!==undefined&&item.operation!=='create')throw new Error('Unsupported exercise operation');
    const card:ExerciseCard={id:exerciseId,title:text(changes.title,'exercise.title'),aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],body:'',...changes};
    return {operation:'create',card};
  });
}
function readReport(source:string):{title:string;body:string} {
  const report=yaml(source,'fitness-report');
  keys(report,['title','body'],'report');
  return {title:text(report.title,'report.title'),body:text(report.body,'report.body')};
}

/** Transport-independent parse. No vault access, network access or writes. */
function parseResponse(input:string,media?:Map<string,ExerciseMediaReferences>):AiResponse {
  if(new TextEncoder().encode(input).length>MAX_RESPONSE_BYTES)throw new Error('Imported Markdown exceeds 1 MiB');
  const source=input.replace(/^\uFEFF/,'').trim();
  const front=header(source);
  if(front?.meta.ft_type!=='fitness_exchange')throw new Error('Expected fitness_exchange response');
  const {meta,body}=front;
  keys(meta,['ft_type','ft_schema','task'],'response header');
  if(meta.ft_schema!==2)throw new Error('Unsupported AI response schema');
  const task=meta.task;
  if(task!=='create'&&task!=='update'&&task!=='analyze'&&task!=='library')throw new Error('Unsupported AI task');
  const blocks=sections(body),plan=blocks.get('fitness-plan'),library=blocks.get('fitness-exercises'),report=blocks.get('fitness-report');
  if((task==='create'||task==='update')&&plan===undefined)throw new Error('Program block required');
  if((task==='library'||task==='analyze')&&plan!==undefined)throw new Error('Unexpected program block for task');
  if(task==='analyze'&&(report===undefined||library!==undefined))throw new Error('Analysis requires a report and no exercise proposals');
  const exercises=library===undefined?[]:readExercises(library,media);
  if(task==='library'&&!exercises.length)throw new Error('Library task requires exercise proposals');
  return {schema:2,task,program:plan===undefined?undefined:readProgram(plan),exercises,report:report===undefined?undefined:readReport(report)};
}

/** Existing text-only entry point: archive fields and image references remain unavailable. */
export function parseAiResponse(input:string):AiResponse {
  return parseResponse(input);
}

/** Shares v2 parsing but keeps unresolved media outside the native card model. */
export function parseMediaResponse(input:string):ParsedMediaResponse {
  const media=new Map<string,ExerciseMediaReferences>();
  const {exercises,...metadata}=parseResponse(input,media);
  if(/attachments\//i.test(JSON.stringify(metadata)))throw new Error('Archive reference outside exercise image or description');
  return {metadata,exercises:exercises.map(proposal=>{
    const key=exerciseKey(proposal.operation==='create'?proposal.card.id:proposal.id);
    const references=media.get(key);
    if(!references)throw new Error('Missing media proposal metadata');
    return {proposal,media:references};
  })};
}
