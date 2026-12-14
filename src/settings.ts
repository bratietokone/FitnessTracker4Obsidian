import { App, getLanguage, Notice, PluginSettingTab, Setting } from 'obsidian';
import type FitnessTrackerPlugin from './main';
import { resolveLocale, t, type LanguagePreference, type TranslationKey } from './locales';
import { isValidVaultFolder } from './storage/paths';
import { EMPTY_AI_CONTEXT, type AiContext } from './domain/types';

export interface TrackerSettings {
  language: LanguagePreference;
  programsFolder: string;
  resultsFolder: string;
  exercisesFolder: string;
  activeProgramId: string;
  programCycleStartDates: Record<string, string>;
  sameDayPolicy: 'ask' | 'update' | 'create';
  customReasons: string[];
  aiContext: AiContext;
}
export const DEFAULT_SETTINGS: TrackerSettings = {
  language: 'auto',
  programsFolder: 'Fitness/programs',
  resultsFolder: 'Fitness/results',
  exercisesFolder: 'Fitness/exercises',
  activeProgramId: '',
  programCycleStartDates: {},
  sameDayPolicy: 'ask',
  customReasons: [],
  aiContext: {...EMPTY_AI_CONTEXT}
};
export class TrackerSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly tracker: FitnessTrackerPlugin) { super(app,tracker); }
  display():void {
    const {containerEl}=this;
    containerEl.empty();
    const locale=resolveLocale(this.tracker.settings.language,getLanguage());
    const label=(key:TranslationKey)=>t(locale,key);
    new Setting(containerEl).setName(label('language')).setDesc(label('languageHelp'))
      .addDropdown(input=>input
        .addOption('auto',label('auto'))
        .addOption('en',label('english'))
        .addOption('es',label('spanish'))
        .addOption('ru',label('russian'))
        .addOption('zh-CN',label('chinese'))
        .setValue(this.tracker.settings.language)
        .onChange(async value=>{
          this.tracker.settings.language=value as LanguagePreference;
          await this.tracker.saveSettings();
          this.display();
          const view=this.app.workspace.getLeavesOfType('fitness-tracker-view')[0]?.view;
          if(view && 'refresh' in view && typeof view.refresh==='function') await view.refresh();
        }));
    new Setting(containerEl)
      .setName(label('sameDayPolicy'))
      .setDesc(label('sameDayPolicyDesc'))
      .addDropdown(input => input
        .addOption('ask', label('sameDayAsk'))
        .addOption('update', label('sameDayUpdate'))
        .addOption('create', label('sameDayCreate'))
        .setValue(this.tracker.settings.sameDayPolicy)
        .onChange(async value => {
          this.tracker.settings.sameDayPolicy = value as TrackerSettings['sameDayPolicy'];
          await this.tracker.saveSettings();
        }));
    new Setting(containerEl).setName(label('folders')).setHeading();
    const addPath=(key:'programsFolder'|'resultsFolder'|'exercisesFolder',title:TranslationKey)=>{
      new Setting(containerEl).setName(label(title)).setDesc(label('folderHelp'))
        .addText(input=>input.setValue(typeof this.tracker.settings[key]==='string'?this.tracker.settings[key]:'')
          .onChange(async value=>{
            if(!isValidVaultFolder(value,this.app.vault.configDir)){new Notice(label('invalidFolder'));return;}
            this.tracker.settings[key]=value;
            await this.tracker.saveSettings();
          }));
    };
    addPath('programsFolder','programs');
    addPath('resultsFolder','results');
    addPath('exercisesFolder','exercises');
  }
}
