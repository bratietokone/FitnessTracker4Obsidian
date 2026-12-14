import { calendarOrdinal } from '../domain/schedule';
import type { UiLocale } from './index';

const dateLocales:Record<UiLocale,string>={en:'en-US',es:'es-ES',ru:'ru-RU','zh-CN':'zh-CN'};

/** Calendar dates are UI-localized, never interpreted as local instants. */
export function calendarDateFormatter(locale:UiLocale,options:Intl.DateTimeFormatOptions={day:'2-digit',month:'2-digit',year:'numeric'}):Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(dateLocales[locale],{...options,timeZone:'UTC'});
}
export function formatCalendarOrdinal(day:number,formatter:Intl.DateTimeFormat):string {
  return formatter.format(new Date(day*86400000));
}
export function formatCalendarKey(key:string,formatter:Intl.DateTimeFormat):string {
  const day=calendarOrdinal(key);
  return day===null?key:formatCalendarOrdinal(day,formatter);
}
