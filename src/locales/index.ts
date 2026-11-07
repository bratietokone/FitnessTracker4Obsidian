import { EN, type TranslationKey } from './en';
import { ES } from './es';
import { RU } from './ru';
import { ZH_CN } from './zh-CN';

export type { TranslationKey } from './en';
export type UiLocale = 'en' | 'es' | 'ru' | 'zh-CN';
export type LanguagePreference = 'auto' | UiLocale;

export function localeFromLanguage(value: string): UiLocale {
  const lang = value.toLowerCase().replace(/_/g, '-');
  if (lang === 'ru' || lang.startsWith('ru-')) return 'ru';
  if (lang === 'es' || lang.startsWith('es-')) return 'es';
  if (lang === 'zh' || lang === 'zh-cn' || lang === 'zh-sg' || lang === 'zh-hans' || lang.startsWith('zh-hans-')) return 'zh-CN';
  return 'en';
}
export function resolveLocale(preference: LanguagePreference, appLanguage: string): UiLocale {
  return preference === 'auto' ? localeFromLanguage(appLanguage) : preference;
}
const LOCALIZED: Record<UiLocale, Record<TranslationKey, string>> = {
  en: EN, es: ES, ru: RU, 'zh-CN': ZH_CN
};
export function t(locale: UiLocale, key: TranslationKey): string {
  return LOCALIZED[locale][key] ?? EN[key];
}
