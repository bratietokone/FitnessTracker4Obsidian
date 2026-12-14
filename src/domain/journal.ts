import type { SessionResult, WorkoutStatus } from './types';

export const journalPageSizes=[25,50,100] as const;
export type JournalPageSize=typeof journalPageSizes[number];
export function normalizeJournalPageSize(value:unknown):JournalPageSize {
  return journalPageSizes.find(size=>size===value)??25;
}
export function isDeviation(result:SessionResult):boolean {
  return result.status==='partial'||result.status==='modified'||result.status==='skipped';
}
export function deviationReason(result:SessionResult):string|null {
  return result.reason?.trim()||null;
}
export function journalDayKey(result:SessionResult):string {
  return JSON.stringify([result.programId,result.workoutId]);
}
export interface JournalFilters {
  query:string;
  status:WorkoutStatus|'';
  day:string;
  /** undefined: all; null: deviation without reason; string: recorded reason */
  reason:string|null|undefined;
}
export interface JournalEntry {
  result:SessionResult;
  searchText:string;
}
export function filterJournal<T extends JournalEntry>(entries:readonly T[],filters:JournalFilters):T[] {
  const tokens=filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(({result,searchText})=>
    (!filters.status||result.status===filters.status)&&
    (!filters.day||journalDayKey(result)===filters.day)&&
    (filters.reason===undefined||(isDeviation(result)&&deviationReason(result)===filters.reason))&&
    tokens.every(token=>searchText.includes(token)));
}
export function paginateJournal<T>(entries:readonly T[],requestedPage:number,size:JournalPageSize) {
  const pages=Math.max(1,Math.ceil(entries.length/size));
  const page=Math.min(pages,Math.max(1,Number.isFinite(requestedPage)?Math.trunc(requestedPage):1));
  const offset=(page-1)*size;
  return {page,pages,from:entries.length?offset+1:0,to:Math.min(offset+size,entries.length),items:entries.slice(offset,offset+size)};
}
