import type { App } from 'obsidian';
import type { ViewText } from '../../locales/view';
import type { ExerciseReview } from '../../ai-exchange/review';
import { reviewedAttachment, type PreparedMediaImport } from '../../ai-exchange/apply';
import { makeMediaThumbnail } from '../../ai-exchange/media-decoder';
import { localImage } from './exercise-content';
import { decorativeIcon, labeledSelect } from './controls';

export interface MediaReviewContext {app:App;prepared:PreparedMediaImport}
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
export function renderMediaChoice(parent:HTMLElement,t:ViewText,context:MediaReviewContext,item:ExerciseReview,changed:()=>void):{refresh:(active:boolean)=>void;choice:()=> 'keep'|'use'|undefined}|undefined{
  const refs=context.prepared.mediaReferences.find(ref=>ref.id===item.id);
  if(!refs||!refs.mainImage&&!refs.inlineImages.length)return undefined;
  const details=parent.createEl('details',{cls:'fitness-ai-media-detail'});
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
    figure.createEl('p',{text:path.split('/').pop()??path,cls:'fitness-muted'});
    if(info)figure.createEl('p',{text:info.info.width+' × '+info.info.height+' · '+mediaSize(info.size)+(info.info.frames>1?' · '+t('aiMediaFrames').replace('{count}',String(info.info.frames)):''),cls:'fitness-muted'});
    previews.push({frame,path,alt});
  }
  let select:HTMLSelectElement|undefined;
  let active=false,decision:'keep'|'use'=item.existing?'keep':'use';
  if(refs.mainImage){
    const grid=body.createDiv({cls:'fitness-ai-media-grid'});
    if(item.existing){
      const current=grid.createDiv({cls:'fitness-ai-media-figure'});
      current.createEl('strong',{text:t('aiMediaCurrent')});
      const frame=current.createDiv({cls:'fitness-ai-media-frame'});
      const existing=item.existing.image&&refs.cardPath?localImage(context.app,item.existing.image,refs.cardPath):undefined;
      if(existing){
        // Existing user-owned local image, not a path supplied by the AI.
        const img=frame.createEl('img',{attr:{alt:item.title,loading:'lazy'}});
        img.addEventListener('error',()=>{frame.empty();frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});},{once:true});
        img.src=context.app.vault.getResourcePath(existing);
      }else frame.createSpan({text:t('exerciseNoImage'),cls:'fitness-muted'});
    }
    proposed(grid,refs.mainImage,t('aiMediaProposed'),item.title);
    select=labeledSelect(body,t('exerciseMainImage'),[{value:'keep',label:t(item.existing?'aiMediaKeep':'aiMediaOmit')},{value:'use',label:t('aiMediaUse')}],decision,value=>{
      decision=value==='use'?'use':'keep';changed();
    });
    select.addClass('fitness-ai-main-image-choice');
    select.disabled=true;
  }
  if(refs.inlineImages.length){
    body.createEl('p',{text:t('aiMediaInlineHint'),cls:'fitness-muted'});
    const grid=body.createDiv({cls:'fitness-ai-media-grid'});
    for(const ref of refs.inlineImages)proposed(grid,ref.path,ref.alt||t('aiMediaImages'),ref.alt);
  }
  let loading=false,loaded=false;
  async function load():Promise<void>{
    if(loading||loaded||!details.open||!details.isConnected)return;
    loading=true;
    try{
      // Process one bounded thumbnail at a time; stop when the review is removed.
      for(const {frame,path,alt} of previews){
        if(!details.isConnected)return;
        try{
          const url=await thumbnailUrl(context,path,frame.ownerDocument);
          if(!details.isConnected)return;
          frame.empty();
          // The disclosure is already the lazy-loading boundary. A second
          // viewport-dependent loading gate can leave an expanded preview blank.
          const img=frame.createEl('img',{attr:{alt,loading:'eager'}});
          img.addEventListener('error',()=>{
            if(!img.isConnected)return;
            frame.empty();
            frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});
          },{once:true});
          img.src=url;
        }catch{if(details.isConnected){frame.empty();frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});}}
      }
      loaded=true;
    }finally{loading=false;}
  }
  details.addEventListener('toggle',()=>{void load();});
  return {
    refresh(value){active=value;if(select)select.disabled=!value;},
    choice(){return active&&refs.mainImage?decision:undefined;}
  };
}
