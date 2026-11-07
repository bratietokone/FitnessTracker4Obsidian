/** Canonical program exchange data. User-facing labels are free text. */
export type Target = {
  type: 'reps' | 'duration' | 'cardio' | 'instruction';
  sets_min?: number; sets_max?: number;
  reps_min?: number; reps_max?: number;
  minutes_min?: number; minutes_max?: number;
  speed_kmh_min?: number; speed_kmh_max?: number;
  incline_deg_options?: number[];
  per_side?: boolean;
  text?: string;
};
export interface Exercise {
  item_id: string;
  exercise_id: string;
  name: string;
  target: Target;
  notes?: string;
}
export interface WorkoutBlock {
  id: string;
  name: string;
  required: boolean;
  exercises: Exercise[];
}
export interface Workout {
  workout_id: string;
  name: string;
  kind: 'strength' | 'cardio' | 'mixed' | 'recovery' | 'other';
  workday?: boolean;
  notes?: string;
  blocks: WorkoutBlock[];
}
export interface Program {
  program_id: string;
  version: number;
  name: string;
  schedule_mode: 'manual';
  workouts: Workout[];
  description?: string;
}
export type Outcome = 'done' | 'partial' | 'skipped' | 'modified';
export interface SessionResult {
  session_id: string;
  date: string;
  created_at: string;
  program_id: string;
  program_version: number;
  workout_id: string;
  workout_name: string;
  status: Outcome;
  reason?: string;
  comment?: string;
  planned_snapshot: Workout;
  path?: string;
}
export interface AiProfile {
  goal: string;
  experience: string;
  equipment: string;
  schedule: string;
  preferences: string;
  health: string;
}
export const EMPTY_PROFILE: AiProfile = {
  goal:'', experience:'', equipment:'', schedule:'', preferences:'', health:''
};
export const SLUG = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;
export const KINDS = ['strength','cardio','mixed','recovery','other'] as const;
export const OUTCOMES = ['done','partial','skipped','modified'] as const;
export function createId(prefix: string): string {
  const random = new Uint8Array(8);
  crypto.getRandomValues(random);
  return prefix + '-' + Array.from(random, x => x.toString(16).padStart(2,'0')).join('');
}
export function localDate(date = new Date()): string {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export function toSlug(raw: string): string {
  const clean = raw.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  return /^[a-z]/.test(clean) ? clean.slice(0,55) : createId('program');
}
