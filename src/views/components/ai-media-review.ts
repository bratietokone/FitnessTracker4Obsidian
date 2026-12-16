import { TFile, type App } from 'obsidian';
import type { ViewText } from '../../locales/view';
import type { ExerciseReview } from '../../ai-exchange/review';
import { reviewedAttachment, type PreparedMediaImport } from '../../ai-exchange/apply';
import { makeMediaThumbnail } from '../../ai-exchange/media-decoder';
import { exerciseImage } from './exercise-content';
import { identifier } from '../../domain/types';
import { decorativeIcon } from './controls';

export interface MediaReviewContext {app:App;prepared:PreparedMediaImport}
type PreviewQueue=(task:()=>Promise<void>)=>Promise<void>;
export function createMediaPreviewQueue():PreviewQueue{
  let tail=Promise.resolve();
  return task=>{tail=tail.then(task,task);return tail;};
}
export function mediaSize(bytes:number):string{
  return bytes>=1024*1024?(bytes/(1024*1024)).toFixed(1)+' MiB':(bytes/1024).toFixed(1)+' KiB';
}
/** Encode only the generated static thumbnail, not the original attachment.
 * No object URL lifetime, external resource, or active Markdown rendering. */
async function thumbnailUrl(context:MediaReviewContext,path:string,doc:Document):Promise<string>{
  const blob=await makeMediaThumbnail(reviewedAttachment(context.prepared,path),doc);
  const bytes=new Uint8Array(await blob.arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return 'data:image/png;base64,'+btoa(binary);
}
export function renderMediaChoice(parent:HTMLElement,t:ViewText,context:MediaReviewContext,item:ExerciseReview,changed:(decision:'keep'|'use')=>void,options:{imageOnly:boolean;queue:PreviewQueue}):{refresh:(active:boolean)=>void;choice:()=> 'keep'|'use'|undefined}|undefined{
  const refs=context.prepared.mediaReferences.find(ref=>ref.id===item.id);
  if(!refs||!refs.mainImage&&!refs.inlineImages.length)return undefined;
  const details=parent.createEl('details',{cls:'fitness-ai-media-detail'});
  details.open=true;
  const header=details.createEl('summary',{cls:'fitness-ai-review-summary'});
  decorativeIcon(header,'image','fitness-action-icon');
  header.createSpan({text:t('aiMediaImages'),cls:'fitness-ai-review-label'});
  header.createSpan({text:String(Number(!!refs.mainImage)+refs.inlineImages.length),cls:'fitness-ai-review-count'});
  const body=details.createDiv({cls:'fitness-ai-media-body'});
  const previews:{frame:HTMLElement;path:string;alt:string}[]=[];
  function proposed(container:HTMLElement,path:string,caption:string,alt:string):void{
    const figure=container.createDiv({cls:'fitness-ai-media-figure'});
    figure.createEl('strong',{text:caption});
    const frame=figure.createDiv({cls:'fitness-ai-media-frame'});
    frame.createSpan({text:t('aiMediaPreviewPending'),cls:'fitness-muted'});
    const info=context.prepared.images.find(image=>image.name===path);
    if(info)figure.createEl('p',{text:info.info.width+' × '+info.info.height+' · '+mediaSize(info.size)+(info.info.frames>1?' · '+t('aiMediaFrames').replace('{count}',String(info.info.frames)):''),cls:'fitness-muted'});
    previews.push({frame,path,alt});
  }
  const radios:HTMLInputElement[]=[];
  let active=false,decision:'keep'|'use'=item.existing?'keep':'use';
  if(refs.mainImage){
    const grid=body.createDiv({cls:'fitness-ai-media-grid'});
    if(item.existing){
      const current=grid.createDiv({cls:'fitness-ai-media-figure'});
      current.createEl('strong',{text:t('aiMediaCurrent')});
      const frame=current.createDiv({cls:'fitness-ai-media-frame'});
      const cardFile=refs.cardPath?context.app.vault.getAbstractFileByPath(refs.cardPath):null;
      const existing=cardFile instanceof TFile?exerciseImage(context.app,item.existing,cardFile):undefined;
      if(existing){
        // Existing user-owned local image, not a path supplied by the AI.
        const img=frame.createEl('img',{attr:{alt:item.title,loading:'lazy'}});
        img.addEventListener('error',()=>{frame.empty();frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});},{once:true});
        img.src=context.app.vault.getResourcePath(existing);
      }else frame.createSpan({text:t('exerciseNoImage'),cls:'fitness-muted'});
    }
    proposed(grid,refs.mainImage,t('aiMediaProposed'),item.title);
    const field=body.createEl('fieldset',{cls:'fitness-ai-image-options'});
    field.createEl('legend',{text:t('exerciseMainImage')});
    const groupName=identifier('ai-image');
    for(const [value,key] of [['keep',item.existing?'aiMediaKeep':'aiMediaOmit'],['use','aiMediaUse']] as const){
      const label=field.createEl('label',{cls:'fitness-ai-image-option'});
      const radio=label.createEl('input',{type:'radio',cls:'fitness-ai-main-image-choice',attr:{name:groupName,value}});
      radio.checked=decision===value;radio.disabled=!options.imageOnly;
      label.createSpan({text:t(key)});
      radio.addEventListener('change',()=>{
        if(!radio.checked||radio.disabled)return;
        decision=value;changed(decision);
      });
      radios.push(radio);
    }
  }
  if(refs.inlineImages.length){
    body.createEl('p',{text:t('aiMediaInlineHint'),cls:'fitness-muted'});
    const grid=body.createDiv({cls:'fitness-ai-media-grid'});
    for(const ref of refs.inlineImages)proposed(grid,ref.path,ref.alt||t('aiMediaImages'),ref.alt);
  }
  let loading=false,next=0;
  function visible():boolean{
    if(!details.isConnected||!details.open)return false;
    let ancestor=details.parentElement?.closest('details');
    while(ancestor){if(!ancestor.open)return false;ancestor=ancestor.parentElement?.closest('details');}
    return true;
  }
  async function load():Promise<void>{
    if(loading||next===previews.length||!visible())return;
    loading=true;
    try{
      await options.queue(async()=>{
        while(next<previews.length&&visible()){
          const {frame,path,alt}=previews[next];
          try{
            const url=await thumbnailUrl(context,path,frame.ownerDocument);
            if(!visible())return;
            frame.empty();
            const img=frame.createEl('img',{attr:{alt,loading:'eager'}});
            img.addEventListener('error',()=>{
              if(!img.isConnected)return;
              frame.empty();frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});
            },{once:true});
            img.src=url;
          }catch{
            if(!visible())return;
            frame.empty();frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});
          }
          next++;
        }
      });
    }finally{loading=false;}
  }
  details.addEventListener('toggle',()=>{void load();});
  details.parentElement?.closest('details.fitness-ai-review-group')?.addEventListener('toggle',()=>{void load();});
  void Promise.resolve().then(load);
  return {
    refresh(value){active=value;for(const radio of radios)radio.disabled=!value&&!options.imageOnly;},
    choice(){return active&&refs.mainImage?decision:undefined;}
  };
}
