import type { AiTask } from './response';

export type LibraryLevel='none'|'short'|'full';
export type HistoryPeriod='7'|'30'|'90'|'all';
export interface ContextSelection {
  profile:boolean;
  health:boolean;
  library:LibraryLevel;
  program:boolean;
  history:boolean;
  historyPeriod:HistoryPeriod;
  /** Absent means all programs, otherwise use exactly this program ID. */
  historyProgramId?:string;
}

/** Fresh values on every task change; health consent never carries over. */
export function taskDefaults(task:AiTask):ContextSelection {
  return {
    profile:task!=='library',health:false,library:'short',
    program:task==='update'||task==='analyze',
    history:task==='update'||task==='analyze',historyPeriod:'30'
  };
}
