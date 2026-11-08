import type { TranslationKey } from './en';
export const RU: Record<TranslationKey, string> = {
  language: 'Язык интерфейса',
  languageHelp: 'Язык плагина можно выбрать независимо от Obsidian.',
  auto: 'Автоматически (язык Obsidian)',
  english: 'English', spanish: 'Español', russian: 'Русский', chinese: '简体中文',
  folders: 'Папки хранения',
  programs: 'Программы', results: 'Результаты', exercises: 'Упражнения',
  folderHelp: 'Путь относительно корня хранилища, без перехода к родительской папке.',
  invalidFolder: 'Недопустимый путь к папке.',
  sameDayPolicy: 'Повторное сохранение тренировки за день',
  sameDayPolicyDesc: 'Что делать, если для этой тренировки сегодня уже есть запись.',
  sameDayAsk: 'Всегда спрашивать (рекомендуется)',
  sameDayUpdate: 'Обновлять последнюю запись за сегодня',
  sameDayCreate: 'Всегда создавать отдельную запись',
  statusCommand: 'Показать состояние разработки',
  statusMessage: 'Fitness Tracker пока не выпущен. Функции тренировок ещё не реализованы.'
};
