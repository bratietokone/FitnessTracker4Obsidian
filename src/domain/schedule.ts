/** Calendar-day based selection for repeating programs.
 * ISO YYYY-MM-DD represents a local calendar date, not a UTC timestamp.
 * UTC day ordinals avoid daylight-saving changes between local midnights.
 */
export function calendarOrdinal(day: string): number | null {
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if(!match)return null;
  const year=Number(match[1]),month=Number(match[2]),date=Number(match[3]);
  if(year<100 || month<1 || month>12 || date<1 || date>31)return null;
  const millis=Date.UTC(year,month-1,date);
  if(!Number.isFinite(millis))return null;
  const ordinal=millis/86400000;
  if(!Number.isSafeInteger(ordinal))return null;
  return new Date(millis).toISOString().slice(0,10)===day?ordinal:null;
}
/** Returns null for an unset anchor, a future cycle, or an invalid program length. */
export function cycleDayIndex(anchor: string | undefined, today: string, count: number): number | null {
  if(!anchor || !Number.isSafeInteger(count) || count<=0)return null;
  const start=calendarOrdinal(anchor);
  const current=calendarOrdinal(today);
  if(start===null || current===null || current<start)return null;
  return (current-start)%count;
}
