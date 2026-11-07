import { App, getLanguage, Notice, PluginSettingTab, Setting } from 'obsidian';
import type FitnessTrackerPlugin from './main';
import { resolveLocale, t, type LanguagePreference, type TranslationKey } from './locales';
import { isValidVaultFolder } from './storage/paths';

export interface TrackerSettings {
  language: LanguagePreference;
  programsFolder: string;
  resultsFolder: string;
  exercisesFolder: string;
  aiExportFolder: string;
  profileFile: string;
  activeProgramId: string;
}
export const DEFAULT_SETTINGS: TrackerSettings = {
  language:'auto',
  programsFolder:'Fitness/programs',
  resultsFolder:'Fitness/results',
  exercisesFolder:'Fitness/exercises',
  aiExportFolder:'Fitness/ai-exports',
  profileFile:'Fitness/ai-context.md',
  activeProgramId:''
};

function validProfileFile(value:string):boolean {
  const idx=value.lastIndexOf('/');
  return idx>0&&value.endsWith('.md')&&isValidVaultFolder(value.slice(0,idx))&&/^[a-z][a-z0-9-]*\.md$/.test(value.slice(idx+1));
}
export function validateSettings(s:TrackerSettings):void {
  for(const key of ['programsFolder','resultsFolder','exercisesFolder','aiExportFolder'] as const){
    if(!isValidVaultFolder(s[key]))throw new Error('Unsafe folder: '+key);
  }
  if(!validProfileFile(s.profileFile))throw new Error('Unsafe profile file path');
  const dirs=[s.programsFolder,s.resultsFolder,s.exercisesFolder,s.aiExportFolder];
  if(new Set(dirs).size!==dirs.length)throw new Error('Folders must be different');
  if(dirs.some(a=>dirs.some(b=>a!==b&&(a.startsWith(b+'/')||b.startsWith(a+'/')))))throw new Error('Do not nest managed folders');
  if(dirs.some(x=>s.profileFile.startsWith(x+'/')))throw new Error('AI profile must live outside managed folders');
  if(!['auto','en','es','ru','zh-CN'].includes(s.language))throw new Error('Unsupported language');
}

export class TrackerSettingTab extends PluginSettingTab {
  constructor(app:App,private readonly tracker:FitnessTrackerPlugin){super(app,tracker);}
  display():void {
    const {containerEl}=this;containerEl.empty();
    const locale=resolveLocale(this.tracker.settings.language,getLanguage());
    const label=(key:TranslationKey)=>t(locale,key);
    new Setting(containerEl).setName(label('language')).setDesc(label('languageHelp'))
      .addDropdown(input=>input
        .addOption('auto',label('auto')).addOption('en',label('english'))
        .addOption('es',label('spanish')).addOption('ru',label('russian'))
        .addOption('zh-CN',label('chinese'))
        .setValue(this.tracker.settings.language)
        .onChange(async value=>{
          const previous=this.tracker.settings.language;
          this.tracker.settings.language=value as LanguagePreference;
          try{validateSettings(this.tracker.settings);await this.tracker.saveSettings();}
          catch(e){this.tracker.settings.language=previous;new Notice(String(e));}
          this.display();
        }));
    new Setting(containerEl).setName(label('folders')).setHeading();
    for(const [key,title] of [
      ['programsFolder','programs'],['resultsFolder','results'],['exercisesFolder','exercises']
    ] as const){
      new Setting(containerEl).setName(label(title)).setDesc(label('folderHelp'))
        .addText(input=>input.setValue(this.tracker.settings[key]).onChange(async value=>{
          const previous=this.tracker.settings[key];
          this.tracker.settings[key]=value;
          try{validateSettings(this.tracker.settings);await this.tracker.saveSettings();}
          catch(e){this.tracker.settings[key]=previous;new Notice(String(e));}
        }));
    }
  }
}
