import { parseYaml, stringifyYaml } from 'obsidian';
import { KINDS, SLUG, type Program, type Workout, type Target, type SessionResult } from './domain';

const MAX_BYTES = 1024 * 1024;
function scalarDate(value: unknown, field: string): string {
  if (typeof value === 'string') return nonempty(value,field);
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString();
  throw new Error(field + ': expected date string');
}
function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function nonempty(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v.trim() || v.length > 600) throw new Error(name + ': expected non-empty string (max 600 characters)');
  return v;
}
function identifier(v: unknown, name: string): string {
  const text = nonempty(v,name);
  if (!SLUG.test(text)) throw new Error(name + ': use lowercase English letters, numbers, - or _');
  return text;
}
function positive(v: unknown, name: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 100000) throw new Error(name + ': expected a positive number');
  return v;
}
function integer(v: unknown, name: string): number {
  const n=positive(v,name);
  if (!Number.isInteger(n)) throw new Error(name + ': expected an integer');
  return n;
}
function pair(obj: Record<string,unknown>, min: string, max: string, integerOnly = false, required=true): void {
  if (!required && obj[min] === undefined && obj[max] === undefined) return;
  const fn=integerOnly ? integer : positive;
  const lo=fn(obj[min],min), hi=fn(obj[max],max);
  if (lo > hi) throw new Error(min + ' must not exceed ' + max);
}
export function validateProgram(value: unknown): Program {
  if (!isObject(value)) throw new Error('Program must be an object');
  const program_id=identifier(value.program_id,'program_id');
  const version=integer(value.version,'version');
  const name=nonempty(value.name,'name');
  if(value.schedule_mode!=='manual') throw new Error('Only manual schedule_mode is supported in MVP');
  if(!Array.isArray(value.workouts)||!value.workouts.length||value.workouts.length>120) throw new Error('workouts must contain 1–120 items');
  const ids=new Set<string>();
  const workouts=value.workouts.map((raw,wi):Workout=>{
    if(!isObject(raw)) throw new Error('workouts['+wi+']: expected an object');
    const workout_id=identifier(raw.workout_id,'workout_id');
    if(ids.has(workout_id)) throw new Error('Duplicate workout_id: '+workout_id);
    ids.add(workout_id);
    const kind=raw.kind;
    if(typeof kind!=='string'||!KINDS.includes(kind as Workout['kind'])) throw new Error(workout_id+': invalid kind');
    if(raw.workday!==undefined&&typeof raw.workday!=='boolean') throw new Error(workout_id+': workday must be boolean');
    if(raw.notes!==undefined&&typeof raw.notes!=='string') throw new Error(workout_id+': invalid notes');
    if(!Array.isArray(raw.blocks)||raw.blocks.length>30) throw new Error(workout_id+': blocks must be an array (up to 30)');
    const blockIds=new Set<string>(), itemIds=new Set<string>();
    let requiredCount=0;
    const blocks=raw.blocks.map((b,bi)=>{
      if(!isObject(b))throw new Error(workout_id+': blocks['+bi+'] must be an object');
      const id=identifier(b.id,'block.id');
      if(blockIds.has(id))throw new Error(workout_id+': duplicate block id '+id);
      blockIds.add(id);
      if(typeof b.required!=='boolean')throw new Error(id+': required must be true/false');
      if(!Array.isArray(b.exercises)||b.exercises.length>80)throw new Error(id+': exercises must be an array (up to 80)');
      if(b.required)requiredCount+=b.exercises.length;
      const exercises=b.exercises.map((ex,ei)=>{
        if(!isObject(ex))throw new Error(id+': item['+ei+'] must be an object');
        const item_id=identifier(ex.item_id,'item_id');
        if(itemIds.has(item_id))throw new Error(workout_id+': duplicate item_id '+item_id);
        itemIds.add(item_id);
        const exercise_id=identifier(ex.exercise_id,'exercise_id');
        if(!isObject(ex.target))throw new Error(item_id+': target must be an object');
        const target=ex.target;
        if(!['reps','duration','cardio','instruction'].includes(String(target.type)))throw new Error(item_id+': unsupported target type');
        if(target.type==='reps'){
          pair(target,'sets_min','sets_max',true);pair(target,'reps_min','reps_max',true);
          if(target.per_side!==undefined&&typeof target.per_side!=='boolean')throw new Error(item_id+': per_side must be boolean');
        }
        if(target.type==='duration'||target.type==='cardio')pair(target,'minutes_min','minutes_max');
        if(target.type==='cardio'){
          pair(target,'speed_kmh_min','speed_kmh_max',false,false);
          if(target.incline_deg_options!==undefined){
            if(!Array.isArray(target.incline_deg_options)||!target.incline_deg_options.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=90))throw new Error(item_id+': incline_deg_options must be degrees from 0 to 90');
          }
        }
        if(target.type==='instruction')nonempty(target.text,'instruction.text');
        if(ex.notes!==undefined&&typeof ex.notes!=='string')throw new Error(item_id+': invalid notes');
        return {item_id,exercise_id,name:nonempty(ex.name,'exercise.name'),target:target as Target,...(ex.notes!==undefined?{notes:ex.notes as string}:{})};
      });
      return {id,name:nonempty(b.name,'block.name'),required:b.required,exercises};
    });
    if(kind!=='recovery'&&requiredCount===0)throw new Error(workout_id+': non-recovery workouts need an exercise in a required block');
    return {workout_id,name:nonempty(raw.name,'workout.name'),kind:kind as Workout['kind'],blocks,...(typeof raw.workday==='boolean'?{workday:raw.workday}:{}),...(typeof raw.notes==='string'?{notes:raw.notes}:{})};
  });
  return {program_id,version,name,schedule_mode:'manual',workouts,...(typeof value.description==='string'?{description:value.description}:{})};
}
export function parseFrontmatter(text: string): Record<string,unknown> {
  const match=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if(!match) throw new Error('Missing YAML frontmatter');
  const parsed:unknown=parseYaml(match[1]);
  if(!isObject(parsed))throw new Error('Invalid YAML frontmatter');
  return parsed;
}
export function parseProgram(text: string): Program {
  if(new TextEncoder().encode(text).length>MAX_BYTES) throw new Error('Program exceeds 1 MiB');
  const meta=parseFrontmatter(text);
  if(meta.ft_type!=='program_exchange'||meta.ft_schema!==1)throw new Error('Expected ft_type: program_exchange and ft_schema: 1');
  const matches=Array.from(text.matchAll(/^```fitness-plan\s*\r?\n([\s\S]*?)^\s*```\s*$/gm));
  if(matches.length!==1)throw new Error('Expected exactly one fitness-plan fenced block');
  const body:unknown=parseYaml(matches[0][1]);
  if(!isObject(body))throw new Error('Invalid fitness-plan YAML block');
  return validateProgram({
    program_id:meta.program_id,version:meta.version,name:meta.name,
    schedule_mode:meta.schedule_mode,workouts:body.workouts
  });
}
export function serializeProgram(program: Program): string {
  const p=validateProgram(program);
  const meta={ft_type:'program_exchange',ft_schema:1,program_id:p.program_id,version:p.version,name:p.name,schedule_mode:p.schedule_mode};
  return '---\n'+stringifyYaml(meta).trimEnd()+'\n---\n\n# '+p.name.replace(/[\r\n]/g,' ')+'\n\n'+'\u0060\u0060\u0060fitness-plan\n'+stringifyYaml({workouts:p.workouts}).trimEnd()+'\n\u0060\u0060\u0060\n';
}
export function renderResult(result: SessionResult): string {
  const meta={
    ft_type:'workout_result',ft_schema:1,
    session_id:result.session_id,date:result.date,created_at:result.created_at,
    program_id:result.program_id,program_version:result.program_version,
    workout_id:result.workout_id,workout_name:result.workout_name,
    status:result.status,reason:result.reason??'',comment:result.comment??''
  };
  return '---\n'+stringifyYaml(meta).trimEnd()+'\n---\n\n# '+result.workout_name.replace(/[\r\n]/g,' ')+'\n\n## Planned workout snapshot\n\n'+'\u0060\u0060\u0060fitness-snapshot\n'+stringifyYaml({workout:result.planned_snapshot}).trimEnd()+'\n\u0060\u0060\u0060\n';
}
export function parseResult(text: string): SessionResult {
  const m=parseFrontmatter(text);
  if(m.ft_type!=='workout_result'||m.ft_schema!==1)throw new Error('Not a workout result');
  const code=/^```fitness-snapshot\r?\n([\s\S]*?)^\s*```/gm.exec(text);
  if(!code)throw new Error('Missing frozen workout snapshot');
  const snapshot:unknown=parseYaml(code[1]);
  if(!isObject(snapshot)||!isObject(snapshot.workout))throw new Error('Invalid snapshot');
  // Reuse full validation so snapshots follow the same contract.
  const p=validateProgram({program_id:m.program_id,version:m.program_version,name:String(m.workout_name),schedule_mode:'manual',workouts:[snapshot.workout]});
  if(!['done','partial','skipped','modified'].includes(String(m.status)))throw new Error('Invalid result status');
  return {
    session_id:identifier(m.session_id,'session_id'),date:scalarDate(m.date,'date').slice(0,10),
    created_at:scalarDate(m.created_at,'created_at'),
    program_id:p.program_id,program_version:p.version,
    workout_id:p.workouts[0].workout_id,workout_name:p.workouts[0].name,
    status:m.status as SessionResult['status'],
    reason:typeof m.reason==='string'?m.reason:'',
    comment:typeof m.comment==='string'?m.comment:'',
    planned_snapshot:p.workouts[0]
  };
}

/** Update the session status while preserving all additional YAML properties
 * and user-authored Markdown (including the original frozen plan). */
export function updateResultMetadata(current: string, updated: SessionResult): string {
  const original=parseResult(current);
  if(original.session_id!==updated.session_id) throw new Error('Session identifier mismatch');
  const match=/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(current);
  if(!match)throw new Error('Result frontmatter not found');
  const meta=parseFrontmatter(current);
  meta.status=updated.status;
  meta.reason=updated.reason??'';
  meta.comment=updated.comment??'';
  return '---\n'+stringifyYaml(meta).trimEnd()+'\n---\n'+current.slice(match[0].length);
}
