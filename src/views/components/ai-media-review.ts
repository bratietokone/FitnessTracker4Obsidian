import { Notice, TFile, type App } from 'obsidian';
import type { ViewText } from '../../locales/view';
import type { ExerciseReview } from '../../ai-exchange/review';
import { reviewedAttachment, type PreparedMediaImport } from '../../ai-exchange/apply';
import { makeMediaThumbnail } from '../../ai-exchange/media-decoder';
import { inspectImage } from '../../ai-exchange/media-inspection';
import { ZIP_LIMITS } from '../../ai-exchange/archive-reader';
import { exerciseImage } from './exercise-content';
import { identifier } from '../../domain/types';
import { decorativeIcon } from './controls';
import { matchesCurrentImage } from '../../ai-exchange/media-equality';
import { AiImagePreview } from './ai-image-preview';

export interface MediaReviewContext {app:App;prepared:PreparedMediaImport}
type PreviewQueue=(task:()=>Promise<void>)=>Promise<void>;
export function createMediaPreviewQueue():PreviewQueue{
  let tail=Promise.resolve();
  return task=>{tail=tail.then(task,task);return tail;};
}
export function mediaSize(bytes:number,t:ViewText):string{
  const large=bytes>=1024*1024;
  return (bytes/(large?1024*1024:1024)).toFixed(1).replace('.',t('aiMediaDecimal'))+' '+t(large?'aiMediaMiB':'aiMediaKiB');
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
  const mainImage=refs.mainImage;
  const details=parent.createEl('details',{cls:'fitness-ai-media-detail'});
  details.open=true;
  const header=details.createEl('summary',{cls:'fitness-ai-review-summary'});
  decorativeIcon(header,'image','fitness-action-icon');
  header.createSpan({text:t('aiMediaImages'),cls:'fitness-ai-review-label'});
  header.createSpan({text:String(Number(!!refs.mainImage)+refs.inlineImages.length),cls:'fitness-ai-review-count'});
  const body=details.createDiv({cls:'fitness-ai-media-body'});
  const previews:{frame:HTMLElement;path:string;alt:string;figure:HTMLElement}[]=[];
  function showAnimation(button:HTMLElement,frames:number):void{
    if(frames<=1||button.querySelector('.fitness-ai-media-animation'))return;
    const label=t('aiMediaAnimated');
    const marker=button.createSpan({cls:'fitness-ai-media-animation',attr:{'aria-hidden':'true'}});
    decorativeIcon(marker,'play','fitness-ai-media-overlay-icon');
    button.setAttribute('aria-label',(button.getAttribute('aria-label')??t('aiMediaEnlarge'))+' · '+label);
    button.title=t('aiMediaEnlarge')+' · '+label;
  }
  function imageButton(frame:HTMLElement,alt:string,caption:string,source:()=>Blob|string,loaded?:(img:HTMLImageElement)=>void):HTMLImageElement{
    const button=frame.createEl('button',{cls:'fitness-ai-media-open',attr:{type:'button','aria-label':t('aiMediaEnlarge')+': '+caption,title:t('aiMediaEnlarge')}});
    const img=button.createEl('img',{attr:{alt,loading:'eager'}});
    decorativeIcon(button,'maximize-2','fitness-ai-media-enlarge');
    if(loaded)img.addEventListener('load',()=>loaded(img),{once:true});
    img.addEventListener('error',()=>{
      if(!img.isConnected)return;
      frame.empty();frame.createSpan({text:t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});
    },{once:true});
    button.addEventListener('click',()=>{
      if(!details.isConnected)return;
      try{new AiImagePreview(context.app,t,details,source(),caption).open();}
      catch(error){new Notice(t('aiMediaPreviewUnavailable')+': '+String(error));}
    });
    return img;
  }
  function proposed(container:HTMLElement,path:string,caption:string,alt:string):HTMLElement{
    const figure=container.createDiv({cls:'fitness-ai-media-figure'});
    figure.createEl('strong',{text:caption});
    const frame=figure.createDiv({cls:'fitness-ai-media-frame'});
    frame.createSpan({text:t('aiMediaPreviewPending'),cls:'fitness-muted'});
    const info=context.prepared.images.find(image=>image.name===path);
    if(info)figure.createEl('p',{text:info.info.width+' × '+info.info.height+' · '+mediaSize(info.size,t)+(info.info.frames>1?' · '+t('aiMediaFrames').replace('{count}',String(info.info.frames)):''),cls:'fitness-muted'});
    previews.push({frame,path,alt,figure});
    return figure;
  }
  const radios:HTMLInputElement[]=[];
  let active=false,decision:'keep'|'use'=item.existing?'keep':'use';
  let currentFile:TFile|undefined,checking=false,identical=false;
  let currentButton:HTMLElement|undefined,currentAnimationChecked=false;
  let mainFigure:HTMLElement|undefined,choiceField:HTMLFieldSetElement|undefined,sameNotice:HTMLElement|undefined;
  function syncRadios():void{for(const radio of radios)radio.disabled=checking||identical||!active&&!options.imageOnly;}
  if(refs.mainImage){
    const grid=body.createDiv({cls:'fitness-ai-media-grid'});
    if(item.existing){
      const current=grid.createDiv({cls:'fitness-ai-media-figure'});
      current.createEl('strong',{text:t('aiMediaCurrent')});
      const frame=current.createDiv({cls:'fitness-ai-media-frame'});
      const cardFile=refs.cardPath?context.app.vault.getAbstractFileByPath(refs.cardPath):null;
      const existing=cardFile instanceof TFile?exerciseImage(context.app,item.existing,cardFile):undefined;
      if(existing){
        currentFile=existing;
        const meta=current.createEl('p',{text:mediaSize(existing.stat.size,t),cls:'fitness-muted'});
        // The current image is a local user-owned resource, not an AI URL.
        const img=imageButton(frame,item.title,t('aiMediaCurrent'),()=>{
          if(context.app.vault.getAbstractFileByPath(existing.path)!==existing)throw new Error('Current image moved');
          return context.app.vault.getResourcePath(existing);
        },loaded=>meta.setText(loaded.naturalWidth+' × '+loaded.naturalHeight+' · '+mediaSize(existing.stat.size,t)));
        currentButton=img.parentElement??undefined;
        img.loading='lazy';
        img.src=context.app.vault.getResourcePath(existing);
      }else frame.createSpan({text:t('exerciseNoImage'),cls:'fitness-muted'});
    }
    mainFigure=proposed(grid,refs.mainImage,t('aiMediaProposed'),item.title);
    const info=context.prepared.images.find(image=>image.name===refs.mainImage);
    checking=!!currentFile&&currentFile.stat.size===info?.size;
    sameNotice=body.createDiv({cls:'fitness-ai-identical',attr:{role:'status'}});
    sameNotice.hidden=!checking;
    decorativeIcon(sameNotice,'info','fitness-action-icon');
    const sameText=sameNotice.createSpan({text:t('aiMediaComparing')});
    sameText.addClass('fitness-ai-identical-text');
    const field=body.createEl('fieldset',{cls:'fitness-ai-image-options'});
    choiceField=field;
    field.createEl('legend',{text:t('exerciseMainImage')});
    const row=field.createDiv({cls:'fitness-ai-image-option-row'});
    const groupName=identifier('ai-image');
    for(const [value,key] of [['keep',item.existing?'aiMediaKeep':'aiMediaOmit'],['use','aiMediaUse']] as const){
      const label=row.createEl('label',{cls:'fitness-ai-image-option'});
      const radio=label.createEl('input',{type:'radio',cls:'fitness-ai-main-image-choice',attr:{name:groupName,value}});
      radio.checked=decision===value;radio.disabled=checking||!options.imageOnly;
      label.createSpan({cls:'fitness-ai-radio-indicator',attr:{'aria-hidden':'true'}});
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
  async function checkCurrentAnimation(file:TFile):Promise<number>{
    // Inspect only the resolved local GIF/WebP, within the existing image
    // limits. A failed inspection is not evidence that it is animated.
    const path=file.path,size=file.stat.size,mtime=file.stat.mtime;
    if(!/\.(gif|webp)$/i.test(path)||!size||size>ZIP_LIMITS.imageBytes||
       context.app.vault.getAbstractFileByPath(path)!==file)return 1;
    try{
      const bytes=new Uint8Array(await context.app.vault.readBinary(file));
      if(file.path!==path||file.stat.size!==size||file.stat.mtime!==mtime||
         context.app.vault.getAbstractFileByPath(path)!==file||bytes.length!==size)return 1;
      return inspectImage(path,bytes).frames;
    }catch{return 1;}
  }
  async function load():Promise<void>{
    if(loading||next===previews.length||!visible())return;
    loading=true;
    try{
      await options.queue(async()=>{
        if(checking&&currentFile&&mainImage){
          let same=false;
          try{same=await matchesCurrentImage(context.app.vault,currentFile,reviewedAttachment(context.prepared,mainImage).bytes);}catch{/* Cannot prove equality. */}
          if(!visible())return;
          checking=false;identical=same;
          if(same){
            decision='keep';
            for(const radio of radios)radio.checked=radio.value==='keep';
            if(mainFigure)mainFigure.hidden=true;
            if(choiceField)choiceField.hidden=true;
            if(sameNotice){sameNotice.hidden=false;sameNotice.querySelector('.fitness-ai-identical-text')?.setText(t('aiMediaIdentical'));}
          }else if(sameNotice)sameNotice.hidden=true;
          syncRadios();
          changed(decision);
        }
        if(!currentAnimationChecked&&currentFile&&currentButton&&visible()){
          const frames=identical&&mainImage?
            context.prepared.images.find(image=>image.name===mainImage)?.info.frames??1:
            await checkCurrentAnimation(currentFile);
          if(!visible())return;
          currentAnimationChecked=true;
          showAnimation(currentButton,frames);
        }
        while(next<previews.length&&visible()){
          const {frame,path,alt,figure}=previews[next];
          if(figure.hidden){next++;continue;}
          try{
            const url=await thumbnailUrl(context,path,frame.ownerDocument);
            if(!visible())return;
            frame.empty();
            const img=imageButton(frame,alt,alt||t('aiMediaProposed'),()=>{
              const attachment=reviewedAttachment(context.prepared,path);
              return new Blob([new Uint8Array(attachment.bytes).buffer],{type:attachment.info.mime});
            });
            const button=img.parentElement;
            const frames=context.prepared.images.find(image=>image.name===path)?.info.frames??1;
            if(button)showAnimation(button,frames);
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
    refresh(value){active=value;syncRadios();},
    choice(){return active&&refs.mainImage?decision:undefined;}
  };
}
