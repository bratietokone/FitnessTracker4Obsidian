import { App, getLanguage, Notice, PluginSettingTab, type SettingDefinitionItem, type Setting } from 'obsidian';
import type FitnessTrackerPlugin from './main';
import { resolveLocale, t, type LanguagePreference, type TranslationKey } from './locales';
import { isValidVaultFolder } from './storage/paths';
import type { PageSize } from './domain/pagination';
import { EMPTY_AI_CONTEXT, type AiContext } from './domain/types';
import { viewText } from './locales/view';
import { SettingsAiExperiment } from './views/settings/ai-experiment';

export interface TrackerSettings {
  language: LanguagePreference;
  programsFolder: string;
  resultsFolder: string;
  exercisesFolder: string;
  reportsFolder: string;
  activeProgramId: string;
  programCycleStartDates: Record<string, string>;
  sameDayPolicy: 'ask' | 'update' | 'create';
  customReasons: string[];
  journalPageSize: PageSize;
  libraryPageSize: PageSize;
  aiContext: AiContext;
}
export const DEFAULT_SETTINGS: TrackerSettings = {
  language: 'auto',
  programsFolder: 'Fitness/programs',
  resultsFolder: 'Fitness/results',
  exercisesFolder: 'Fitness/exercises',
  reportsFolder: 'Fitness/reports',
  activeProgramId: '',
  programCycleStartDates: {},
  sameDayPolicy: 'ask',
  customReasons: [],
  journalPageSize:25,
  libraryPageSize:25,
  aiContext: {...EMPTY_AI_CONTEXT}
};
export class TrackerSettingTab extends PluginSettingTab {
  private aiExperiment?:SettingsAiExperiment;
  constructor(app: App, private readonly tracker: FitnessTrackerPlugin) {
    super(app,tracker);
    tracker.register(()=>this.aiExperiment?.dispose());
  }
  hide():void {
    this.aiExperiment?.dispose();
    this.aiExperiment=undefined;
    super.hide();
  }
  getSettingDefinitions():SettingDefinitionItem[] {
    const locale=resolveLocale(this.tracker.settings.language,getLanguage());
    const label=(key:TranslationKey)=>t(locale,key);
    const folder=(key:'programsFolder'|'resultsFolder'|'exercisesFolder'|'reportsFolder',title:TranslationKey)=>({
      name:label(title),desc:label('folderHelp'),
      render:(setting:Setting)=>{
        setting.addText(input=>input.setValue(typeof this.tracker.settings[key]==='string'?this.tracker.settings[key]:'')
          .onChange(async value=>{
            if(!isValidVaultFolder(value,this.app.vault.configDir)){new Notice(label('invalidFolder'));return;}
            this.tracker.settings[key]=value;
            await this.tracker.saveSettings();
          }));
      }
    });
    return [
      {
        name:label('language'),desc:label('languageHelp'),
        render:setting=>{
          setting.addDropdown(input=>input
            .addOption('auto',label('auto'))
            .addOption('en',label('english'))
            .addOption('es',label('spanish'))
            .addOption('ru',label('russian'))
            .addOption('zh-CN',label('chinese'))
            .setValue(this.tracker.settings.language)
            .onChange(async value=>{
              if(!['auto','en','es','ru','zh-CN'].includes(value))return;
              this.tracker.settings.language=value as LanguagePreference;
              await this.tracker.saveSettings();
              this.update();
              for(const leaf of this.app.workspace.getLeavesOfType('fitness-tracker-view')){
                const view=leaf.view;
                if('refresh' in view && typeof view.refresh==='function')await view.refresh();
              }
            }));
        }
      },
      {
        name:label('sameDayPolicy'),desc:label('sameDayPolicyDesc'),
        control:{
          type:'dropdown',key:'sameDayPolicy',
          options:{ask:label('sameDayAsk'),update:label('sameDayUpdate'),create:label('sameDayCreate')}
        }
      },
      {
        type:'group',heading:label('folders'),
        items:[folder('programsFolder','programs'),folder('resultsFolder','results'),folder('exercisesFolder','exercises'),folder('reportsFolder','reports')]
      },
      {
        name:viewText(locale,'settingsAiExperiment'),desc:viewText(locale,'settingsAiExperimentHint'),
        render:setting=>{
          this.aiExperiment?.dispose();
          this.aiExperiment=new SettingsAiExperiment(setting,this.tracker);
        }
      }
    ];
  }
}
