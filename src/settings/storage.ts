import { Notice, type Setting, type SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { TranslationKey } from '../locales';
import { isValidVaultFolder } from '../storage/paths';

export function storageSettings(tracker:FitnessTrackerPlugin,label:(key:TranslationKey)=>string):SettingDefinitionItem[] {
  const folder=(key:'programsFolder'|'resultsFolder'|'exercisesFolder'|'reportsFolder'|'equipmentFolder',title:TranslationKey,help:TranslationKey='folderHelp')=>({
    name:label(title),desc:label(help),
    render:(setting:Setting)=>{
      setting.addText(input=>input.setValue(typeof tracker.settings[key]==='string'?tracker.settings[key]:'')
        .onChange(async value=>{
          if(!isValidVaultFolder(value,tracker.app.vault.configDir)){new Notice(label('invalidFolder'));return;}
          tracker.settings[key]=value;
          await tracker.saveSettings();
        }));
    }
  });
  return [
    {type:'group',heading:label('folders'),
      items:[folder('programsFolder','programs'),folder('resultsFolder','results'),folder('exercisesFolder','exercises'),folder('reportsFolder','reports'),
        folder('equipmentFolder','equipmentFolder','equipmentFolderHelp')]}
  ];
}
