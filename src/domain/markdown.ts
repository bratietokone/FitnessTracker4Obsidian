import { parseYaml, stringifyYaml } from 'obsidian';
import { parseProgramJson, validateResult, validateProgram } from './validation';
import { withSessionOutcome, type SessionOutcome } from './session';
import type { TrainingProgram, SessionResult, Workout, Block, Prescription } from './types';

function extract(text:string, type:string):string {
  const opening=new RegExp('^\\x60{3}'+type+'[ \\t]*\\r?$','gmi');
  const block=new RegExp('^\\x60{3}'+type+'[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n\\x60{3}[ \\t]*(?=\\r?$)','gmi');
  const matches=[...text.matchAll(block)];
  if(matches.length!==1 || [...text.matchAll(opening)].length!==1)
    throw new Error('Expected exactly one '+type+' fenced block');
  return matches[0][1].trim();
}
function frontmatter(text:string):Record<string,unknown>{
  const match=/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n/.exec(text);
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
    if(typeof meta.program_id!=='string'||typeof meta.name!=='string'||typeof meta.version!=='number'||!Number.isSafeInteger(meta.version)||meta.version<1)
      throw new Error('AI Exchange frontmatter requires program_id, name and version');
    if(meta.ft_schema!==1 || (meta.schedule_mode!==undefined&&meta.schedule_mode!=='manual'))throw new Error('Unsupported AI Exchange format or schedule mode');
    const parsed=record(parseYaml(raw));
    if(!Array.isArray(parsed.workouts)||!parsed.workouts.length)throw new Error('Missing workouts list');
    const days:Workout[]=list(parsed.workouts).map((value,i)=>{
      const day=record(value);
      if(typeof day.kind!=='string'||!['strength','cardio','mixed','other','recovery'].includes(day.kind))throw new Error('Unsupported workout kind in day '+(i+1));
      if(!Array.isArray(day.blocks))throw new Error('Invalid blocks list in workout '+(i+1));
      const blocks:Block[]=day.blocks.map((v:unknown,j:number)=>{
        const block=record(v);
        if(typeof block.required!=='boolean')throw new Error('Block required flag must be boolean');
        if(!Array.isArray(block.exercises))throw new Error('Invalid exercises list in block '+(j+1));
        const exercises:Prescription[]=block.exercises.map((e:unknown,k:number)=>{
          const ex=record(e),target=record(ex.target);
          if(typeof target.type!=='string'||!['reps','duration','cardio','instruction'].includes(target.type))throw new Error('Unsupported target type');
          const result:Prescription={
            id:id(ex.item_id,'item_id for exercise '+(k+1)),name:str(ex.name,'Exercise'),
            target:target,
            exerciseId:id(ex.exercise_id,'exercise_id for exercise '+(k+1))
          };
          if(target.type==='reps'){
            result.sets=num(target.sets_max)??num(target.sets_min);
            const low=num(target.reps_min),high=num(target.reps_max);
            if(low!==undefined)result.reps=high!==undefined&&high!==low?low+'–'+high:String(low);
            else if(high!==undefined)result.reps=String(high);
          }else if(target.type==='duration')result.durationMinutes=num(target.minutes_max)??num(target.minutes_min);
          else if(target.type==='cardio'){
            result.durationMinutes=num(target.minutes_max)??num(target.minutes_min);
            const speed=num(target.speed_kmh_min), hi=num(target.speed_kmh_max);
            const incline=list(target.incline_deg_options).filter(x=>typeof x==='number').join(', ');
            result.details=[speed!==undefined?'Speed '+speed+(hi!==undefined&&hi!==speed?'–'+hi:'')+' km/h':hi!==undefined?'Speed '+hi+' km/h':'',incline?'Incline '+incline+'°':''].filter(Boolean).join(' · ');
          }else if(target.type==='instruction')result.details=str(target.text);
          return result;
        });
        return {id:id(block.id,'block.id for block '+(j+1)),title:str(block.name,'Block '+(j+1)),required:block.required===true,exercises};
      });
      return {id:id(day.workout_id,'workout_id for day '+(i+1)),title:str(day.name,'Day '+(i+1)),
        kind:day.kind as Workout['kind'],workday:typeof day.workday==='boolean'?day.workday:undefined,notes:str(day.notes),blocks};
    });
    const program:TrainingProgram={format:'fitness-plan',schemaVersion:1,id:id(meta.program_id,'program_id'),
      version:meta.version,title:str(meta.name,'Imported program'),days};
    const checked=validateProgram(program);
    if(!checked.ok)throw new Error(checked.errors.join('; '));
    return program;
  }
  if(meta.type && meta.type!=='fitness-program')throw new Error('Incorrect frontmatter type');
  return parseProgramJson(raw);
}
function resultBlock(markdown: string): RegExpMatchArray {
  const matches = [...markdown.matchAll(/^\x60{3}fitness-result[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}[ \t]*(?=\r?$)/gmi)];
  if (matches.length !== 1) throw new Error('Expected exactly one fitness-result block');
  // Also reject a second opening fence that lacks a closing fence.
  if ([...markdown.matchAll(/^\x60{3}fitness-result[ \t]*\r?$/gmi)].length !== 1)
    throw new Error('Ambiguous fitness-result block');
  return matches[0];
}
export function loadResultMarkdown(markdown:string):SessionResult{
  const raw:unknown=JSON.parse(resultBlock(markdown)[1]);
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


/** Update only the managed outcome fields, preserving manual text and unknown metadata. */
export function updateResultMarkdown(markdown: string, expectedId: string, outcome: SessionOutcome): string {
  const existing = loadResultMarkdown(markdown);
  if (existing.id !== expectedId) throw new Error('Session ID mismatch');
  const updated = withSessionOutcome(existing, outcome);
  const block = resultBlock(markdown);
  const front = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n/.exec(markdown);
  if (!front || front[0].length > block.index!) throw new Error('Invalid result frontmatter');
  const newline = front[0].includes('\r\n') ? '\r\n' : '\n';
  const values: Record<string,string> = {
    status:updated.status, deviation_type:quoted(updated.deviationType ?? ''), reason:quoted(updated.reason ?? '')
  };
  const lines = front[1].split(/\r?\n/);
  const before = frontmatter(markdown);
  for (const [key,value] of Object.entries(values)) {
    const indices = lines.flatMap((line,index)=>line.startsWith(key+':')?[index]:[]);
    if (indices.length > 1) throw new Error('Duplicate result property: '+key);
    if (indices.length === 0) {
      if (Object.prototype.hasOwnProperty.call(before,key)) throw new Error('Unsupported result property syntax: '+key);
      lines.push(key+': '+value);
    } else {
      const index = indices[0];
      // Generated outcome properties are single-line scalars. Refuse to overwrite
      // an edited multiline value rather than accidentally consuming user content.
      if (/^[ \t]+\S/.test(lines[index+1] ?? '') || /^[|>]/.test(lines[index].slice(key.length+1).trim()))
        throw new Error('Unsupported multiline result property: '+key);
      lines[index]=key+': '+value;
    }
  }
  const header = ['---', ...lines, '---', ''].join(newline);
  // Check that no unrelated parsed YAML property was changed by the line edit.
  const after = frontmatter(header);
  for (const key of Object.keys(before)) {
    if (!(key in values) && JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      throw new Error('Result metadata would change: '+key);
  }
  if (after.status !== updated.status || after.deviation_type !== (updated.deviationType ?? '') ||
      after.reason !== (updated.reason ?? '')) throw new Error('Could not update result properties safely');
  const blockStart=block.index!;
  let body=markdown.slice(front[0].length,blockStart);
  const generatedBody = (result: SessionResult) =>
    ['', '# '+result.workoutTitle, '', result.comment ?? '', '', ''].join('\n').replace(/\n/g,newline);
  const oldBody=generatedBody(existing);
  // Only replace an unchanged generated prefix; edited prose remains verbatim.
  if (body.startsWith(oldBody)) body=generatedBody(updated)+body.slice(oldBody.length);
  const replacement=['```fitness-result',JSON.stringify(updated,null,2).replace(/\n/g,newline),'```'].join(newline);
  const output=header+body+replacement+markdown.slice(blockStart+block[0].length);
  // Refuse ambiguous output (e.g. a comment containing another result fence).
  loadResultMarkdown(output);
  return output;
}
