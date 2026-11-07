import { getLanguage, Notice, Plugin } from 'obsidian';
import { resolveLocale, t } from './locales';
import { DEFAULT_SETTINGS, TrackerSettingTab, type TrackerSettings } from './settings';

export default class FitnessTrackerPlugin extends Plugin {
  settings: TrackerSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) ?? {}) };
    this.addSettingTab(new TrackerSettingTab(this.app, this));
    this.addCommand({
      id: 'show-development-status',
      name: t(resolveLocale(this.settings.language, getLanguage()), 'statusCommand'),
      callback: () => new Notice(
        t(resolveLocale(this.settings.language, getLanguage()), 'statusMessage')
      )
    });
  }
  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
