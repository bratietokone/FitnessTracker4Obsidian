import { App, Component, MarkdownRenderer, TFile } from 'obsidian';
import type { ExerciseCard } from '../../domain/exercise';
import type { ViewText } from '../../locales/view';
import { decorativeIcon } from './controls';

const imageExtensions=new Set(['png','jpg','jpeg','webp','gif','avif','bmp','svg']);
function localImage(app:App,reference:string,source:string):TFile|undefined {
  const link=reference.trim().replace(/^!?\[\[([\s\S]+)\]\]$/,'$1').split('|')[0].split('#')[0].trim();
  if(!link||/^[a-z][a-z0-9+.-]*:/i.test(link)||link.startsWith('//'))return undefined;
  const target=app.metadataCache.getFirstLinkpathDest(link,source)??app.vault.getAbstractFileByPath(link);
  if(target instanceof TFile&&imageExtensions.has(target.extension.toLowerCase()))return target;
  return undefined;
}
export function exerciseImage(app:App,card:ExerciseCard,file:TFile):TFile|undefined {
  if(card.image)return localImage(app,card.image,file.path);
  for(const match of card.body.matchAll(/!\[\[([^\]\n]+)\]\]/g)){
    const found=localImage(app,match[1],file.path);
    if(found)return found;
  }
  return undefined;
}
export function renderExerciseImage(parent:HTMLElement,app:App,card:ExerciseCard,file:TFile,thumbnail=false):void {
  const image=exerciseImage(app,card,file);
  if(!image&&!thumbnail)return;
  const frame=parent.createSpan({cls:thumbnail?'fitness-library-thumb':'fitness-exercise-cover'});
  if(image){
    const img=frame.createEl('img',{attr:{src:app.vault.getResourcePath(image),alt:card.title,loading:thumbnail?'lazy':'eager'}});
    img.addEventListener('error',()=>{frame.empty();decorativeIcon(frame,'dumbbell','fitness-library-placeholder');},{once:true});
  }else decorativeIcon(frame,'dumbbell','fitness-library-placeholder');
}
export async function renderExerciseContent(parent:HTMLElement,app:App,renderer:Component,t:ViewText,card:ExerciseCard,file:TFile):Promise<void> {
  renderExerciseImage(parent,app,card,file);
  const fields:[string,string][]=[
    ['exerciseCategory',card.category??''],['exercisePrimaryMuscles',card.primaryMuscles.join(' · ')],
    ['exerciseSecondaryMuscles',card.secondaryMuscles.join(' · ')],['exerciseEquipment',card.equipment.join(' · ')],
    ['exerciseAliases',card.aliases.join(' · ')]
  ];
  if(fields.some(([,value])=>value)){
    const meta=parent.createDiv({cls:'fitness-exercise-properties'});
    for(const [key,value] of fields){
      if(!value)continue;
      const item=meta.createDiv({cls:'fitness-exercise-property'});
      item.createSpan({text:t(key),cls:'fitness-field-caption'});
      item.createSpan({text:value});
    }
  }
  const body=parent.createDiv({cls:'fitness-exercise-body markdown-rendered'});
  if(card.body.trim())await MarkdownRenderer.render(app,card.body,body,file.path,renderer);
  else body.createEl('p',{text:t('exerciseMissing'),cls:'fitness-muted'});
}
