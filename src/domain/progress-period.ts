import { calendarOrdinal, cycleDayIndex } from './schedule';

export type ProgressPeriod = 'cycle' | '7' | '30' | '90' | 'all' | 'custom';
export type DayRange = {start:number;end:number};
export const progressPeriods:readonly ProgressPeriod[]=['cycle','7','30','90','all','custom'];
export function ordinalDate(day:number):string {
  return new Date(day*86400000).toISOString().slice(0,10);
}

/** Inclusive local calendar-day bounds; no elapsed-hours arithmetic. */
export function resolveProgressRange(period:ProgressPeriod,today:string,days:readonly number[],custom:{from:string;to:string},cycle?:{anchor:string|undefined;length:number}):DayRange|null {
  const end=calendarOrdinal(today);
  if(end===null)return null;
  switch(period){
    case '7':case '30':case '90':return {start:end-Number(period)+1,end};
    case 'cycle':{
      const index=cycleDayIndex(cycle?.anchor,today,cycle?.length??0);
      return index===null?null:{start:end-index,end};
    }
    case 'custom':{
      const start=calendarOrdinal(custom.from),last=calendarOrdinal(custom.to);
      return start===null||last===null||start>last?null:{start,end:last};
    }
    case 'all':{
      if(!days.length)return {start:end,end};
      let first=days[0],last=days[0];
      for(const day of days){first=Math.min(first,day);last=Math.max(last,day);}
      return {start:first,end:last};
    }
  }
}

/** At most 14 bins, daily for short ranges, grouped in 7-day multiples otherwise. */
export function activityRanges(range:DayRange):DayRange[] {
  const length=range.end-range.start+1;
  if(length<=0)return [];
  const step=length<=14?1:7*Math.max(1,Math.ceil(length/84));
  const result:DayRange[]=[];
  for(let start=range.start;start<=range.end;start+=step)result.push({start,end:Math.min(start+step-1,range.end)});
  return result;
}
