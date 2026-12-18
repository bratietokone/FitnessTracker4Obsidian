import { profileForAi, type FitnessProfile, type ProfileForAi } from '../domain/profile';
import type { AiContext, TrainingProgram, SessionResult } from '../domain/types';
import type { ExerciseCard } from '../domain/exercise';
import { exerciseKey } from '../domain/exercise';
import { calendarOrdinal } from '../domain/schedule';
import { localDateKey } from '../domain/types';
import { ordinalDate, resolveProgressRange } from '../domain/progress-period';
import type { AiTask } from './response';
import type { ContextSelection } from './task-profiles';

export interface ContextInput {
  profile?:AiContext|FitnessProfile;
  exercises?:readonly ExerciseCard[];
  program?:TrainingProgram;
  results?:readonly SessionResult[];
  today:string;
}
export interface LibraryEntry {
  exercise_id:string;
  title:string;
  aliases:string[];
  category?:string;
  primary_muscles:string[];
  secondary_muscles:string[];
  equipment:string[];
  description?:string;
  /** Optional export-only archive references; never native vault paths. */
  image?:string;
  additional_images?:{path:string;alt:string}[];
}
export interface PreparedContext {
  profile?:Partial<AiContext>|ProfileForAi;
  library?:{
    level:'short'|'full';
    vocabulary:{categories:string[];muscles:string[];equipment:string[]};
    exercises:LibraryEntry[];
  };
  program?:TrainingProgram;
  history?:{
    period:ContextSelection['historyPeriod'];
    program_id?:string;
    from:string;
    to:string;
    records:SessionResult[];
  };
}
const copy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
const unique=(values:string[])=>[...new Set(values.filter(Boolean))].sort();

/** Pure context preparation: absent means not included; empty collections mean
 * the source was read successfully and contains no matching records. */
export function prepareContext(task:AiTask,selection:ContextSelection,input:ContextInput):PreparedContext {
  const result:PreparedContext={};
  if(task==='update'&&(!selection.program||!input.program))throw new Error('Update requires a selected program');
  if(selection.profile){
    if(!input.profile)throw new Error('Selected profile is unavailable');
    if('format' in input.profile)result.profile=profileForAi(input.profile,input.today,selection.health);
    else {
      const {goal,experience,equipment,schedule,preferences,health}=input.profile;
      result.profile={goal,experience,equipment,schedule,preferences,...(selection.health?{health}:{})};
    }
  }
  if(selection.library!=='none'){
    if(!input.exercises)throw new Error('Selected library is unavailable');
    const seen=new Set<string>();
    const exercises:LibraryEntry[]=input.exercises.map(card=>{
      const key=exerciseKey(card.id);
      if(seen.has(key))throw new Error('Duplicate exercise ID: '+card.id);
      seen.add(key);
      return {
        exercise_id:card.id,title:card.title,aliases:[...card.aliases],category:card.category,
        primary_muscles:[...card.primaryMuscles],secondary_muscles:[...card.secondaryMuscles],
        equipment:[...card.equipment],...(selection.library==='full'?{description:card.body}:{})
      };
    });
    result.library={
      level:selection.library,
      vocabulary:{categories:unique(exercises.map(x=>x.category??'')),
        muscles:unique(exercises.flatMap(x=>[...x.primary_muscles,...x.secondary_muscles])),
        equipment:unique(exercises.flatMap(x=>x.equipment))},
      exercises
    };
  }
  if(selection.program){
    if(!input.program)throw new Error('Selected program is unavailable');
    result.program=copy(input.program);
  }
  if(selection.history){
    if(!input.results)throw new Error('Selected history is unavailable');
    const dated=input.results.filter(r=>!selection.historyProgramId||r.programId===selection.historyProgramId).map(record=>{
      const day=calendarOrdinal(localDateKey(new Date(record.occurredAt)));
      if(day===null)throw new Error('Invalid result date: '+record.id);
      return {day,record};
    });
    const range=resolveProgressRange(selection.historyPeriod,input.today,dated.map(x=>x.day),{from:'',to:''});
    if(!range)throw new Error('Invalid history period');
    result.history={
      period:selection.historyPeriod,program_id:selection.historyProgramId,
      from:ordinalDate(range.start),to:ordinalDate(range.end),
      records:copy(dated.filter(x=>x.day>=range.start&&x.day<=range.end).map(x=>x.record).sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.id.localeCompare(b.id)))
    };
  }
  return result;
}
