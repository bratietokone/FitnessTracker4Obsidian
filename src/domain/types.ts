export type WorkoutStatus = 'done' | 'partial' | 'skipped' | 'modified' | 'recovery';
export type Block = { id: string; title: string; required: boolean; exercises: Prescription[] };
export type Prescription = { id: string; name: string; sets?: number; reps?: string; durationMinutes?: number; weightKg?: number; details?: string; exerciseId?: string; target?: Record<string, unknown> };
export type Workout = { id: string; title: string; kind?: 'training' | 'strength' | 'cardio' | 'mixed' | 'other' | 'recovery'; blocks: Block[]; notes?: string; workday?: boolean };
export type TrainingProgram = { format: 'fitness-plan'; schemaVersion: 1; id: string; version: number; title: string; description?: string; days: Workout[] };
export type SessionResult = {
  format: 'fitness-result'; schemaVersion: 1; id: string; programId: string; programVersion: number;
  workoutId: string; workoutTitle: string; occurredAt: string; status: WorkoutStatus;
  deviationType?: 'partial' | 'skipped' | 'modified'; reason?: string; comment?: string;
  planSnapshot: Workout; measured?: { exerciseId: string; reps?: number; weightKg?: number; durationMinutes?: number; speedKmh?: number; inclineDegrees?: number }[];
};
export type AiContext = { goal: string; experience: string; equipment: string; schedule: string; preferences: string; health: string };
export const EMPTY_AI_CONTEXT: AiContext = { goal: '', experience: '', equipment: '', schedule: '', preferences: '', health: '' };
export function identifier(prefix = 'id'): string {
  const part = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14);
  return prefix + '-' + part;
}
export function slug(value: string): string {
  const normalized = value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return normalized || identifier('item');
}

/** A local calendar date and ISO timestamp with the user's local UTC offset. */
export function localDateKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2,'0');
  return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
}
export function localTimestamp(date = new Date()): string {
  const pad=(n:number)=>String(n).padStart(2,'0');
  const offset=-date.getTimezoneOffset();
  const zone=(offset>=0?'+':'-')+pad(Math.floor(Math.abs(offset)/60))+':'+pad(Math.abs(offset)%60);
  return localDateKey(date)+'T'+pad(date.getHours())+':'+pad(date.getMinutes())+':'+pad(date.getSeconds())+zone;
}
