import { App, Modal, TFile } from 'obsidian';
import type { SessionResult } from '../../domain/types';
import type { TrackerSettings } from '../../settings';
import type { ViewText } from '../../locales/view';
import { button } from '../components/controls';

export async function resolveSessionTarget(app:App,t:ViewText,policy:TrackerSettings['sameDayPolicy'],newSessionDraft:boolean,file?:TFile,old?:SessionResult):Promise<{file?:TFile;old?:SessionResult}|null> {
    if(newSessionDraft || !file || !old || policy==='create')return {};
    if(policy==='update')return {file,old};
    return new Promise(resolve=>{
      const modal=new Modal(app);
      modal.setTitle(t('sameDayTitle'));
      modal.contentEl.createEl('p',{text:t('sameDayQuestion')});
      const actions=modal.contentEl.createDiv({cls:'fitness-row fitness-dialog-actions'});
      let chosen=false;
      const finish=(choice:{file?:TFile;old?:SessionResult}|null)=>{
        if(chosen)return;
        chosen=true;
        modal.close();
        resolve(choice);
      };
      button(actions,t('sameDayUpdate'),()=>finish({file,old}),'fitness-primary');
      button(actions,t('sameDayCreate'),()=>finish({}));
      button(actions,t('cancel'),()=>finish(null));
      modal.onClose=()=>{modal.contentEl.empty();if(!chosen){chosen=true;resolve(null);}};
      modal.open();
    });
  }

