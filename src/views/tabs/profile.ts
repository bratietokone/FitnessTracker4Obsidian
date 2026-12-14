import type { AiContext } from '../../domain/types';
import type { UiLocale } from '../../locales';
import type { ViewText } from '../../locales/view';
import { exportAiContext } from '../../ai-exchange/ai';
import { actionButton, field, pageHeading, surface } from '../components/controls';

export async function renderProfile(root:HTMLElement,t:ViewText,context:AiContext,locale:()=>UiLocale,saveSettings:()=>Promise<void>):Promise<void> {
    root.addClass('fitness-secondary-page');
    pageHeading(root,t('profile'));
    root.createEl('p',{text:t('profilePurpose'),cls:'fitness-muted'});
    const panel=surface(root,t('profileTraining'),'user-round');
    const hints={goal:'profileGoalHint',experience:'profileExperienceHint',
      equipment:'profileEquipmentHint',schedule:'profileScheduleHint',
      preferences:'profilePreferencesHint',health:'profileHealthHint'};
    const add=(parent:HTMLElement,key:keyof AiContext)=>{
      const input=field(parent,t(key),context[key],value=>{context[key]=value;void saveSettings();},true);
      input.placeholder=t(hints[key]);
      input.setAttribute('aria-label',t(key));
    };
    for(const key of ['goal','experience','equipment','schedule','preferences'] as const)add(panel,key);
    const health=surface(root,t('profileHealth'),'shield');
    add(health,'health');
    root.createEl('p',{text:t('profileExportHint'),cls:'fitness-muted'});
    actionButton(root,t('exportContext'),'download',async()=>{
      const lang=locale();
      await exportAiContext(lang,context);
    },'fitness-primary');
}
