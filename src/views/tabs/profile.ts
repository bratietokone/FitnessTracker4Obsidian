import type { AiContext } from '../../domain/types';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { exportAiContext } from '../../ai-exchange/ai';
import { button, field, section } from '../components/controls';

export async function renderProfile(root:HTMLElement,t:ViewText,context:AiContext,locale:()=>UiLocale,saveSettings:()=>Promise<void>):Promise<void> {
    const panel=section(root,t('profile'));
    panel.createEl('p',{text:t('profilePurpose'),cls:'fitness-muted'});
    const hints={goal:'profileGoalHint',experience:'profileExperienceHint',
      equipment:'profileEquipmentHint',schedule:'profileScheduleHint',
      preferences:'profilePreferencesHint',health:'profileHealthHint'};
    for(const key of ['goal','experience','equipment','schedule','preferences','health'] as const) {
      const input=field(panel,t(key),context[key],value=>{context[key]=value;void saveSettings();},true);
      input.placeholder=t(hints[key]);
      input.setAttribute('aria-label',t(key));
    }
    button(panel,t('exportContext'),async()=>{
      const lang=locale();
      await exportAiContext(lang,context);
    },'fitness-primary');
  }
