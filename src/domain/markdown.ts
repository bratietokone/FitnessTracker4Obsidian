import { parseYaml, stringifyYaml } from 'obsidian';
import { parseProgramJson, validateResult, validateProgram } from './validation';
import type { TrainingProgram, SessionResult, Workout, Block, Prescription } from './types';

const fence = (type: string) => new RegExp('\\x60{3}' + type + '\\s*\\n([\\s\\S]*?)\\n\\x60{3}', 'i');
function extract(text:string, type:string):string {
  const found=fence(type).exec(text);
  if(!found)throw new Error('Missing '+type+' fenced block');
  return found[1].trim();
}
function frontmatter(text:string):Record<string,unknown>{
  const match=/^---\s*\n([\s\S]*?)\n---\s*\n/.exec(text);
  const value=match?parseYaml(match[1]):{};
  return value && typeof value==='object' && !Array.isArray(value)?value as Record<string,unknown>:{};
}
function record(value:unknown):Record<string,unknown> {return value && typeof value==='object' && !Array.isArray(value)?value as Record<string,unknown>:{};}
function str(value:unknown,fallback=''):string{return typeof value==='string'?value:fallback;}
function list(value:unknown):unknown[]{return Array.isArray(value)?value:[];}
function num(value:unknown):number|undefined{return typeof value==='number'&&Number.isFinite(value)?value:undefined;}
function id(value:unknown, field:string):string {
  if(typeof value!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value))
    throw new Error('Invalid or missing stable identifier: '+field);
  return value;
}
/** Supports the approved AI Exchange v0.3 YAML and native JSON forms. */
export function loadProgramMarkdown(markdown:string):TrainingProgram {
  const raw=extract(markdown,'fitness-plan');
  const meta=frontmatter(markdown);
  if(meta.ft_type==='program_exchange'){
    if(typeof meta.program_id!=='string'||typeof meta.name!=='string'||!Number.isInteger(meta.version))
      throw new Error('AI Exchange frontmatter requires program_id, name and version');
    if(meta.ft_schema!==1 || (meta.schedule_mode!==undefined&&meta.schedule_mode!=='manual'))throw new Error('Unsupported AI Exchange format or schedule mode');
    if((markdown.match(new RegExp('\\x60{3}fitness-plan','g'))||[]).length!==1)throw new Error('AI file must contain exactly one fitness-plan block');
    const parsed=record(parseYaml(raw));
    if(!Array.isArray(parsed.workouts)||!parsed.workouts.length)throw new Error('Missing workouts list');
    const days:Workout[]=list(parsed.workouts).map((value,i)=>{
      const day=record(value);
      if(!['strength','cardio','mixed','other','recovery'].includes(String(day.kind)))throw new Error('Unsupported workout kind in day '+(i+1));
      const blocks:Block[]=list(day.blocks).map((v,j)=>{
        const block=record(v);
        if(typeof block.required!=='boolean')throw new Error('Block required flag must be boolean');
        const exercises:Prescription[]=list(block.exercises).map((e,k)=>{
          const ex=record(e),target=record(ex.target);
          if(!['reps','duration','cardio','instruction'].includes(String(target.type)))throw new Error('Unsupported target type');
          const result:Prescription={
            id:id(ex.item_id,'item_id for exercise '+(k+1)),name:str(ex.name,'Exercise'),
            target:target,
            exerciseId:id(ex.exercise_id,'exercise_id for exercise '+(k+1))
          };
          if(target.type==='reps'){
            result.sets=num(target.sets_max)||num(target.sets_min);
            const low=num(target.reps_min),high=num(target.reps_max);
            if(low!==undefined)result.reps=high!==undefined&&high!==low?low+'–'+high:String(low);
          }else if(target.type==='duration')result.durationMinutes=num(target.minutes_max)||num(target.minutes_min);
          else if(target.type==='cardio'){
            result.durationMinutes=num(target.minutes_max)||num(target.minutes_min);
            const speed=num(target.speed_kmh_min), hi=num(target.speed_kmh_max);
            const incline=list(target.incline_deg_options).filter(x=>typeof x==='number').join(', ');
            result.details=[speed!==undefined?'Speed '+speed+(hi!==undefined&&hi!==speed?'–'+hi:'')+' km/h':'',incline?'Incline '+incline+'°':''].filter(Boolean).join(' · ');
          }else if(target.type==='instruction')result.details=str(target.text);
          return result;
        });
        return {id:id(block.id,'block.id for block '+(j+1)),title:str(block.name,'Block '+(j+1)),required:block.required===true,exercises};
      });
      return {id:id(day.workout_id,'workout_id for day '+(i+1)),title:str(day.name,'Day '+(i+1)),
        kind:['strength','cardio','mixed','other','recovery'].includes(String(day.kind))?day.kind as Workout['kind']:'other',workday:typeof day.workday==='boolean'?day.workday:undefined,notes:str(day.notes),blocks};
    });
    const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:id(meta.program_id,'program_id'),
      version:num(meta.version)||1,title:str(meta.name,'Imported program'),days};
    const checked=validateProgram(program);
    if(!checked.ok)throw new Error(checked.errors.join('; '));
    return program;
  }
  if(meta.type && meta.type!=='fitness-program')throw new Error('Incorrect frontmatter type');
  return parseProgramJson(raw);
}
export function loadResultMarkdown(markdown:string):SessionResult{
  const raw:unknown=JSON.parse(extract(markdown,'fitness-result'));
  if(!validateResult(raw))throw new Error('Invalid workout result');
  return raw;
}
function quoted(value:string):string{return JSON.stringify(value);}
export function programToMarkdown(p:TrainingProgram):string {
  return ['---','type: fitness-program','program_id: '+quoted(p.id),'program_version: '+p.version,'title: '+quoted(p.title),
    '---','','# '+p.title,'',p.description||'','', '```fitness-plan',JSON.stringify(p,null,2),'```',''].join('\n');
}
export function programToAiExchange(p:TrainingProgram):string {
  const workouts=p.days.map(day=>({
    workout_id:day.id,name:day.title,kind:day.kind==='recovery'?'recovery':day.kind==='training'?'strength':(day.kind||'strength'),
    ...(day.workday!==undefined?{workday:day.workday}:{}),
    ...(day.notes?{notes:day.notes}:{}),
    blocks:day.blocks.map(block=>({id:block.id,name:block.title,required:block.required,
      exercises:block.exercises.map(ex=>({
        item_id:ex.id,exercise_id:ex.exerciseId||ex.id,name:ex.name,
        target:ex.target || (ex.durationMinutes!==undefined?
          {type:'duration',minutes_min:ex.durationMinutes,minutes_max:ex.durationMinutes}:
          ex.sets!==undefined?{
            type:'reps',sets_min:ex.sets,sets_max:ex.sets,
            reps_min:Number.parseInt(ex.reps||'0',10)||1,
            reps_max:Number.parseInt((ex.reps||'').split(/[–-]/).pop()||'0',10)||1
          } :{type:'instruction',text:ex.details||''})
      }))}))
  }));
  return ['---','ft_type: program_exchange','ft_schema: 1','program_id: '+quoted(p.id),
    'version: '+p.version,'name: '+quoted(p.title),'schedule_mode: manual','---','',
    '# '+p.title,'','```fitness-plan',stringifyYaml({workouts}).trimEnd(),'```',''].join('\n');
}
export function resultToMarkdown(r:SessionResult):string {
  return ['---','type: fitness-result','session_id: '+quoted(r.id),'program_id: '+quoted(r.programId),
    'program_version: '+r.programVersion,'workout_id: '+quoted(r.workoutId),
    'workout_title: '+quoted(r.workoutTitle),'occurred_at: '+quoted(r.occurredAt),
    'status: '+r.status,'deviation_type: '+quoted(r.deviationType||''),'reason: '+quoted(r.reason||''),
    '---','','# '+r.workoutTitle,'',r.comment||'','','```fitness-result',JSON.stringify(r,null,2),'```',''].join('\n');
}
