import { App, getLanguage, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from './main';
import { resolveLocale, t, type LanguagePreference } from './locales';
import type { PageSize } from './domain/pagination';
import { EMPTY_AI_CONTEXT, type AiContext } from './domain/types';
import { generalSettings } from './settings/general';
import { profileSettings } from './settings/profile';
import { storageSettings } from './settings/storage';
import { equipmentSettings } from './settings/equipment/page';
import { catalogSettings } from './settings/equipment/catalog/page';
import { catalogText } from './locales/equipment-catalog';
import { DEFAULT_EQUIPMENT_FOLDER } from './storage/equipment';

export interface TrackerSettings {
  language: LanguagePreference;
  programsFolder: string;
  resultsFolder: string;
  exercisesFolder: string;
  reportsFolder: string;
  equipmentFolder: string;
  activeProgramId: string;
  programCycleStartDates: Record<string, string>;
  sameDayPolicy: 'ask' | 'update' | 'create';
  customReasons: string[];
  journalPageSize: PageSize;
  libraryPageSize: PageSize;
  aiContext: AiContext;
  profileMigrated: boolean;
}
export const DEFAULT_SETTINGS: TrackerSettings = {
  language: 'auto',
  programsFolder: 'Fitness/programs',
  resultsFolder: 'Fitness/results',
  exercisesFolder: 'Fitness/exercises',
  reportsFolder: 'Fitness/reports',
  equipmentFolder: DEFAULT_EQUIPMENT_FOLDER,
  activeProgramId: '',
  programCycleStartDates: {},
  sameDayPolicy: 'ask',
  customReasons: [],
  journalPageSize:25,
  libraryPageSize:25,
  aiContext: {...EMPTY_AI_CONTEXT},
  profileMigrated:false
};
export class TrackerSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly tracker: FitnessTrackerPlugin) { super(app,tracker); }
  getSettingDefinitions():SettingDefinitionItem[] {
    const locale=resolveLocale(this.tracker.settings.language,getLanguage());
    const label=(key:import('./locales').TranslationKey)=>t(locale,key);
    const catalog=catalogText(locale);
    return [
      {type:'page',name:label('sectionGeneral'),desc:label('sectionGeneralDesc'),
        items:generalSettings(this.tracker,label,()=>this.update())},
      {type:'page',name:label('sectionProfile'),desc:label('sectionProfileDesc'),
        items:profileSettings(this.tracker,locale)},
      {type:'page',name:label('sectionEquipment'),desc:label('sectionEquipmentDesc'),
        items:equipmentSettings(this.tracker,locale)},
      {type:'page',name:catalog.title,desc:catalog.description,items:catalogSettings(this.tracker,locale)},
      {type:'page',name:label('sectionAi'),desc:label('sectionAiDesc'),
        items:[{name:label('sectionPending'),desc:label('sectionAiPending')}]},
      {type:'page',name:label('sectionStorage'),desc:label('sectionStorageDesc'),
        items:storageSettings(this.tracker,label)}
    ];
  }
}
