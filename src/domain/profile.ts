import type { AiContext } from './types';

export const TRAINING_LEVELS = ['', 'beginner', 'intermediate', 'advanced'] as const;
export type TrainingLevel = typeof TRAINING_LEVELS[number];
export const PROFILE_SEXES = ['', 'female', 'male', 'other'] as const;
export type ProfileSex = typeof PROFILE_SEXES[number];

/** Local profile, not an AI exchange document. Empty values are intentional. */
export interface FitnessProfile {
  format: 'fitness-profile';
  schemaVersion: 1;
  name: string;
  birthDate: string;
  sex: ProfileSex;
  heightCm: number | null;
  goals: string[];
  priorityGoal: string;
  goalDetails: string;
  trainingLevel: TrainingLevel;
  experience: string;
  schedule: string;
  preferences: string;
  health: string;
  /** Preserve old equipment prose until the equipment editor can take it over. */
  legacyEquipment: string;
}

export function emptyProfile(): FitnessProfile {
  return {format:'fitness-profile',schemaVersion:1,name:'',birthDate:'',sex:'',heightCm:null,goals:[],priorityGoal:'',goalDetails:'',
    trainingLevel:'',experience:'',schedule:'',preferences:'',health:'',legacyEquipment:''};
}

/** Keep the exact existing prose; do not guess selections or extract health data. */
export function profileFromLegacy(context: AiContext): FitnessProfile {
  const field=(key:keyof AiContext)=>typeof context[key]==='string'?context[key]:'';
  return {...emptyProfile(),goalDetails:field('goal'),experience:field('experience'),
    schedule:field('schedule'),preferences:field('preferences'),health:field('health'),legacyEquipment:field('equipment')};
}

function validDate(value: string): boolean {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000-'))return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

/** Dates are local calendar dates supplied by the caller, not UTC timestamps. */
export function ageOn(birthDate: string, today: string): number | undefined {
  if(!validDate(today))throw new Error('Invalid reference date');
  if(!birthDate)return undefined;
  if(!validDate(birthDate)||birthDate>today)throw new Error('Invalid birth date');
  return Number(today.slice(0,4))-Number(birthDate.slice(0,4))-(today.slice(5)<birthDate.slice(5)?1:0);
}

const textFields=['name','birthDate','priorityGoal','goalDetails','experience','schedule','preferences','health','legacyEquipment'] as const;

/** Reject unknown schema/fields rather than losing data during a later save. */
export function isFitnessProfile(value: unknown): value is FitnessProfile {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const raw=value as Record<string,unknown>;
  const keys=['format','schemaVersion','goals','trainingLevel','sex','heightCm',...textFields];
  if(Object.keys(raw).length!==keys.length||keys.some(key=>!Object.prototype.hasOwnProperty.call(raw,key)))return false;
  if(raw.format!=='fitness-profile'||raw.schemaVersion!==1||
    textFields.some(key=>typeof raw[key]!=='string')||!TRAINING_LEVELS.some(level=>level===raw.trainingLevel))return false;
  if(!PROFILE_SEXES.some(sex=>sex===raw.sex)||!(raw.heightCm===null||
    typeof raw.heightCm==='number'&&Number.isFinite(raw.heightCm)&&raw.heightCm>0))return false;
  const {birthDate,goals,priorityGoal}=raw;
  if(typeof birthDate!=='string'||(birthDate!==''&&!validDate(birthDate))||typeof priorityGoal!=='string')return false;
  if(!Array.isArray(goals)||!goals.every((goal:unknown)=>typeof goal==='string'&&goal.length>0&&goal===goal.trim()))return false;
  if(new Set(goals).size!==goals.length)return false;
  return priorityGoal===''||goals.includes(priorityGoal);
}

/** Additive v1 migration: only the exact former schema is accepted. */
export function normalizeStoredProfile(raw:unknown):FitnessProfile {
  if(isFitnessProfile(raw))return raw;
  if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&!('sex' in raw)&&!('heightCm' in raw)){
    const migrated={...raw,sex:'',heightCm:null};
    if(isFitnessProfile(migrated))return migrated;
  }
  throw new Error('Invalid profile schema');
}

export interface ProfileForAi {
  age?: number;
  sex?: Exclude<ProfileSex,''>;
  heightCm?: number;
  goals?: string[];
  priorityGoal?: string;
  goalDetails?: string;
  trainingLevel?: Exclude<TrainingLevel,''>;
  experience?: string;
  schedule?: string;
  preferences?: string;
  equipment?: string;
  health?: string;
}

/** An explicit allowlist. Name and raw birth date are never exported by this projection.
 * Health consent belongs to the individual export, not the saved profile. */
export function profileForAi(profile: FitnessProfile, today: string, includeHealth=false): ProfileForAi {
  if(!isFitnessProfile(profile))throw new Error('Invalid profile');
  const age=ageOn(profile.birthDate,today);
  return {
    ...(age!==undefined?{age}:{}),
    ...(profile.sex?{sex:profile.sex}:{}),
    ...(profile.heightCm!==null?{heightCm:profile.heightCm}:{}),
    ...(profile.goals.length?{goals:[...profile.goals]}:{}),
    ...(profile.priorityGoal?{priorityGoal:profile.priorityGoal}:{}),
    ...(profile.goalDetails.trim()?{goalDetails:profile.goalDetails}:{}),
    ...(profile.trainingLevel?{trainingLevel:profile.trainingLevel}:{}),
    ...(profile.experience.trim()?{experience:profile.experience}:{}),
    ...(profile.schedule.trim()?{schedule:profile.schedule}:{}),
    ...(profile.preferences.trim()?{preferences:profile.preferences}:{}),
    ...(profile.legacyEquipment.trim()?{equipment:profile.legacyEquipment}:{}),
    ...(includeHealth&&profile.health.trim()?{health:profile.health}:{})
  };
}
