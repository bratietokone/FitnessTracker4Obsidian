import { Notice, type App, type TFile } from 'obsidian';
import type { FitnessRepository } from '../../domain/repository';
import type { ViewText } from '../../locales/view';
import { isValidVaultFolder } from '../../storage/paths';
import { ZIP_LIMITS } from '../../ai-exchange/archive-reader';
import { inspectImage } from '../../ai-exchange/media-inspection';
import { browserMediaVerifier } from '../../ai-exchange/media-decoder';
import { storeSelectedMedia } from '../../ai-exchange/media-storage';
import type { InspectedAttachment } from '../../ai-exchange/validated-archive';
import { actionButton } from './controls';
import { summaryMetric } from './ai-summary';
import { ImagePicker } from './exercise-image-picker';
import { canEmbedVaultImage, insertImageBlock, pendingImageEmbed, resolveInlineImages, selectedInlineImages, vaultImageEmbed } from './inline-image-draft';

type Selection=Map<string,InspectedAttachment>;

/** A dialog-scoped staging area. Neither choosing a local reference nor
 * decoding an upload writes anything; only the editor's Save calls persist. */
export function attachInlineImageControls(app:App,repo:FitnessRepository,t:ViewText,folder:string,body:HTMLTextAreaElement,toolbar:HTMLElement,status:HTMLElement,alive:()=>boolean,busyChanged:()=>void){
  const pending:Selection=new Map();
  let sequence=0,bytes=0,decoding=false,locked=false,disposed=false;
  const usable=()=>!disposed&&alive()&&!locked&&!decoding;
  function allowed(file:TFile):boolean{
    const path=file.path,slash=path.lastIndexOf('/');
    return canEmbedVaultImage(path)&&(slash<0||isValidVaultFolder(path.slice(0,slash),app.vault.configDir));
  }
  function insert(embed:string):void{
    const result=insertImageBlock(body.value,body.selectionEnd,embed);
    body.value=result.text;body.focus();body.setSelectionRange(result.caret,result.caret);
    refresh();
  }
  const pick=actionButton(toolbar,t('exerciseInsertShort'),'image',()=>{
    if(!usable())return;
    const picker=new ImagePicker(app,file=>{
      if(!usable())return;
      if(!allowed(file)||app.vault.getAbstractFileByPath(file.path)!==file){new Notice(t('exerciseInvalidImage'));return;}
      insert(vaultImageEmbed(file.path));
    },allowed);
    picker.setPlaceholder(t('exerciseChooseImage'));picker.open();
  },'fitness-exercise-inline-choose');
  const upload=toolbar.createEl('input',{type:'file',cls:'fitness-exercise-inline-upload',attr:{accept:'.png,.jpg,.jpeg,.gif,.webp','aria-label':t('exerciseInlineUpload')}});
  upload.hidden=true;
  const importButton=actionButton(toolbar,t('exerciseUploadShort'),'file-up',()=>{if(usable())upload.click();},'fitness-exercise-inline-import');
  pick.title=t('exerciseInlineChoose');pick.setAttribute('aria-label',t('exerciseInlineChoose'));
  importButton.title=t('exerciseInlineUpload');importButton.setAttribute('aria-label',t('exerciseInlineUpload'));
  const count=status.createDiv({cls:'fitness-exercise-inline-count',attr:{role:'status','aria-live':'polite'}});
  count.hidden=true;
  const message=status.createEl('p',{cls:'fitness-muted fitness-exercise-inline-hint',text:t('exerciseInlineHint')});
  function refresh():void{
    if(disposed)return;
    count.empty();
    if(decoding){
      count.hidden=false;
      summaryMetric(count,'image',t('exerciseInlinePreparing'));
    }else{
      try{
        const selected=selectedInlineImages(body.value,pending);
        count.hidden=selected.size===0;
        if(selected.size)summaryMetric(count,'image',t('exerciseInlinePending'),String(selected.size));
      }catch{
        count.hidden=false;
        summaryMetric(count,'alert-circle',t('exerciseInlineInvalidDraft'));
      }
    }
    pick.disabled=importButton.disabled=upload.disabled=locked||decoding;
  }
  body.addEventListener('input',refresh);
  upload.addEventListener('change',()=>{
    const file=upload.files?.[0];upload.value='';
    if(!file||!usable())return;
    const extension=file.name.split('.').pop()?.toLowerCase();
    if(!extension||!['png','jpg','jpeg','gif','webp'].includes(extension)||!file.size||file.size>ZIP_LIMITS.imageBytes||bytes+file.size>ZIP_LIMITS.inflatedBytes){
      new Notice(t('exerciseInlineInvalidUpload'));return;
    }
    decoding=true;refresh();busyChanged();
    void (async()=>{
      try{
        const data=new Uint8Array(await file.arrayBuffer());
        if(disposed||!alive())return;
        if(data.length!==file.size)throw new Error('Image size changed');
        const name='inline-'+String(++sequence)+'.'+extension;
        const attachment={name,bytes:data,info:inspectImage(name,data)};
        const win=body.ownerDocument.defaultView;
        if(!win)throw new Error('Image decoding unavailable');
        await browserMediaVerifier(win)(attachment);
        if(disposed||!alive())return;
        pending.set(name,attachment);bytes+=data.length;
        insert(pendingImageEmbed(name,file.name));
      }catch(error){if(!disposed&&alive())new Notice(t('exerciseInlineInvalidUpload')+' '+String(error));}
      finally{decoding=false;if(!disposed){refresh();busyChanged();}}
    })();
  });
  return {
    get busy(){return decoding;},
    refresh,
    setLocked(value:boolean){locked=value;refresh();},
    prepare(text:string):Selection{
      try{return selectedInlineImages(text,pending);}
      catch{throw new Error(t('exerciseInlineInvalidDraft'));}
    },
    async persist(text:string,selection:Selection):Promise<{body:string;created:string[]}>{
      if(!selection.size)return {body:text,created:[]};
      // Reuse the confirmed-image storage primitive: exact-byte deduplication
      // and managed folder checks. Closing the editor blocks further writes.
      const guardedRepo={
        getFolder(key:Parameters<FitnessRepository['getFolder']>[0]){
          if(disposed||!alive())throw new Error(t('exerciseInlineClosed'));
          return repo.getFolder(key);
        },
        addExerciseImage(name:string,data:ArrayBuffer,expectedFolder:string){
          if(disposed||!alive())throw new Error(t('exerciseInlineClosed'));
          return repo.addExerciseImage(name,data,expectedFolder);
        }
      };
      const stored=await storeSelectedMedia(app,guardedRepo,folder,selection);
      try{return {body:resolveInlineImages(text,stored.paths),created:stored.created};}
      catch(error){throw new Error(t('exerciseInlineRetained')+' '+stored.created.join(', ')+'; '+String(error));}
    },
    dispose(){disposed=true;pending.clear();bytes=0;body.removeEventListener('input',refresh);upload.value='';message.remove();}
  };
}
