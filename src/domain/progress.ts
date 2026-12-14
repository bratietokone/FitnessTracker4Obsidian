import type { SessionResult } from './types';

/** Counts session outcomes, not completed exercises or observed measurements. */
export function summarizeSessions(results: readonly SessionResult[]) {
  const counts={done:0,changed:0,skipped:0,recovery:0};
  for(const result of results){
    switch(result.status){
      case 'done': counts.done++; break;
      case 'partial':
      case 'modified': counts.changed++; break;
      case 'skipped': counts.skipped++; break;
      case 'recovery': counts.recovery++; break;
    }
  }
  return counts;
}
