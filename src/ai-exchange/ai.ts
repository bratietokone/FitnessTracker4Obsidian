import { localDateKey, type AiContext } from '../domain/types';
import { profileForAi, type FitnessProfile } from '../domain/profile';
import type { UiLocale } from '../locales';
import { renderAiProfile } from './profile-text';

export function downloadBlob(blob:Blob,name:string):void {
  const url=URL.createObjectURL(blob);
  const anchor=activeDocument.body.createEl('a');
  anchor.href=url;anchor.download=name;anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Standalone profile export never includes the dedicated health field. */
export function buildAiContext(language:UiLocale,profile:AiContext|FitnessProfile):Blob {
  const text=renderAiProfile(language,'format' in profile?profileForAi(profile,localDateKey()):{
    goal:profile.goal,experience:profile.experience,equipment:profile.equipment,schedule:profile.schedule,preferences:profile.preferences
  });
  return new Blob([text],{type:'text/markdown;charset=utf-8'});
}
export async function exportAiContext(language:UiLocale,profile:AiContext|FitnessProfile):Promise<void> {
  downloadBlob(buildAiContext(language,profile),'ai-context.md');
}
