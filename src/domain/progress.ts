import { localDateKey, type SessionResult } from './types';
import { calendarOrdinal } from './schedule';
import { activityRanges, type DayRange } from './progress-period';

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

export type OutcomeCounts = ReturnType<typeof summarizeSessions>;
export function recordedCompletion(counts:OutcomeCounts):number|null {
  const total=counts.done+counts.changed+counts.skipped;
  return total===0?null:counts.done/total;
}

export function sessionDay(result:SessionResult):number|null {
  return calendarOrdinal(localDateKey(new Date(result.occurredAt)));
}
export function activityByRange(results:readonly SessionResult[],range:DayRange) {
  const bins=activityRanges(range).map(bounds=>({...bounds,counts:summarizeSessions([])}));
  for(const result of results){
    const day=sessionDay(result);
    if(day===null||day<range.start||day>range.end)continue;
    const bin=bins.find(b=>day>=b.start&&day<=b.end);
    if(!bin)continue;
    const counts=summarizeSessions([result]);
    for(const key of ['done','changed','skipped','recovery'] as const)bin.counts[key]+=counts[key];
  }
  return bins;
}

/** One reason per recorded deviation. Unrecorded days and recovery are excluded. */
export function summarizeDeviationReasons(results:readonly SessionResult[]) {
  const counts=new Map<string|null,number>();
  let total=0;
  for(const result of results){
    if(result.status!=='partial'&&result.status!=='modified'&&result.status!=='skipped')continue;
    const reason=result.reason?.trim()||null;
    counts.set(reason,(counts.get(reason)??0)+1);
    total++;
  }
  const reasons=Array.from(counts,([reason,count])=>({reason,count}))
    .sort((a,b)=>b.count-a.count||(a.reason===null?1:b.reason===null?-1:a.reason<b.reason?-1:a.reason>b.reason?1:0));
  return {total,reasons};
}
