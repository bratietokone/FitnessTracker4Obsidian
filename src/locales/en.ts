/** Canonical translation keys. */
export const EN = {
  language: 'Interface language',
  languageHelp: 'Choose the plugin language independently of Obsidian.',
  auto: 'Automatic (Obsidian language)',
  english: 'English', spanish: 'Español', russian: 'Русский', chinese: '简体中文',
  folders: 'Storage folders',
  programs: 'Programs', results: 'Results', exercises: 'Exercises',
  folderHelp: 'Vault-relative folder. No parent traversal allowed.',
  invalidFolder: 'Invalid folder path.',
  statusCommand: 'Show development status',
  statusMessage: 'Fitness Tracker is an unreleased scaffold. Workout features are not yet available.'
} as const;
export type TranslationKey = keyof typeof EN;
