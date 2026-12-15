import type { UiLocale } from '..';
import { EN_VIEW } from './en';
import { ES_VIEW } from './es';
import { RU_VIEW } from './ru';
import { ZH_CN_VIEW } from './zh-CN';

export type ViewText = (key:string)=>string;
const LOCALIZED: Record<UiLocale,Record<string,string>> = {
  en:EN_VIEW, es:ES_VIEW, ru:RU_VIEW, 'zh-CN':ZH_CN_VIEW
};
export function viewText(locale:UiLocale,key:string):string {
  return LOCALIZED[locale][key] || LOCALIZED.en[key] || key;
}
