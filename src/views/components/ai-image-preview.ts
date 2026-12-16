import { Modal, type App } from 'obsidian';
import type { ViewText } from '../../locales/view';
import { actionButton } from './controls';

/** Only a verified archive Blob or an existing local vault resource.
 * The object URL lives exactly as long as this preview. No files are saved. */
export class AiImagePreview extends Modal {
  private url?:string;
  private observer?:MutationObserver;
  constructor(app:App,private readonly t:ViewText,private readonly owner:HTMLElement,private source:Blob|string|undefined,private readonly caption:string){
    super(app);
  }
  onOpen():void{
    if(!this.owner.isConnected||this.source===undefined){this.close();return;}
    this.titleEl.setText(this.caption||this.t('aiMediaImages'));
    this.contentEl.addClass('fitness-ai-image-preview');
    const frame=this.contentEl.createDiv({cls:'fitness-ai-image-preview-frame'});
    const img=frame.createEl('img',{attr:{alt:this.caption}});
    img.addEventListener('error',()=>{
      frame.empty();frame.createSpan({text:this.t('aiMediaPreviewUnavailable'),cls:'fitness-muted'});
    },{once:true});
    if(typeof this.source==='string')img.src=this.source;
    else{
      this.url=URL.createObjectURL(this.source);
      img.src=this.url;
    }
    const actions=this.contentEl.createDiv({cls:'fitness-row fitness-ai-review-actions'});
    actionButton(actions,this.t('aiMediaClose'),'x',()=>this.close());
    // Redraw, tab switch, cancellation or unload also closes the preview.
    this.observer=new MutationObserver(()=>{if(!this.owner.isConnected)this.close();});
    this.observer.observe(this.owner.ownerDocument.body,{childList:true,subtree:true});
  }
  onClose():void{
    this.observer?.disconnect();this.observer=undefined;
    this.contentEl.empty();
    if(this.url){URL.revokeObjectURL(this.url);this.url=undefined;}
    this.source=undefined;
  }
}
