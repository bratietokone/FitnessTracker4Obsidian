import { App, Modal, Notice, TFile } from 'obsidian';
import type { ExerciseCard } from '../../domain/exercise';
import { readExerciseMarkdown } from '../../domain/exercise';
import { imageExtension } from '../../domain/exercise-media';
import type { FitnessRepository } from '../../domain/repository';
import { identifier } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import { actionButton, button, decorativeIcon, iconAction, surface } from '../components/controls';
import { exerciseImage, localImage } from '../components/exercise-content';
import { ImagePicker } from '../components/exercise-image-picker';
import { attachInlineImageControls } from '../components/exercise-inline-images';
import { attachMarkdownTools } from '../components/exercise-markdown-tools';
import { AiImagePreview } from '../components/ai-image-preview';

type Suggestions={category:string[];muscle:string[];equipment:string[]};

function textInput(parent:HTMLElement,label:string,value:string,suggestions:string[]=[],multiline=false):HTMLInputElement|HTMLTextAreaElement {
  const field=parent.createEl('label',{cls:'fitness-field'});
  field.createSpan({text:label,cls:'fitness-field-caption'});
  const input=multiline?field.createEl('textarea'):field.createEl('input',{type:'text'});
  input.value=value;
  if(suggestions.length&&!multiline){
    const id=identifier('fitness-values');
    input.setAttribute('list',id);
    const list=field.createEl('datalist',{attr:{id}});
    for(const suggestion of suggestions)list.createEl('option',{value:suggestion});
  }
  return input;
}
/** Multi-value entries are distinct strings, including values containing commas. */
function listInput(parent:HTMLElement,t:ViewText,label:string,initial:string[],suggestions:string[]=[],changed:()=>void=()=>{}):()=>string[] {
  const field=parent.createDiv({cls:'fitness-field fitness-exercise-list-field'});
  const id=identifier('fitness-list');
  field.createEl('label',{text:label,cls:'fitness-field-caption',attr:{for:id}});
  const values=[...initial];
  const row=field.createDiv({cls:'fitness-exercise-input-row fitness-exercise-tag-field'});
  const chips=row.createDiv({cls:'fitness-exercise-chips'});
  const input=row.createEl('input',{type:'text',attr:{id,placeholder:t('exerciseValueHint')}});
  if(suggestions.length){
    const listId=identifier('fitness-values');
    input.setAttribute('list',listId);
    const list=field.createEl('datalist',{attr:{id:listId}});
    for(const value of suggestions)list.createEl('option',{value});
  }
  function draw():void {
    chips.empty();chips.hidden=values.length===0;
    for(const value of values){
      const chip=chips.createSpan({cls:'fitness-exercise-chip'});
      chip.createSpan({text:value});
      iconAction(chip,t('remove')+': '+value,'x',()=>{values.splice(values.indexOf(value),1);draw();input.focus();},'fitness-exercise-tag-remove');
    }
    refresh();
  }
  function add():void {
    const value=input.value.trim();
    if(value&&!values.includes(value))values.push(value);
    input.value='';draw();input.focus();
  }
  const addButton=iconAction(row,t('exerciseAddValue')+': '+label,'plus',add,'fitness-exercise-tag-add');
  function refresh():void {
    addButton.disabled=!input.value.trim();
    changed();
  }
  input.addEventListener('input',refresh);
  input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();add();}});
  draw();
  return ()=>[...new Set([...values,input.value.trim()].filter(Boolean))];
}

