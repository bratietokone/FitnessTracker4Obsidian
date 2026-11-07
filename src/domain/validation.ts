import type { TrainingProgram, SessionResult, Workout, Prescription } from './types';
export type Validation = { ok: true } | { ok: false; errors: string[] };
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const validId = (v: unknown): v is string => str(v) && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(v);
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
      if (!validId(item.id) || dayIds.has(item.id as string)) errors.push('Missing or repeated day id '+dayIndex);
      else dayIds.add(item.id);
      if (!str(item.title)) errors.push('Missing title for day '+dayIndex);
      if (item.kind !== undefined && !['training','strength','cardio','mixed','other','recovery'].includes(String(item.kind))) errors.push('Invalid day kind');
      if (!Array.isArray(item.blocks) || item.blocks.length > 30) { errors.push('Invalid blocks at day '+dayIndex); return; }
      const blockIds = new Set<string>();
      item.blocks.forEach((block: unknown, blockIndex: number) => {
        if (!isObject(block)) { errors.push('Invalid block'); return; }
        if (!validId(block.id) || blockIds.has(block.id as string)) errors.push('Missing or repeated block id '+blockIndex);
        else blockIds.add(block.id);
        if (!str(block.title) || typeof block.required !== 'boolean') errors.push('Invalid block title/required');
        if (!Array.isArray(block.exercises) || block.exercises.length > 60) { errors.push('Invalid exercise list'); return; }
        const exerciseIds = new Set<string>();
        block.exercises.forEach((ex: unknown, exIndex: number) => {
          if (!isObject(ex) || !validId(ex.id) || !str(ex.name)) { errors.push('Invalid exercise at '+dayIndex+'/'+blockIndex+'/'+exIndex); return; }
          if (exerciseIds.has(ex.id)) errors.push('Duplicate exercise id '+ex.id);
          exerciseIds.add(ex.id);
          if (ex.sets !== undefined && (!Number.isInteger(ex.sets) || (ex.sets as number) < 1 || (ex.sets as number) > 100)) errors.push('Invalid sets for '+ex.id);
          if (ex.reps !== undefined && typeof ex.reps !== 'string') errors.push('Invalid reps for '+ex.id);
          if (ex.durationMinutes !== undefined && (typeof ex.durationMinutes !== 'number' || !Number.isFinite(ex.durationMinutes) || ex.durationMinutes <= 0)) errors.push('Invalid duration');
          if (ex.target !== undefined) {
            if (!isObject(ex.target) || !['reps','duration','cardio','instruction'].includes(String(ex.target.type))) errors.push('Invalid target for '+ex.id);
            else {
              const t = ex.target;
              for (const key of ['sets_min','sets_max','reps_min','reps_max','minutes_min','minutes_max','speed_kmh_min','speed_kmh_max']) {
                if (t[key] !== undefined && (typeof t[key] !== 'number' || !Number.isFinite(t[key]) || t[key] < 0)) errors.push('Invalid '+key+' for '+ex.id);
              }
              if(t.incline_deg_options!==undefined && (!Array.isArray(t.incline_deg_options) || t.incline_deg_options.some(v=>typeof v !== 'number' || !Number.isFinite(v) || v<0 || v>90))) errors.push('Invalid incline in degrees for '+ex.id);
              if(t.type==='reps' && t.sets_min!==undefined && t.sets_max!==undefined && Number(t.sets_min)>Number(t.sets_max)) errors.push('Invalid sets range');
              if(t.type==='cardio' && t.minutes_min!==undefined && t.minutes_max!==undefined && Number(t.minutes_min)>Number(t.minutes_max)) errors.push('Invalid cardio duration range');
            }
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
export function validateResult(raw: unknown): raw is SessionResult {
  if (!isObject(raw)) return false;
  return raw.format === 'fitness-result' && raw.schemaVersion === 1 && validId(raw.id) &&
    validId(raw.programId) && validId(raw.workoutId) && str(raw.workoutTitle) &&
    str(raw.occurredAt) && ['done','partial','skipped','modified','recovery'].includes(String(raw.status)) &&
    isObject(raw.planSnapshot);
}
export function cloneWorkout(workout: Workout): Workout {
  return JSON.parse(JSON.stringify(workout)) as Workout;
}
export function describePrescription(ex: Prescription): string {
  return [ex.sets ? ex.sets + ' × ' + (ex.reps || '?') : undefined, ex.durationMinutes ? ex.durationMinutes + ' min' : undefined, ex.details].filter(Boolean).join(' · ');
}
