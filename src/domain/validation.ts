import type { TrainingProgram, SessionResult, Workout, Prescription } from './types';
import { calendarOrdinal } from './schedule';
export type Validation = { ok: true } | { ok: false; errors: string[] };
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const validId = (v: unknown): v is string => str(v) && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(v);
/** Validate numeric targets without imposing physiological limits on duration or speed. */
function validateTarget(target: Record<string, unknown>, exerciseId: string, errors: string[]): void {
  const ranges = [
    { min:'sets_min', max:'sets_max', integer:true, lower:1, upper:100 },
    { min:'reps_min', max:'reps_max', integer:true, lower:1 },
    { min:'minutes_min', max:'minutes_max', positive:true },
    { min:'speed_kmh_min', max:'speed_kmh_max', lower:0 }
  ];
  for (const range of ranges) {
    for (const key of [range.min, range.max]) {
      const value=target[key];
      if (value===undefined) continue;
      if (typeof value!=='number' || !Number.isFinite(value) ||
          (range.integer && !Number.isSafeInteger(value)) ||
          (range.lower!==undefined && value<range.lower) ||
          (range.upper!==undefined && value>range.upper) ||
          (range.positive && value<=0)) errors.push('Invalid '+key+' for '+exerciseId);
    }
    const low=target[range.min], high=target[range.max];
    if (typeof low==='number' && typeof high==='number' && low>high)
      errors.push('Invalid '+range.min+'/'+range.max+' range for '+exerciseId);
  }
  if(target.incline_deg_options!==undefined && (!Array.isArray(target.incline_deg_options) ||
      target.incline_deg_options.some(v=>typeof v!=='number' || !Number.isFinite(v) || v<0 || v>90)))
    errors.push('Invalid incline in degrees for '+exerciseId);
}

