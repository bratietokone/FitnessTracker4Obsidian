import { styleSelect } from '../views/components/styled-select';
import type { SettingDefinitionItem } from 'obsidian';
import type FitnessTrackerPlugin from '../main';
import type { LanguagePreference, TranslationKey } from '../locales';

export function generalSettings(tracker:FitnessTrackerPlugin,label:(key:TranslationKey)=>string,update:()=>void):SettingDefinitionItem[] {
  return [
    {
      name:label('language'),desc:label('languageHelp'),
      render:setting=>{
        setting.addDropdown(input=>{
          input.selectEl.setAttribute('aria-label',label('language'));styleSelect(input.selectEl);
          input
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
          });
        });
      }
    },
    {
      name:label('sameDayPolicy'),desc:label('sameDayPolicyDesc'),
      render:setting=>{
        setting.addDropdown(input=>{
          input.selectEl.setAttribute('aria-label',label('sameDayPolicy'));styleSelect(input.selectEl);
          input.addOption('ask',label('sameDayAsk')).addOption('update',label('sameDayUpdate')).addOption('create',label('sameDayCreate'))
            .setValue(tracker.settings.sameDayPolicy).onChange(async value=>{
              if(value!=='ask'&&value!=='update'&&value!=='create')return;
              tracker.settings.sameDayPolicy=value;await tracker.saveSettings();
            });
        });
      }
    }
  ];
}