export async function openExerciseEditor(app:App,repo:FitnessRepository,t:ViewText,suggestions:Suggestions,redraw:(id:string)=>Promise<void>,existing?:{file:TFile;exercise:ExerciseCard},initialTitle=''):Promise<void> {
  const folder=repo.getFolder('exercisesFolder');
  let expected:string|undefined;
  let card:ExerciseCard={id:identifier('exercise'),title:initialTitle,aliases:[],primaryMuscles:[],secondaryMuscles:[],equipment:[],body:''};
  if(existing){
    repo.assertFileInFolder(existing.file,'exercisesFolder');
    expected=await app.vault.read(existing.file);
    const current=readExerciseMarkdown(expected);
    if(!current||current.id!==existing.exercise.id)throw new Error('Exercise ID mismatch');
    card=current;
  }
  let closed=false,saving=false;
  let disposeInline=()=>{};
  const modal=new class extends Modal {
    onClose():void {closed=true;disposeInline();this.contentEl.empty();}
  }(app);
  modal.modalEl.addClass('fitness-editor-dialog','fitness-exercise-editor');
  modal.setTitle(t(existing?'exerciseEditCard':'addExercise'));
  const root=modal.contentEl.createDiv({cls:'fitness-editor-modal fitness-exercise-editor-body'});
  const general=surface(root,t('exerciseGeneral'),'clipboard-list');
  general.addClass('fitness-exercise-upper-panel');
  const generalFields=general.createDiv({cls:'fitness-exercise-editor-fields fitness-exercise-general-fields'});
  const title=textInput(generalFields,t('name')+' *',card.title) as HTMLInputElement;
  title.required=true;title.addClass('fitness-exercise-editor-name');
  const category=textInput(generalFields,t('exerciseCategory'),card.category??'',suggestions.category);
  const aliases=listInput(generalFields,t,t('exerciseAliases'),card.aliases);
  generalFields.lastElementChild?.addClass('fitness-exercise-full-field');

  // Native disclosure keeps keyboard navigation and form values intact.
  // Existing cards prioritize technique; new cards expose classification.
  const classification=root.createEl('details',{cls:'fitness-panel fitness-surface fitness-exercise-upper-panel fitness-exercise-classification'});
  classification.open=!existing;
  const disclosure=classification.createEl('summary',{cls:'fitness-ai-review-summary fitness-exercise-classification-toggle'});
  decorativeIcon(disclosure,'dumbbell','fitness-surface-icon');
  disclosure.createSpan({text:t('exerciseClassification'),cls:'fitness-exercise-classification-title'});
  const classificationFields=classification.createDiv({cls:'fitness-exercise-editor-fields fitness-exercise-classification-fields'});
  let refreshOverview=()=>{};
  const primary=listInput(classificationFields,t,t('exercisePrimaryMuscles'),card.primaryMuscles,suggestions.muscle,()=>refreshOverview());
  const secondary=listInput(classificationFields,t,t('exerciseSecondaryMuscles'),card.secondaryMuscles,suggestions.muscle,()=>refreshOverview());
  const equipment=listInput(classificationFields,t,t('exerciseEquipment'),card.equipment,suggestions.equipment,()=>refreshOverview());
  classificationFields.lastElementChild?.addClass('fitness-exercise-full-field');
  // A details element hides all non-summary children while closed. Keep a
  // separate summary preview inside the native summary rather than cloning inputs.
  const summary=disclosure.createSpan({cls:'fitness-exercise-classification-summary'});
  refreshOverview=()=>{
    summary.empty();
    const muscles=[...new Set([...primary(),...secondary()])];
    const gear=equipment();
    if(!muscles.length&&!gear.length){
      summary.createSpan({text:t('exerciseClassificationEmpty'),cls:'fitness-muted'});return;
    }
    if(muscles.length)summary.createSpan({text:muscles.join(' · '),cls:'fitness-exercise-classification-muscles'});
    if(gear.length)summary.createSpan({text:gear.join(' · '),cls:'fitness-muted fitness-exercise-classification-gear',attr:{title:t('exerciseEquipment')}});
  };
  refreshOverview();
  const imagePanel=surface(root,t('exerciseMainImage'),'image');
  imagePanel.addClass('fitness-exercise-cover-panel');
  const imageRow=imagePanel.createDiv({cls:'fitness-exercise-cover-row'});
  const preview=imageRow.createDiv({cls:'fitness-exercise-editor-image'});
  const imageInfo=imageRow.createDiv({cls:'fitness-exercise-image-info'});
  const imageName=imageInfo.createDiv({cls:'fitness-exercise-image-name'});
  const imageActions=imageInfo.createDiv({cls:'fitness-row fitness-exercise-image-actions'});
  let image=card.image;
  let pending:File|undefined;
  const source=existing?.file.path??repo.exercisePath(card.id);
  function showImage():void {
    preview.empty();imageName.empty();
    const local=image?localImage(app,image,source):image===undefined&&existing?exerciseImage(app,card,existing.file):undefined;
    if(local&&!pending){
      const path=local.path;
      const button=preview.createEl('button',{cls:'fitness-exercise-cover-open',attr:{type:'button','aria-label':t('aiMediaEnlarge')+': '+local.name,title:t('aiMediaEnlarge')}});
      const img=button.createEl('img',{attr:{src:app.vault.getResourcePath(local),alt:local.name}});
      decorativeIcon(button,'maximize-2','fitness-ai-media-enlarge');
      img.addEventListener('error',()=>{if(button.isConnected){button.empty();decorativeIcon(button,'image');}},{once:true});
      button.addEventListener('click',()=>{
        if(closed||saving)return;
        if(app.vault.getAbstractFileByPath(path)!==local||local.path!==path){new Notice(t('aiMediaPreviewUnavailable'));return;}
        new AiImagePreview(app,t,preview,app.vault.getResourcePath(local),local.name).open();
      });
    }else decorativeIcon(preview,pending?'file-image':'image','fitness-exercise-cover-placeholder');
    const name=pending?.name??local?.name??(image||t('exerciseNoImage'));
    imageName.createEl('strong',{text:name});
    imageName.title=pending?.name??local?.path??(image||t('exerciseNoImage'));
    if(pending)imageName.createSpan({text:t('exerciseCoverPending'),cls:'fitness-muted'});
    else if(local){
      const directory=local.path.slice(0,Math.max(0,local.path.lastIndexOf('/')+1));
      if(directory)imageName.createSpan({text:directory,cls:'fitness-muted fitness-exercise-image-path'});
    }
    unlink.disabled=!pending&&!image&&!local;
  }
  actionButton(imageActions,t('exerciseChooseShort'),'image',()=>{
    if(saving||closed)return;
    const picker=new ImagePicker(app,file=>{if(closed||saving)return;pending=undefined;upload.value='';image='[['+file.path+']]';showImage();});
    picker.setPlaceholder(t('exerciseChooseImage'));picker.open();
  },'fitness-exercise-choose-image').title=t('exerciseChooseImage');
  const upload=imageActions.createEl('input',{type:'file',cls:'fitness-exercise-upload',attr:{accept:'.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.svg','aria-label':t('exerciseUploadImage')}});
  upload.hidden=true;
  actionButton(imageActions,t('exerciseUploadShort'),'file-up',()=>{if(!saving&&!closed)upload.click();},'fitness-exercise-cover-upload').title=t('exerciseUploadImage');
  const unlink=actionButton(imageActions,t('exerciseUnlinkShort'),'unlink',()=>{
    if(saving||closed)return;
    pending=undefined;upload.value='';image='';showImage();
  },'fitness-exercise-unlink-image');
  unlink.title=t('exerciseUnlinkImage');
  upload.addEventListener('change',()=>{
    if(saving||closed)return;
    const selected=upload.files?.[0];upload.value='';
    if(!selected)return;
    if(!imageExtension(selected.name)){new Notice(t('exerciseInvalidImage'));return;}
    pending=selected;showImage();
  });
  imagePanel.createEl('p',{text:t('exerciseImageHint'),cls:'fitness-muted fitness-exercise-cover-hint'});
  showImage();
  const description=root.createDiv({cls:'fitness-panel fitness-exercise-description-panel'});
  const bodyId=identifier('fitness-description');
  const bodyLabel=t('exerciseDescription')+' (Markdown)';
  const heading=description.createDiv({cls:'fitness-surface-heading'});
  decorativeIcon(heading,'file-text','fitness-surface-icon');
  heading.createEl('label',{text:t('exerciseDescription'),cls:'fitness-exercise-description-heading',attr:{for:bodyId}});
  heading.createSpan({text:'Markdown',cls:'fitness-muted fitness-exercise-markdown-label'});
  const editor=description.createDiv({cls:'fitness-exercise-markdown-editor'});
  const toolbar=editor.createDiv({cls:'fitness-row fitness-exercise-inline-actions'});
  const formatGroup=toolbar.createDiv({cls:'fitness-row fitness-exercise-format-tools',attr:{role:'group','aria-label':t('exerciseFormatTools')}});
  const imageGroup=toolbar.createDiv({cls:'fitness-row fitness-exercise-description-image-tools'});
  const body=editor.createEl('textarea',{cls:'fitness-exercise-editor-description',attr:{id:bodyId,rows:'8','aria-label':bodyLabel}});
  body.value=card.body;
  const inlineStatus=editor.createDiv({cls:'fitness-exercise-inline-status'});
  const format=attachMarkdownTools(formatGroup,body,t,()=>!closed&&!saving);
  const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions fitness-exercise-editor-footer'});
  const inline=attachInlineImageControls(app,repo,t,folder,body,imageGroup,inlineStatus,()=>!closed,()=>{
    save.disabled=saving||inline.busy;
    format.setLocked(saving||inline.busy);
  });
  disposeInline=inline.dispose;
  const save=button(actions,t('exerciseSaveCard'),async()=>{
    if(saving||closed||inline.busy)return;
    if(!title.value.trim()){title.focus();new Notice(t('exerciseNameRequired'));return;}
    // Validate every pending reference before any vault write.
    const originalBody=body.value,selection=inline.prepare(originalBody);
    saving=true;save.disabled=true;inline.setLocked(true);format.setLocked(true);body.readOnly=true;
    const written:string[]=[];
    try{
      if(repo.getFolder('exercisesFolder')!==folder)throw new Error('Exercise storage folder changed');
      if(existing){
        repo.assertFileInFolder(existing.file,'exercisesFolder');
        if(await app.vault.read(existing.file)!==expected)throw new Error('Exercise changed since it was opened; reopen and review before saving');
      }
      if(closed)return;
      const resolved=await inline.persist(originalBody,selection);
      written.push(...resolved.created);
      if(closed)throw new Error(t('exerciseInlineClosed'));
      if(resolved.body!==originalBody){
        // Keep resolved links in the editor even if the later note save fails.
        body.value=resolved.body;inline.refresh();
      }
      if(pending){
        const bytes=await pending.arrayBuffer();
        if(closed)throw new Error(t('exerciseInlineClosed'));
        const attachment=await repo.addExerciseImage(pending.name,bytes,folder);
        written.push(attachment.path);
        image='[['+attachment.path+']]';pending=undefined;upload.value='';showImage();
      }
      if(closed)throw new Error(t('exerciseInlineClosed'));
      const draft:ExerciseCard={id:card.id,title:title.value.trim(),aliases:aliases(),category:category.value.trim()||undefined,
        primaryMuscles:primary(),secondaryMuscles:secondary(),equipment:equipment(),image,
        body:body.value===card.body.replace(/\r\n/g,'\n')?card.body:body.value};
      if(existing&&expected!==undefined)await repo.updateExercise(draft,existing.file,expected);
      else await repo.createExercise(draft);
      written.length=0;
      modal.close();await redraw(draft.id);
    }catch(error){
      if(written.length)throw new Error(t('exerciseInlineRetained')+' '+written.join(', ')+'; '+String(error));
      throw error;
    }finally{saving=false;body.readOnly=false;inline.setLocked(false);format.setLocked(inline.busy);save.disabled=inline.busy;}
  },'fitness-primary fitness-exercise-save');
  button(actions,t('cancel'),()=>{if(!saving)modal.close();});
  modal.open();title.focus();
}