export function validateProgram(raw: unknown): Validation {
  const errors: string[] = [];
  if (!isObject(raw)) return { ok: false, errors: ['Program must be an object'] };
  if (raw.format !== 'fitness-plan' || raw.schemaVersion !== 1) errors.push('Unsupported program format or version');
  if (!validId(raw.id)) errors.push('Program id must use English ASCII letters/numbers, _ or -');
  if (!str(raw.title)) errors.push('Program title is required');
  if (!Number.isSafeInteger(raw.version) || (raw.version as number) < 1) errors.push('Program version must be a positive integer');
  if (!Array.isArray(raw.days) || !raw.days.length || raw.days.length > 365) errors.push('Program needs 1–365 days');
  else {
    const dayIds = new Set<string>();
    raw.days.forEach((item: unknown, dayIndex: number) => {
      if (!isObject(item)) { errors.push('Invalid day '+dayIndex); return; }
      if (!validId(item.id) || dayIds.has(item.id)) errors.push('Missing or repeated day id '+dayIndex);
      else dayIds.add(item.id);
      if (!str(item.title)) errors.push('Missing title for day '+dayIndex);
      if (item.kind !== undefined && (typeof item.kind !== 'string' || !['training','strength','cardio','mixed','other','recovery'].includes(item.kind))) errors.push('Invalid day kind');
      if (!Array.isArray(item.blocks) || item.blocks.length > 30) { errors.push('Invalid blocks at day '+dayIndex); return; }
      const blockIds = new Set<string>();
      const exerciseIds = new Set<string>();
      item.blocks.forEach((block: unknown, blockIndex: number) => {
        if (!isObject(block)) { errors.push('Invalid block'); return; }
        if (!validId(block.id) || blockIds.has(block.id)) errors.push('Missing or repeated block id '+blockIndex);
        else blockIds.add(block.id);
        if (!str(block.title) || typeof block.required !== 'boolean') errors.push('Invalid block title/required');
        if (!Array.isArray(block.exercises) || block.exercises.length > 60) { errors.push('Invalid exercise list'); return; }
        block.exercises.forEach((ex: unknown, exIndex: number) => {
          if (!isObject(ex) || !validId(ex.id) || !str(ex.name)) { errors.push('Invalid exercise at '+dayIndex+'/'+blockIndex+'/'+exIndex); return; }
          if (exerciseIds.has(ex.id)) errors.push('Duplicate exercise id '+ex.id);
          exerciseIds.add(ex.id);
          if (ex.exerciseId !== undefined && !validId(ex.exerciseId)) errors.push('Invalid exercise reference for '+ex.id);
          if (ex.sets !== undefined && (!Number.isSafeInteger(ex.sets) || (ex.sets as number) < 1 || (ex.sets as number) > 100)) errors.push('Invalid sets for '+ex.id);
          if (ex.reps !== undefined && typeof ex.reps !== 'string') errors.push('Invalid reps for '+ex.id);
          if (ex.durationMinutes !== undefined && (typeof ex.durationMinutes !== 'number' || !Number.isFinite(ex.durationMinutes) || ex.durationMinutes <= 0)) errors.push('Invalid duration');
          if (ex.weightKg !== undefined && (typeof ex.weightKg !== 'number' || !Number.isFinite(ex.weightKg) || ex.weightKg < 0)) errors.push('Invalid weight');
          if (ex.target !== undefined) {
            if (!isObject(ex.target) || typeof ex.target.type !== 'string' || !['reps','duration','cardio','instruction'].includes(ex.target.type)) errors.push('Invalid target for '+ex.id);
            else validateTarget(ex.target,ex.id,errors);
          }
        });
      });
    });
  }
  return errors.length ? { ok: false, errors } : { ok: true };
}
export function parseProgramJson(text: string): TrainingProgram {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('Invalid JSON in fitness-plan block'); }
  const result = validateProgram(value);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return value as TrainingProgram;
}
/** An observation is explicit data, never derived from the planned prescription. */
function validMeasurements(raw: unknown): boolean {
  if (raw===undefined) return true;
  if (!Array.isArray(raw)) return false;
  return raw.every((entry:unknown)=>{
    if(!isObject(entry) || !validId(entry.exerciseId))return false;
    for(const key of ['reps','weightKg','durationMinutes','speedKmh','inclineDegrees']){
      const value=entry[key];
      if(value===undefined)continue;
      if(typeof value!=='number' || !Number.isFinite(value))return false;
      if(key==='inclineDegrees'){
        if(value < -90 || value > 90)return false;
      }else if(value<0 || (key==='reps' && !Number.isSafeInteger(value)))return false;
    }
    return true;
  });
}
function validTimestamp(raw: unknown): boolean {
  if(typeof raw!=='string')return false;
  const match=/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(raw);
  return match!==null && calendarOrdinal(match[1])!==null && Number.isFinite(Date.parse(raw));
}
export function validateResult(raw: unknown): raw is SessionResult {
  if (!isObject(raw)) return false;
  return raw.format === 'fitness-result' && raw.schemaVersion === 1 && validId(raw.id) &&
    validId(raw.programId) && Number.isSafeInteger(raw.programVersion) && (raw.programVersion as number)>0 &&
    validId(raw.workoutId) && str(raw.workoutTitle) && validTimestamp(raw.occurredAt) &&
    typeof raw.status==='string' && ['done','partial','skipped','modified','recovery'].includes(raw.status) &&
    isObject(raw.planSnapshot) && raw.planSnapshot.id===raw.workoutId &&
    Array.isArray(raw.planSnapshot.blocks) && validMeasurements(raw.measured);
}
export function cloneWorkout(workout: Workout): Workout {
  return JSON.parse(JSON.stringify(workout)) as Workout;
}
export function describePrescription(ex: Prescription): string {
  return [ex.sets ? ex.sets + ' × ' + (ex.reps || '?') : undefined, ex.durationMinutes ? ex.durationMinutes + ' min' : undefined, ex.weightKg!==undefined ? ex.weightKg + ' kg' : undefined, ex.details].filter(Boolean).join(' · ');
}
