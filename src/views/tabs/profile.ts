import type FitnessTrackerPlugin from '../../main';
import type { UiLocale } from '../../locales';
import { profileText } from '../../locales/profile';
import type { ViewText } from '../../locales/view';
import { exportAiContext } from '../../ai-exchange/ai';
import { actionButton, field, pageHeading, surface } from '../components/controls';

export async function renderProfile(root:HTMLElement,t:ViewText,tracker:FitnessTrackerPlugin,locale:()=>UiLocale):Promise<void> {
  const snapshot=await tracker.profileStore.read();
  const profile=snapshot.profile,txt=profileText(locale());
  root.addClass('fitness-secondary-page');
  pageHeading(root,t('profile'));
  root.createEl('p',{text:txt.oldView,cls:'fitness-muted'});
  const panel=surface(root,t('profileTraining'),'user-round');
  const readOnly=(parent:HTMLElement,label:string,value:string,multiline=true)=>{
    const input=field(parent,label,value,()=>{},multiline);
    input.readOnly=true;
    input.setAttribute('aria-label',label);
  };
  readOnly(panel,txt.name,profile.name,false);
  readOnly(panel,txt.birth,profile.birthDate,false);
  readOnly(panel,txt.sex,profile.sex?txt[profile.sex]:txt.none,false);
  readOnly(panel,txt.height,profile.heightCm===null?'':String(profile.heightCm),false);
  readOnly(panel,txt.goals,profile.goals.join('\n'));
  readOnly(panel,txt.priority,profile.priorityGoal);
  readOnly(panel,txt.details,profile.goalDetails);
  readOnly(panel,txt.level,profile.trainingLevel?txt[profile.trainingLevel]:txt.none,false);
  readOnly(panel,txt.experience,profile.experience);
  readOnly(panel,txt.schedule,profile.schedule);
  readOnly(panel,txt.preferences,profile.preferences);
  readOnly(panel,txt.equipment,profile.legacyEquipment);
  const health=surface(root,t('profileHealth'),'shield');
  readOnly(health,txt.health,profile.health);
  root.createEl('p',{text:t('profileExportHint'),cls:'fitness-muted'});
  actionButton(root,t('exportContext'),'download',async()=>{
    const latest=await tracker.profileStore.read();
    await exportAiContext(locale(),latest.file?latest.profile:{...tracker.settings.aiContext});
  },'fitness-primary');
}
