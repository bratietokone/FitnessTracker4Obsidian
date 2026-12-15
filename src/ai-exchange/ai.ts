import type { AiContext } from '../domain/types';
import type { UiLocale } from '../locales';
import { packageText } from './package-text';

export function downloadBlob(blob:Blob,name:string):void {
  const url=URL.createObjectURL(blob);
  const anchor=activeDocument.body.createEl('a');
  anchor.href=url;anchor.download=name;anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Standalone profile export never includes the dedicated health field. */
export function buildAiContext(language:UiLocale,profile:AiContext):Blob {
  const msg=packageText[language];
  const keys=['goal','experience','equipment','schedule','preferences'] as const;
  const text='# '+msg.profile+'\n\n'+keys.filter(key=>profile[key].trim()).map(key=>'**'+msg.profileKeys[key]+':** '+profile[key]).join('\n\n')+'\n';
  return new Blob([text],{type:'text/markdown;charset=utf-8'});
}
export async function exportAiContext(language:UiLocale,profile:AiContext):Promise<void> {
  downloadBlob(buildAiContext(language,profile),'ai-context.md');
}
