import { App, Modal, Notice, TFile } from 'obsidian';
import type { ExerciseCard } from '../../domain/exercise';
import { readExerciseMarkdown } from '../../domain/exercise';
import { imageExtension } from '../../domain/exercise-media';
import type { FitnessRepository } from '../../domain/repository';
import { identifier } from '../../domain/types';
import type { ViewText } from '../../locales/view';
import { actionButton, button, iconAction } from '../components/controls';
import { exerciseImage, localImage } from '../components/exercise-content';
import { ImagePicker } from '../components/exercise-image-picker';
import { attachInlineImageControls } from '../components/exercise-inline-images';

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
function listInput(parent:HTMLElement,t:ViewText,label:string,initial:string[],suggestions:string[]=[]):()=>string[] {
  const field=parent.createDiv({cls:'fitness-field fitness-exercise-list-field'});
  const id=identifier('fitness-list');
  field.createEl('label',{text:label,cls:'fitness-field-caption',attr:{for:id}});
  const values=[...initial];
  const chips=field.createDiv({cls:'fitness-exercise-chips'});
  const row=field.createDiv({cls:'fitness-exercise-input-row'});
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
      iconAction(chip,t('remove')+': '+value,'x',()=>{values.splice(values.indexOf(value),1);draw();input.focus();});
    }
  }
  function add():void {
    const value=input.value.trim();
    if(value&&!values.includes(value))values.push(value);
    input.value='';draw();input.focus();
  }
  iconAction(row,t('exerciseAddValue'),'plus',add);
  input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();add();}});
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
  const general=root.createDiv({cls:'fitness-panel'});
  const title=textInput(general,t('name')+' *',card.title) as HTMLInputElement;
  title.required=true;title.addClass('fitness-exercise-editor-name');
  const aliases=listInput(general,t,t('exerciseAliases'),card.aliases);
  const category=textInput(general,t('exerciseCategory'),card.category??'',suggestions.category);
  const classification=root.createDiv({cls:'fitness-panel'});
  const primary=listInput(classification,t,t('exercisePrimaryMuscles'),card.primaryMuscles,suggestions.muscle);
  const secondary=listInput(classification,t,t('exerciseSecondaryMuscles'),card.secondaryMuscles,suggestions.muscle);
  const equipment=listInput(classification,t,t('exerciseEquipment'),card.equipment,suggestions.equipment);
  const imagePanel=root.createDiv({cls:'fitness-panel'});
  imagePanel.createEl('h3',{text:t('exerciseMainImage')});
  const preview=imagePanel.createDiv({cls:'fitness-exercise-editor-image'});
  let image=card.image;
  let pending:File|undefined;
  const source=existing?.file.path??repo.exercisePath(card.id);
  function showImage():void {
    preview.empty();
    const local=image?localImage(app,image,source):image===undefined&&existing?exerciseImage(app,card,existing.file):undefined;
    if(local&&!pending)preview.createEl('img',{attr:{src:app.vault.getResourcePath(local),alt:card.title||t('exerciseMainImage')}});
    preview.createSpan({text:pending?.name??local?.path??(image||t('exerciseNoImage')),cls:'fitness-muted'});
  }
  const imageActions=imagePanel.createDiv({cls:'fitness-row fitness-exercise-image-actions'});
  actionButton(imageActions,t('exerciseChooseImage'),'image',()=>{
    if(saving||closed)return;
    const picker=new ImagePicker(app,file=>{if(closed||saving)return;pending=undefined;upload.value='';image='[['+file.path+']]';showImage();});
    picker.setPlaceholder(t('exerciseChooseImage'));picker.open();
  },'fitness-exercise-choose-image');
  actionButton(imageActions,t('exerciseUnlinkImage'),'x',()=>{
    if(saving||closed)return;
    pending=undefined;upload.value='';image='';showImage();
  },'fitness-exercise-unlink-image');
  const uploadLabel=imagePanel.createEl('label',{cls:'fitness-field'});
  uploadLabel.createSpan({text:t('exerciseUploadImage'),cls:'fitness-field-caption'});
  const upload=uploadLabel.createEl('input',{type:'file',cls:'fitness-exercise-upload',attr:{accept:'.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.svg'}});
  upload.addEventListener('change',()=>{
    if(saving||closed)return;
    const selected=upload.files?.[0];
    if(!selected)return;
    if(!imageExtension(selected.name)){new Notice(t('exerciseInvalidImage'));upload.value='';return;}
    pending=selected;showImage();
  });
  imagePanel.createEl('p',{text:t('exerciseImageHint'),cls:'fitness-muted'});
  showImage();
  const description=root.createDiv({cls:'fitness-panel fitness-exercise-description-panel'});
  const bodyId=identifier('fitness-description');
  const bodyLabel=t('exerciseDescription')+' (Markdown)';
  const heading=description.createDiv({cls:'fitness-surface-heading'});
  heading.createEl('label',{text:bodyLabel,cls:'fitness-exercise-description-heading',attr:{for:bodyId}});
  const toolbar=description.createDiv({cls:'fitness-row fitness-exercise-inline-actions'});
  const body=description.createEl('textarea',{cls:'fitness-exercise-editor-description',attr:{id:bodyId,rows:'8','aria-label':bodyLabel}});
  body.value=card.body;
  const inlineStatus=description.createDiv({cls:'fitness-exercise-inline-status'});
  const actions=root.createDiv({cls:'fitness-row fitness-dialog-actions'});
  const inline=attachInlineImageControls(app,repo,t,folder,body,toolbar,inlineStatus,()=>!closed,()=>{
    save.disabled=saving||inline.busy;
  });
  disposeInline=inline.dispose;
  const save=button(actions,t('exerciseSaveCard'),async()=>{
    if(saving||closed||inline.busy)return;
    if(!title.value.trim()){title.focus();new Notice(t('exerciseNameRequired'));return;}
    // Validate every pending reference before any vault write.
    const originalBody=body.value,selection=inline.prepare(originalBody);
    saving=true;save.disabled=true;inline.setLocked(true);body.readOnly=true;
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
    }finally{saving=false;body.readOnly=false;inline.setLocked(false);save.disabled=inline.busy;}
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
