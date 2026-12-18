import type { AiContext } from '../domain/types';
import type { ProfileForAi } from '../domain/profile';
import type { UiLocale } from '../locales';
import { profileText } from '../locales/profile';
import { packageText } from './package-text';

/** Explicit labels and fields for both legacy and structured profile exports. */
export function renderAiProfile(language:UiLocale,profile:Partial<AiContext>|ProfileForAi):string {
  const msg=packageText[language], txt=profileText(language);
  const old=profile as Partial<AiContext>, current=profile as ProfileForAi;
  const lines:string[]=[];
  const add=(name:string,value:string|number|undefined)=>{
    if(value!==undefined&&String(value).trim())lines.push('**'+name+':** '+value);
  };
  add(txt.age,current.age);
  if(current.sex)add(txt.sex,txt[current.sex]);
  add(txt.height,current.heightCm);
  if(current.goals?.length)add(txt.goals,current.goals.join('\n- ').replace(/^/,'\n- '));
  add(txt.priority,current.priorityGoal);
  add(txt.details,current.goalDetails);
  if(current.trainingLevel)add(txt.level,txt[current.trainingLevel]);
  for(const key of ['goal','experience','equipment','schedule','preferences','health'] as const)add(msg.profileKeys[key],old[key]);
  return '# '+msg.profile+'\n\n'+lines.join('\n\n')+'\n';
}