export async function confirmDeleteExercise(app:App,repo:FitnessRepository,t:ViewText,entry:{file:TFile;exercise:ExerciseCard},redraw:()=>Promise<void>):Promise<void> {
  repo.assertFileInFolder(entry.file,'exercisesFolder');
  const expected=await app.vault.read(entry.file);
  const card=readExerciseMarkdown(expected);
  if(!card||card.id!==entry.exercise.id)throw new Error('Exercise ID mismatch');
  const status=await repo.exerciseDeletionStatus(card.id);
  if(status.programs||status.measurements){new Notice(t(status.programs?'exerciseDeleteUsed':'exerciseDeleteMeasured'));return;}
  const modal=new Modal(app);
  modal.modalEl.addClass('fitness-exercise-delete-dialog');
  modal.setTitle(t('exerciseDeleteCard'));
  modal.contentEl.createEl('p',{text:t('exerciseDeleteConfirm').replace('{title}',card.title)});
  if(status.history)modal.contentEl.createEl('p',{text:t('exerciseDeleteHistory').replace('{count}',String(status.history))});
  const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
  let deleting=false;
  const remove=button(actions,t('exerciseDeleteCard'),async()=>{
    if(deleting)return;deleting=true;remove.disabled=true;
    try{await repo.deleteExercise(card.id,entry.file,expected,status.history>0);modal.close();await redraw();}
    finally{deleting=false;remove.disabled=false;}
  },'fitness-danger-action fitness-exercise-confirm-delete');
  button(actions,t('cancel'),()=>{if(!deleting)modal.close();});
  modal.open();
}
