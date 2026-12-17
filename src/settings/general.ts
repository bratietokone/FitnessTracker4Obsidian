import type { SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { LanguagePreference, TranslationKey } from '../locales';

export function generalSettings(tracker:FitnessTrackerPlugin,label:(key:TranslationKey)=>string,update:()=>void):SettingDefinitionItem[] {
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
          .setValue(tracker.settings.language)
          .onChange(async value=>{
            if(!['auto','en','es','ru','zh-CN'].includes(value))return;
            tracker.settings.language=value as LanguagePreference;
            await tracker.saveSettings();
            update();
            for(const leaf of tracker.app.workspace.getLeavesOfType('fitness-tracker-view')){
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
    }
  ];
}
